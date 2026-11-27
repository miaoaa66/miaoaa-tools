// 把 pdfjs-dist 运行期需要的静态资源复制到 public/pdfjs/。
// 这些文件不参与打包（pdf.js 以 URL 形式在运行时按需 fetch），
// 因此必须原样落进 dist，供 Web / 浏览器插件 / VSCode Webview / uTools 共用。
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)

let pkgPath
let version
try {
  pkgPath = path.dirname(require.resolve('pdfjs-dist/package.json'))
  version = require('pdfjs-dist/package.json').version
} catch {
  console.error('[pdfjs] 未找到 pdfjs-dist，请先执行 npm install')
  process.exit(1)
}

const OUT = path.resolve('public/pdfjs')
const STAMP = path.join(OUT, '.version')

// 版本未变则跳过，避免每次 dev/build 都复制 190 个文件
const current = await fs.readFile(STAMP, 'utf8').catch(() => '')
if (current.trim() === version) {
  console.log(`[pdfjs] 静态资源已是最新 ${version}，跳过`)
  process.exit(0)
}

await fs.rm(OUT, { recursive: true, force: true })
await fs.mkdir(OUT, { recursive: true })

const copyDir = (from, to) =>
  fs.cp(path.join(pkgPath, from), path.join(OUT, to), { recursive: true })

const copyFiles = async (dir, names, to = dir) => {
  await fs.mkdir(path.join(OUT, to), { recursive: true })
  for (const name of names) {
    await fs.copyFile(path.join(pkgPath, dir, name), path.join(OUT, to, name))
  }
}

// CMap：中文/日韩 CID 字体未嵌入时的字符映射表，缺失会导致乱码或空白
await copyDir('cmaps', 'cmaps')
// 标准 14 字体：PDF 未嵌入 Helvetica/Times 等字体时使用
await copyDir('standard_fonts', 'standard_fonts')
// ICC 配置文件：修正部分 CMYK 文档的色彩
await copyDir('iccs', 'iccs')
// WASM：扫描件的 JPEG2000 / JBIG2 解码与 ICC 色彩转换
await copyFiles(
  'wasm',
  [
    'openjpeg.wasm',
    'openjpeg_nowasm_fallback.js',
    'jbig2.wasm',
    'jbig2_nowasm_fallback.js',
    'qcms_bg.wasm',
    'LICENSE_OPENJPEG',
    'LICENSE_JBIG2',
    'LICENSE_QCMS',
    'LICENSE_PDFJS_OPENJPEG',
    'LICENSE_PDFJS_JBIG2',
    'LICENSE_PDFJS_QCMS',
  ],
  'wasm',
)

// Worker 改名为 .js：部分宿主（VSCode Webview 资源服务、静态服务器）不保证
// .mjs 返回 text/javascript，MIME 不符时 new Worker(..., { type: 'module' }) 会直接失败。
await fs.copyFile(
  path.join(pkgPath, 'legacy/build/pdf.worker.min.mjs'),
  path.join(OUT, 'pdf.worker.min.js'),
)

await fs.writeFile(STAMP, version)
console.log(`[pdfjs] 静态资源复制完成 ${version} -> public/pdfjs/`)
