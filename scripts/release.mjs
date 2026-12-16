#!/usr/bin/env node
// 一条命令打包全部形态的发布产物。
//
//   npm run release                  构建并打包：浏览器插件（zip + xpi）、uTools（dist/）、VSCode（.vsix）
//   npm run release -- --only=browser  只打指定形态（browser / utools / vscode，逗号分隔）
//   npm run release -- --with-docs   同时构建 VitePress 文档站
//
// 流程：
//   1. 预检：全仓版本号是否与基准一致（不一致直接中止，避免带着漂移版本去商店被拒审）、依赖是否装好
//   2. 依次调用各形态现有的打包脚本（不重复实现打包逻辑），Web 应用只构建一次
//   3. 把安装包统一收集到 release/v<version>/，并生成一页《人工收尾清单》（.upxs 与商店上架只能人工完成）
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import {
  BASE_TARGET,
  REPO_ROOT,
  collectVersionStatus,
  readVersion,
} from './lib/version-targets.mjs'

const USAGE = `用法：npm run release -- [选项]

选项：
  --only=<步骤,…>   只执行部分步骤，可选 browser / utools / vscode（默认全做，按此顺序）
  --with-docs       额外构建 VitePress 文档站
  --help            显示本说明`

// 各步骤的产物（路径相对于仓库根；${v} 为版本号）
const ARTIFACTS = {
  browser: [
    { file: 'miaoaa-tools-browser/miaoaa-tools-browser-${v}.zip', desc: '浏览器插件 · Chrome / Edge' },
    { file: 'miaoaa-tools-browser/miaoaa-tools-browser-${v}.xpi', desc: '浏览器插件 · Firefox（未签名）' },
  ],
  vscode: [
    { file: 'miaoaa-tools-vscode/miaoaa-tools-vscode-${v}.vsix', desc: 'VSCode 插件' },
  ],
  utools: [], // dist/ 目录整体交付，.upxs 只能由 uTools 开发者工具生成
}

const STEP_ORDER = ['browser', 'utools', 'vscode']

function fail(message, hint) {
  console.error(`\n[release] 失败：${message}`)
  if (hint) console.error(`          提示：${hint}`)
  process.exit(1)
}

function parseArgs(argv) {
  const opts = { only: null, withDocs: false, help: false }
  for (const arg of argv) {
    if (arg === '--help') opts.help = true
    else if (arg === '--with-docs') opts.withDocs = true
    else if (arg.startsWith('--only=')) {
      const list = arg.slice('--only='.length).split(',').map((s) => s.trim()).filter(Boolean)
      if (!list.length) fail('--only= 后面没有给出步骤名', `可选：${STEP_ORDER.join(' / ')}`)
      const unknown = list.filter((name) => !STEP_ORDER.includes(name))
      if (unknown.length) fail(`未知步骤 ${unknown.join('、')}`, `可选：${STEP_ORDER.join(' / ')}`)
      opts.only = list
    } else fail(`未知参数 ${arg}`, '运行 npm run release -- --help 查看用法')
  }
  return opts
}

// 执行外部命令：node 直接调用可执行文件；npm 在 Windows 上需要经由 shell 解析 npm.cmd
function run(command, args, cwd, label) {
  const rel = path.relative(REPO_ROOT, cwd) || '.'
  console.log(`\n[release] ▶ ${label}`)
  console.log(`          $ ${command} ${args.join(' ')}   (${rel})`)
  const started = Date.now()
  const result =
    command === 'npm'
      ? spawnSync(['npm', ...args].join(' '), { cwd, stdio: 'inherit', shell: true })
      : spawnSync(command, args, { cwd, stdio: 'inherit' })
  const seconds = ((Date.now() - started) / 1000).toFixed(1)
  if (result.error) fail(`无法启动命令 ${command}：${result.error.message}`)
  if (result.status !== 0) fail(`「${label}」执行失败（退出码 ${result.status}）`)
  console.log(`[release] ✓ ${label} 完成（${seconds}s）`)
}

function exists(relPath) {
  return fs.existsSync(path.join(REPO_ROOT, relPath))
}

// ---------- 预检 ----------
function preflight(opts) {
  // 1. 版本号一致性：这是防"漏改版本被商店拒审"的最后一道闸
  const { base, rows } = collectVersionStatus()
  const drift = rows.filter((row) => !row.ok)
  if (drift.length) {
    console.error('[release] 发现版本号漂移，已中止：')
    for (const row of drift) {
      console.error(`  ${row.target.path}  ${row.error ?? row.version}（基准 ${base}）`)
    }
    fail('请先执行 npm run bump 对齐版本号（升版用 npm run bump -- <X.Y.Z>）')
  }
  console.log(`[release] 版本号校验通过：全仓一致 v${base}`)

  // 2. 依赖检查：各包需要已安装依赖，缺什么一次性列出来
  const required = [
    { dep: 'miaoaa-tools/node_modules/vite/package.json', pkg: 'miaoaa-tools', why: '构建 Web 应用' },
    { dep: 'miaoaa-tools-browser/node_modules/adm-zip/package.json', pkg: 'miaoaa-tools-browser', why: '打 zip / xpi' },
    { dep: 'miaoaa-tools-vscode/node_modules/@vscode/vsce/package.json', pkg: 'miaoaa-tools-vscode', why: '打 .vsix' },
    { dep: 'miaoaa-tools-vscode/node_modules/esbuild/package.json', pkg: 'miaoaa-tools-vscode', why: '构建扩展端' },
  ]
  if (opts.withDocs) {
    required.push({ dep: 'miaoaa-tools-doc/node_modules/vitepress/package.json', pkg: 'miaoaa-tools-doc', why: '构建文档站' })
  }
  const missing = required.filter((item) => !exists(item.dep))
  if (missing.length) {
    const pkgs = [...new Set(missing.map((item) => item.pkg))]
    console.error('[release] 以下子包缺少依赖：')
    for (const pkg of pkgs) {
      const why = missing.filter((item) => item.pkg === pkg).map((item) => item.why).join('、')
      console.error(`  ${pkg}（${why}）  →  cd ${pkg} && npm ci`)
    }
    fail('请先安装缺失的依赖后重试')
  }

  // 3. 工作区是否干净：只提醒，不阻塞（发的是当前工作区内容，而非上次提交）
  const git = spawnSync('git', ['status', '--porcelain'], { cwd: REPO_ROOT, encoding: 'utf8' })
  if (git.status === 0 && git.stdout.trim()) {
    const count = git.stdout.trim().split('\n').length
    console.warn(`[release] 注意：工作区有 ${count} 处未提交改动，本次按工作区当前内容打包。`)
  }
}

// ---------- 各步骤 ----------
const STEPS = {
  browser: {
    label: '浏览器插件（Chromium zip + Firefox xpi）',
    run: () =>
      run(process.execPath, ['scripts/package.js'], path.join(REPO_ROOT, 'miaoaa-tools-browser'), '打包浏览器插件'),
  },
  utools: {
    label: 'uTools 插件（组装 dist/）',
    // Web 应用已在本轮由 browser 步骤构建过时，直接复用 dist，避免重复构建
    run: (ctx) =>
      run(
        process.execPath,
        ['scripts/package.js', ...(ctx.webBuilt ? ['--no-build'] : [])],
        path.join(REPO_ROOT, 'miaoaa-tools-utools'),
        '组装 uTools 插件 dist/',
      ),
  },
  vscode: {
    label: 'VSCode 插件（.vsix）',
    // 该脚本会按需过滤 Webview 不可用功能后重建 miaoaa-tools/dist，因此放在最后执行
    run: () =>
      run('npm', ['run', 'package'], path.join(REPO_ROOT, 'miaoaa-tools-vscode'), '打包 VSCode 插件'),
  },
}

// ---------- 产物校验与收集 ----------
function humanSize(bytes) {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  return `${(bytes / 1024).toFixed(1)} KB`
}

function verifyArtifacts(steps, version) {
  const collected = []
  for (const step of steps) {
    for (const item of ARTIFACTS[step] ?? []) {
      const rel = item.file.replaceAll('${v}', version)
      const abs = path.join(REPO_ROOT, rel)
      if (!fs.existsSync(abs)) fail(`未找到预期产物 ${rel}`, '打包脚本执行成功但产物缺失，请检查该形态的打包日志')
      collected.push({ ...item, rel, abs })
    }
  }
  if (steps.includes('utools')) {
    const pluginFile = path.join(REPO_ROOT, 'miaoaa-tools-utools', 'dist', 'plugin.json')
    if (!fs.existsSync(pluginFile)) fail('未找到 miaoaa-tools-utools/dist/plugin.json', 'uTools 组装步骤未产出 dist/')
    const pluginVersion = JSON.parse(fs.readFileSync(pluginFile, 'utf8')).version
    if (pluginVersion !== version) {
      fail(`uTools dist/plugin.json 版本为 ${pluginVersion}，与基准 ${version} 不一致`, '请重新执行 npm run release')
    }
    for (const name of ['index.html', 'preload.js', 'logo.png']) {
      if (!fs.existsSync(path.join(REPO_ROOT, 'miaoaa-tools-utools', 'dist', name))) {
        fail(`uTools dist/ 缺少 ${name}`, '请检查 uTools 组装步骤日志')
      }
    }
  }
  return collected
}

function buildChecklist(version, steps, artifacts, { withDocs }) {
  const today = new Date().toISOString().slice(0, 10)
  const lines = []
  lines.push(`# Miaoaa Tools v${version} 发布清单`, '')
  lines.push(`> 由 \`npm run release\` 于 ${today} 生成；本目录是纯产物副本，可整体删除。`, '')
  lines.push('## 自动产物', '')
  lines.push('| 文件 / 目录 | 去向 | 怎么提交 |', '| --- | --- | --- |')
  for (const a of artifacts) {
    const base = path.basename(a.rel)
    if (a.rel.endsWith('.zip')) lines.push(`| \`${base}\` | Chrome Web Store / Microsoft Edge 加载项 | 开发者后台直接上传 zip |`)
    else if (a.rel.endsWith('.xpi')) lines.push(`| \`${base}\` | Firefox Add-ons（AMO） | 未签名，需 AMO 提交签名或 \`npm run sign:firefox\` |`)
    else if (a.rel.endsWith('.vsix')) lines.push(`| \`${base}\` | VS Code Marketplace | 发布者管理页网页上传 |`)
  }
  if (steps.includes('utools')) {
    lines.push(`| \`miaoaa-tools-utools/dist/\` | uTools 插件市场 | 命令行无法生成 \`.upxs\`：开发者工具 → 工程选 \`dist/plugin.json\` →「打包」 |`)
  }
  if (withDocs) lines.push('| `miaoaa-tools-doc/docs/.vitepress/dist/` | 文档站 | 另行部署到静态托管 |')
  lines.push('')
  lines.push('## 人工收尾（脚本无法代劳）', '')
  lines.push('- [ ] 本地自测：Chrome 载入 zip、Firefox 用 about:debugging 临时载入 xpi、VSCode 从 VSIX 安装、uTools 开发者工具内运行 dist')
  lines.push('- [ ] 上传安装包到 Gitee Releases（主）与 GitHub Releases（镜像）')
  lines.push('- [ ] Chrome Web Store / Edge Partner Center 上传 zip')
  lines.push('- [ ] Firefox AMO 上传 xpi（或 `npm run sign:firefox`）')
  lines.push('- [ ] VS Code Marketplace 上传 vsix')
  if (steps.includes('utools')) {
    lines.push(`- [ ] uTools 开发者工具：「打包」与「发布版本」两处版本号都填 ${version}（互不关联，也不读 plugin.json）`)
  }
  lines.push(`- [ ] git tag ${version} 并推送（主仓在 Gitee，推送后自动同步 GitHub）`)
  lines.push('')
  return `${lines.join('\n')}`
}

function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log(USAGE)
    return
  }

  const steps = STEP_ORDER.filter((name) => (opts.only ? opts.only.includes(name) : true))
  preflight(opts)

  const version = readVersion(BASE_TARGET)
  const ctx = { webBuilt: false }
  const startedAll = Date.now()
  console.log(`\n[release] 开始打包 v${version}：${steps.map((s) => STEPS[s].label).join(' → ')}`)

  for (const step of steps) {
    STEPS[step].run(ctx)
    if (step === 'browser') ctx.webBuilt = true
  }

  if (opts.withDocs) {
    run('npm', ['run', 'docs:build'], path.join(REPO_ROOT, 'miaoaa-tools-doc'), '构建 VitePress 文档站')
  }

  // ---------- 收集产物 ----------
  const artifacts = verifyArtifacts(steps, version)
  const outDir = path.join(REPO_ROOT, 'release', `v${version}`)
  fs.rmSync(outDir, { recursive: true, force: true })
  fs.mkdirSync(outDir, { recursive: true })
  for (const artifact of artifacts) {
    fs.copyFileSync(artifact.abs, path.join(outDir, path.basename(artifact.rel)))
  }
  const checklist = buildChecklist(version, steps, artifacts, opts)
  fs.writeFileSync(path.join(outDir, 'MANUAL_STEPS.md'), checklist, 'utf8')

  // ---------- 汇总 ----------
  const totalSeconds = ((Date.now() - startedAll) / 1000).toFixed(1)
  console.log(`\n[release] 全部完成，用时 ${totalSeconds}s。产物目录：${path.relative(REPO_ROOT, outDir)}/`)
  for (const artifact of artifacts) {
    const stat = fs.statSync(path.join(outDir, path.basename(artifact.rel)))
    console.log(`  · ${path.basename(artifact.rel)}  (${humanSize(stat.size)})  — ${artifact.desc}`)
  }
  if (steps.includes('utools')) {
    console.log('  · miaoaa-tools-utools/dist/  — uTools 插件（.upxs 需 uTools 开发者工具生成）')
  }
  if (opts.withDocs) {
    console.log('  · miaoaa-tools-doc/docs/.vitepress/dist/  — 文档站静态产物（未复制到 release/）')
  }
  console.log(`  · ${path.relative(REPO_ROOT, path.join(outDir, 'MANUAL_STEPS.md'))}  — 人工收尾清单（商店上传、.upxs 打包、git tag）`)
  if (opts.only) {
    console.log('\n[release] 注意：本次使用 --only 部分打包，release/ 目录只包含本次所打形态的产物。')
  }
  console.log('\n[release] 剩下无法自动化的只有：uTools 开发者工具打包 .upxs、各商店网页上传，见 MANUAL_STEPS.md。')
}

try {
  main()
} catch (err) {
  console.error(`\n[release] 异常终止：${err?.stack ?? err}`)
  process.exit(1)
}
