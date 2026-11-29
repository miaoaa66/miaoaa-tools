// 构建并打包浏览器插件，支持 Chromium 与 Firefox 两个目标：
// 1. 在 Web 应用目录执行 npm run build（多目标时只构建一次）
// 2. 把 dist 产物拷贝到目标目录（dist/ 或 dist-firefox/）
// 3. 注入该目标的 manifest / background.js / icons/，并统一版本号为 Web 应用的版本
// 4. 打成 zip（Chromium）或 xpi（Firefox）分发包
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')
const AdmZip = require('adm-zip')

const SOURCE = path.resolve(__dirname, '..', '..', 'miaoaa-tools') // Web 应用
const ROOT = path.resolve(__dirname, '..') // 本扩展目录
const NAME = require(path.join(ROOT, 'package.json')).name
// 版本号以 Web 应用为唯一来源，避免各形态之间漂移
const VERSION = require(path.join(SOURCE, 'package.json')).version

// Chromium 只认 service worker，Firefox 只认事件页脚本，因此两个目标各有一份 manifest
const TARGETS = {
  chrome: {
    manifest: 'manifest.json',
    out: 'dist',
    archive: `${NAME}-${VERSION}.zip`,
  },
  firefox: {
    manifest: 'manifest.firefox.json',
    out: 'dist-firefox',
    archive: `${NAME}-${VERSION}.xpi`,
  },
}

function sleepSync(ms) {
  const sab = new SharedArrayBuffer(4)
  Atomics.wait(new Int32Array(sab), 0, 0, ms)
}

// 删除目录，若遇瞬时文件锁（Windows 下常见 EPERM）则短暂等待后重试
function removeDir(dir) {
  if (!fs.existsSync(dir)) return
  let lastErr
  for (let i = 0; i < 5; i++) {
    try {
      fs.rmSync(dir, { recursive: true, force: true })
      return
    } catch (err) {
      lastErr = err
      sleepSync(800)
    }
  }
  throw lastErr
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true })
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name)
    const d = path.join(dest, entry.name)
    if (entry.isDirectory()) copyDir(s, d)
    else fs.copyFileSync(s, d)
  }
}

function parseArgs(argv) {
  const opts = { build: true, targets: Object.keys(TARGETS) }
  for (const arg of argv) {
    if (arg === '--no-build') {
      opts.build = false
    } else if (arg.startsWith('--target=')) {
      const value = arg.slice('--target='.length)
      const list = value === 'all' ? Object.keys(TARGETS) : value.split(',').map((s) => s.trim())
      for (const t of list) {
        if (!TARGETS[t]) {
          throw new Error(`未知目标 "${t}"，可选值：${Object.keys(TARGETS).join(' / ')} / all`)
        }
      }
      opts.targets = list
    } else {
      throw new Error(`未知参数 "${arg}"，可用参数：--target=chrome|firefox|all、--no-build`)
    }
  }
  return opts
}

function packageTarget(key) {
  const target = TARGETS[key]
  const outDir = path.join(ROOT, target.out)

  console.log(`[package] ${key}: 拷贝 dist -> ${target.out} ...`)
  removeDir(outDir)
  copyDir(path.join(SOURCE, 'dist'), outDir)

  // manifest 里的 version 只作占位，实际以 Web 应用版本为准
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, target.manifest), 'utf8'))
  const declared = manifest.version
  manifest.version = VERSION
  fs.writeFileSync(path.join(outDir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  if (declared !== VERSION) {
    console.log(`[package] ${key}: manifest 版本 ${declared} -> ${VERSION}（已按 Web 应用版本改写）`)
  }

  console.log(`[package] ${key}: 注入 background.js / icons ...`)
  fs.copyFileSync(path.join(ROOT, 'background.js'), path.join(outDir, 'background.js'))
  copyDir(path.join(ROOT, 'icons'), path.join(outDir, 'icons'))

  console.log(`[package] ${key}: 打包 ${target.archive} ...`)
  const archivePath = path.join(ROOT, target.archive)
  if (fs.existsSync(archivePath)) fs.rmSync(archivePath)
  const zip = new AdmZip()
  zip.addLocalFolder(outDir, '')
  zip.writeZip(archivePath)

  console.log(`[package] ${key}: 完成 -> ${target.out}/ + ${target.archive}`)
}

function main() {
  const opts = parseArgs(process.argv.slice(2))

  if (opts.build) {
    console.log('[package] 构建 miaoaa-tools ...')
    removeDir(path.join(SOURCE, 'dist'))
    execSync('npm run build', { cwd: SOURCE, stdio: 'inherit' })
  }

  for (const key of opts.targets) {
    packageTarget(key)
  }
}

main()
