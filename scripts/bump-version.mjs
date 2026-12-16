#!/usr/bin/env node
// 版本号一键同步 / 递增。
//
// 各商店（Chrome Web Store / Edge / AMO / VS Code Marketplace / uTools）都要求新版本号
// 严格大于上一版，且平台之间互不校验——漏改任何一处都会被拒审，因此统一由本脚本写入：
//
//   npm run bump                     以基准为准，把全仓版本号同步为基准（修复漂移）
//   npm run bump -- 1.4.0            把基准与全仓版本号统一升到 1.4.0
//   npm run bump -- 1.4.0 --dry-run  只预览将要发生的改动，不落盘
//   npm run bump:check               只校验是否漂移；有漂移时退出码为 1
//
// 基准：miaoaa-tools/package.json 的 version。被同步的位置见 scripts/lib/version-targets.mjs。
import {
  BASE_TARGET,
  VERSION_TARGETS,
  collectVersionStatus,
  compareSemver,
  parseSemver,
  readVersion,
  writeVersion,
} from './lib/version-targets.mjs'

const USAGE = `用法：
  node scripts/bump-version.mjs [版本号 X.Y.Z] [选项]

选项：
  --check     只校验全仓版本号是否与基准一致，不一致时退出码为 1
  --dry-run   只打印将要修改的位置，不写入文件
  --force     同步模式下，即使某些位置版本高于基准也强制以基准覆盖
  --help      显示本说明

不带版本号运行 = 把全仓版本号同步为基准；带版本号 = 先升基准再同步全仓（只能递增）。`

const ALLOWED_FLAGS = new Set(['--check', '--dry-run', '--force', '--help'])

function fail(message, hint) {
  console.error(`[bump] 错误：${message}`)
  if (hint) console.error(`       提示：${hint}`)
  process.exit(1)
}

function parseArgs(argv) {
  const flags = new Set()
  const positional = []
  for (const arg of argv) {
    if (arg.startsWith('--')) {
      if (!ALLOWED_FLAGS.has(arg)) fail(`未知选项 ${arg}`, '可用选项：--check / --dry-run / --force / --help')
      flags.add(arg)
    } else {
      positional.push(arg)
    }
  }
  if (positional.length > 1) fail(`多余的参数 ${positional.slice(1).join(' ')}`)
  return { flags, versionArg: positional[0] }
}

function pad(text, width) {
  // 中文字符按 2 列估算，保证表格对齐
  let len = 0
  for (const ch of String(text)) len += ch.charCodeAt(0) > 0xff ? 2 : 1
  return String(text) + ' '.repeat(Math.max(0, width - len))
}

function printStatusTable(base, rows, { showMissing = true } = {}) {
  const width = Math.max(...rows.map((row) => row.target.path.length)) + 2
  for (const row of rows) {
    const state = row.error ? '缺失' : row.ok ? '一致' : '漂移'
    const shown = row.error ? '读取失败' : `${row.version ?? '无版本字段'}`
    console.log(`  ${state}  ${pad(row.target.path, width)}${pad(shown, 12)}${row.target.label}`)
    if (showMissing && row.error) console.log(`        ${row.error}`)
  }
  const drift = rows.filter((row) => !row.ok)
  if (drift.length === 0) {
    console.log(`\n全仓版本号一致：${base}`)
  } else {
    console.log(`\n基准为 ${base}，有 ${drift.length} 处与基准不一致。`)
  }
  return drift
}

function main() {
  const { flags, versionArg } = parseArgs(process.argv.slice(2))

  if (flags.has('--help')) {
    console.log(USAGE)
    return
  }

  // ---------- 校验模式 ----------
  if (flags.has('--check')) {
    const { base, rows } = collectVersionStatus()
    const drift = printStatusTable(base, rows)
    if (!parseSemver(base)) fail(`基准版本号 ${base} 不是 X.Y.Z 格式`)
    if (drift.length) {
      console.error('修复方式：npm run bump（把漂移位置对齐到基准）或 npm run bump -- <新版本>')
      process.exit(1)
    }
    return
  }

  const base = readVersion(BASE_TARGET)
  if (!parseSemver(base)) {
    fail(`基准版本 ${base} 不是 X.Y.Z 的数字格式`, 'Chrome / Edge / AMO 等平台不接受带后缀的版本号')
  }

  // ---------- 目标版本 ----------
  let next = base
  const syncOnly = !versionArg
  if (versionArg) {
    if (!parseSemver(versionArg)) {
      fail(
        `版本号 "${versionArg}" 不合法`,
        '须为 X.Y.Z 的数字形式（不带 v 前缀、无预发布后缀）；各商店不接受非数字后缀',
      )
    }
    const cmp = compareSemver(versionArg, base)
    if (cmp < 0) {
      fail(`不能降级：${base} -> ${versionArg}`, '各商店要求新版本号严格大于上一版')
    }
    if (cmp === 0) {
      console.log(`[bump] 目标版本与当前基准一致（${base}），本次只同步漂移位置。\n`)
    }
    next = versionArg
  }

  // ---------- 防呆：目标位置比基准还新，说明基准可能漏改 ----------
  if (syncOnly) {
    const ahead = VERSION_TARGETS.filter((target) => {
      const version = readVersion(target)
      return parseSemver(version) && compareSemver(version, base) > 0
    })
    if (ahead.length && !flags.has('--force')) {
      console.error('[bump] 错误：以下位置版本号高于基准，基准可能漏改，拒绝静默降级：')
      for (const target of ahead) {
        console.error(`  ${target.path} = ${readVersion(target)}（基准 ${base}）`)
      }
      console.error('\n处理方式：npm run bump -- <更高版本> 统一升版；或用 --force 以基准覆盖上述位置。')
      process.exit(1)
    }
  }

  // ---------- 写入 ----------
  const dryRun = flags.has('--dry-run')
  const results = VERSION_TARGETS.map((target) => ({ target, previous: readVersion(target) }))

  let changedCount = 0
  let skippedCount = 0
  for (const row of results) {
    const { target, previous } = row
    if (previous === next) {
      row.status = '一致'
      continue
    }
    if (target.kind === 'readme' && previous === null) {
      row.status = '跳过'
      row.note = 'README 中未匹配到版本引用模式，未改动'
      skippedCount++
      continue
    }
    if (dryRun) {
      row.status = '计划'
    } else {
      writeVersion(target, next)
      const actual = readVersion(target)
      if (actual !== next) fail(`写入 ${target.path} 后校验失败：期望 ${next}，实际 ${actual}`)
      row.status = '更新'
    }
    changedCount++
  }

  const width = Math.max(...results.map((row) => row.target.path.length)) + 2
  console.log(dryRun ? '[bump] 预览（--dry-run，不写入文件）：\n' : '[bump] 执行结果：\n')
  for (const row of results) {
    const badge = row.status === '一致' ? '一致' : row.status === '跳过' ? '跳过' : row.status === '计划' ? '计划' : '更新'
    const desc =
      row.previous === next
        ? `${row.previous}`
        : `${row.previous ?? '（空）'} -> ${next}`
    console.log(`  [${badge}]  ${pad(row.target.path, width)}${pad(desc, 16)}${row.target.label}`)
    if (row.note) console.log(`          ${row.note}`)
  }

  console.log(
    `\n[bump] 目标版本 ${next}：${changedCount} 处${dryRun ? '待更新' : '已更新'}，` +
      `${results.length - changedCount - skippedCount} 处原本一致` +
      (skippedCount ? `，${skippedCount} 处跳过` : '') +
      '。',
  )

  if (dryRun) {
    console.log('[bump] 去掉 --dry-run 即可落盘。')
    return
  }
  if (changedCount === 0) {
    console.log('[bump] 无需任何改动。')
    return
  }

  // ---------- 仍需人工处理的收尾提示 ----------
  console.log(
    [
      '',
      '[bump] 脚本覆盖不到、需手动完成的事项：',
      `  1. uTools 开发者工具：「打包」与「发布版本」两处版本号分别填写 ${next}（两处互不关联，也不读 plugin.json）`,
      `  2. 自测通过后提交并打标签：git add -A && git commit -m "chore(release): ${next}" && git tag ${next}`,
      '  3. 打包全部产物：npm run release',
    ].join('\n'),
  )
}

main()
