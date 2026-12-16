// 仓库级版本号的唯一清单与读写工具，供 bump-version.mjs / release.mjs 共用。
//
// 约定：以 Web 应用 miaoaa-tools/package.json 的 version 为基准，
// 其它所有位置都由脚本从基准派生写入，不再手改；`--check` 可校验是否漂移。
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

// 基准位置（版本号的唯一来源）
export const BASE_TARGET = {
  path: 'miaoaa-tools/package.json',
  label: 'Web 应用（基准）',
  kind: 'property',
}

// kind 说明：
//   property - 只改 JSON 文本里第一个 "version" 字段，保留原文件缩进与排版
//   lock     - 改 package-lock.json 的顶层 version 与 packages[""].version
//   readme   - 按固定模式改 README 里的版本引用（徽章、文案中的版本号）
export const VERSION_TARGETS = [
  BASE_TARGET,
  { path: 'package.json', label: '仓库根 · 发版入口 package.json', kind: 'property' },
  { path: 'miaoaa-tools/package-lock.json', label: 'Web 应用 · lock', kind: 'lock' },
  { path: 'miaoaa-tools-browser/package.json', label: '浏览器插件 · package.json', kind: 'property' },
  { path: 'miaoaa-tools-browser/package-lock.json', label: '浏览器插件 · lock', kind: 'lock' },
  { path: 'miaoaa-tools-browser/manifest.json', label: '浏览器插件 · Chromium manifest', kind: 'property' },
  { path: 'miaoaa-tools-browser/manifest.firefox.json', label: '浏览器插件 · Firefox manifest', kind: 'property' },
  { path: 'miaoaa-tools-utools/package.json', label: 'uTools 插件 · package.json', kind: 'property' },
  { path: 'miaoaa-tools-utools/package-lock.json', label: 'uTools 插件 · lock', kind: 'lock' },
  { path: 'miaoaa-tools-utools/plugin.json', label: 'uTools 插件 · plugin.json', kind: 'property' },
  { path: 'miaoaa-tools-vscode/package.json', label: 'VSCode 插件 · package.json', kind: 'property' },
  { path: 'miaoaa-tools-vscode/package-lock.json', label: 'VSCode 插件 · lock', kind: 'lock' },
  { path: 'miaoaa-tools-doc/package.json', label: '文档站 · package.json', kind: 'property' },
  { path: 'miaoaa-tools-doc/package-lock.json', label: '文档站 · lock', kind: 'lock' },
  { path: 'README.md', label: 'README 版本引用', kind: 'readme' },
]

// README 中的版本引用模式；M 为匹配到的版本号片段
const README_PATTERNS = [
  {
    re: /version-\d+\.\d+\.\d+-green/g,
    to: (v) => `version-${v}-green`,
  },
  {
    re: /当前为 `\d+\.\d+\.\d+`/g,
    to: (v) => `当前为 \`${v}\``,
  },
  {
    re: /(`Source code` \/ `)\d+\.\d+\.\d+(\.zip`)/g,
    to: (v, whole, prefix, suffix) => `${prefix}${v}${suffix}`,
  },
]

const VERSION_PROP_READ_RE = /^[ \t]*"version"\s*:\s*"([^"]+)"/m
const VERSION_PROP_WRITE_RE = /^([ \t]*"version"\s*:\s*")[^"]+(")/m

export function parseSemver(value) {
  const m = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(String(value ?? '').trim())
  if (!m) return null
  return m.slice(1).map(Number)
}

// 返回 -1 / 0 / 1；入参须为已校验的 X.Y.Z
export function compareSemver(a, b) {
  const pa = parseSemver(a)
  const pb = parseSemver(b)
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1
  }
  return 0
}

export function targetFile(target, root = REPO_ROOT) {
  return path.join(root, target.path)
}

// 读取某个位置的当前版本号；该位置没有版本字段时返回 null
export function readVersion(target, root = REPO_ROOT) {
  const text = fs.readFileSync(targetFile(target, root), 'utf8')
  if (target.kind === 'lock') {
    const lock = JSON.parse(text)
    return lock.packages?.['']?.version ?? lock.version ?? null
  }
  if (target.kind === 'readme') {
    const m = text.match(/version-(\d+\.\d+\.\d+)-green/)
    return m ? m[1] : null
  }
  const m = VERSION_PROP_READ_RE.exec(text)
  return m ? m[1] : null
}

// 将某个位置写成指定版本号；内容无变化时不落盘，返回是否发生修改
export function writeVersion(target, version, root = REPO_ROOT) {
  const file = targetFile(target, root)
  const original = fs.readFileSync(file, 'utf8')
  const previous = readVersion(target, root)
  if (previous === version) return false

  let next
  if (target.kind === 'lock') {
    const lock = JSON.parse(original)
    if (lock.version) lock.version = version
    if (lock.packages?.['']) lock.packages[''].version = version
    next = `${JSON.stringify(lock, null, 2)}\n`
  } else if (target.kind === 'readme') {
    next = original
    for (const pattern of README_PATTERNS) {
      next = next.replace(pattern.re, (...args) => pattern.to(version, ...args))
    }
    if (next === original) return false
  } else {
    if (!VERSION_PROP_WRITE_RE.test(original)) {
      throw new Error(`${target.path} 中没有找到 "version" 字段，无法写入`)
    }
    next = original.replace(VERSION_PROP_WRITE_RE, `$1${version}$2`)
  }

  fs.writeFileSync(file, next, 'utf8')
  return true
}

// 汇总全仓版本状态：以基准为准，标出不一致的位置
export function collectVersionStatus(root = REPO_ROOT) {
  const base = readVersion(BASE_TARGET, root)
  const rows = VERSION_TARGETS.map((target) => {
    let version = null
    let error = null
    try {
      version = readVersion(target, root)
    } catch (err) {
      error = err.message
    }
    return {
      target,
      version,
      ok: !error && version === base,
      error,
    }
  })
  return { base, rows, drift: rows.filter((row) => !row.ok) }
}
