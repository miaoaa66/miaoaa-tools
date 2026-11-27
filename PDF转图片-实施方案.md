# PDF 转图片工具 — 实施方案

## 1. 结论

项目当前**没有**任何 PDF 能力（零依赖、零代码），但位置已预留：`miaoaa-tools/src/views/convert/PdfImageView/` 是空目录，`miaoaa-tools/README.md:23` 写着「待实现：PDF 和图片互转」。

本方案在 `convert` 分组新增 `/convert/pdf-to-image`，纯前端、离线、四端（Web / 浏览器插件 / VSCode / uTools）通用。

**技术选型**：`pdfjs-dist@~5.7.284` 的 **legacy 构建**（Apache-2.0）+ `fflate@^0.8.3`（MIT，ZIP）。

**为什么不选 PDFium / MuPDF**：MuPDF 是 AGPL-3.0，会传染整个 MIT 项目；PDFium WASM 约 5.2MB，体积换来的保真提升在本场景不值得。**为什么不选 pdfjs 6.5**：实测 `pdfjs-dist@6.5.438/legacy/build/pdf.mjs` 有 30 处 `Promise.withResolvers()` 调用、**0 处 polyfill**，而 VSCode 插件声明 `engines.vscode: ^1.85.0`（Electron 25 / Chromium 114 < 该 API 所需的 119）→ 在声明的最低版本上会直接抛错。v5.7.284 的 legacy 构建内置 `es.promise.with-resolvers` 与 `web.url.parse` polyfill，Chromium 98+ 可运行，且不含 v6.5 才引入的 RendererWorker（少一个待打包 worker、少一类回退分支）。

**体积代价**（已实测，非估算）：主包 497KB（gzip 144KB）+ Worker 1286KB（gzip 380KB）+ 字体/CMap/wasm 资源约 3.2MB，全部本地加载，仅让各端安装包从约 1.3MB 涨到约 5MB。

---

## 2. 功能规格

**布局**：`el-card`（header 标题 + 重置）→ 左「预览/结果区」+ 右 320px 参数面板（`grid-template-columns: minmax(0,1fr) 320px`，860px 断点塌单列）→ 卡片外 `.actions`（开始转换 / 取消 / 下载）。

**参数面板**

| 项 | 控件 | 默认 |
| --- | --- | --- |
| 页码范围 | 单选「全部 / 自定义」+ 输入框（`1-5,8` 语法，实时显示"将导出 4 页"） | 全部 |
| 清晰度 | 下拉 96 / 150 / 300 DPI + 「自定义倍率」（0.2–8 滑块，`scale = dpi/72`） | 150 |
| 输出格式 | PNG / JPEG / WebP | PNG |
| 质量 | 滑块 0.3–1.0（JPEG/WebP 时显示） | 0.92 |
| 背景 | 开关「透明 / 白底」（JPEG 时禁用并强制白底） | 白底 |
| 输出方式 | 开关「打包 ZIP / 单页直下」（结果恰为 1 页时禁用 ZIP） | 打包 ZIP |


**交互流程**：拖拽/点击上传 → 解析（`loadingTask.onProgress` 显示百分比）→ 首页缩略图 + 页数 + 页面尺寸（pt）→ 调参 → 逐页渲染（进度 `x/y`、可取消）→ 结果缩略图网格（最多预览 12 张，可点击放大）→ 下载 ZIP 或单张。

**加密 PDF**：上传后内联显示密码框（非弹窗），错误密码落 `el-form-item :error`；未解锁时隐藏「开始转换」。

**错误文案映射**：`InvalidPDFException` → "文件不是有效的 PDF"；`PasswordException` → "PDF 已加密，请输入密码"；含 `fake worker` → "渲染线程加载失败，当前环境限制本地 Worker，请改用浏览器或 VSCode 打开"。

---

## 3. 核心技术实现

### 3.1 资源基址与 Worker（四端通用）

```js
// 四端协议：http(s)/chrome-extension/file/vscode-cdn 都能正确解析
const ASSET_BASE = new URL(import.meta.env.BASE_URL, document.baseURI).href
const PDFJS_BASE = ASSET_BASE + 'pdfjs/'
const WORKER_URL = PDFJS_BASE + 'pdf.worker.min.js'   // 复制时改名 .js，规避 .mjs 的 MIME 风险

let pdfjsPromise = null
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.min.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = WORKER_URL
      return m
    })
  }
  return pdfjsPromise
}
```

> `base: './'` 下 Vite 为 `?url` 生成的是 `new URL('./xxx.mjs', import.meta.url)`；VSCode webview 的资源服务不保证 `.mjs` 映射为 `text/javascript`，一旦给了 `application/octet-stream`，`new Worker(..., {type:'module'})` 与伪 worker 的 `import()` 会同时失败。落 `public/` 并改名 `.js` 可同时消除 MIME 风险与产物不可控问题。
> >
> VSCode 的 `extension.ts` 只改写 `index.html` 里 `src|href="./"` 的静态路径、不使用 `<base>`，所以 `document.baseURI` 就是 `.../media/webview/index.html`，`new URL('./', ...)` 得到正确目录。

### 3.2 附加资源（中文与扫描件的关键）

`public/pdfjs/` 由构建前脚本从 `node_modules/pdfjs-dist` 复制，**必须保留**：

| 源 | 目标 | 体积 | 缺失后果 |
| --- | --- | --- | --- |
| `legacy/build/pdf.worker.min.mjs` | `pdf.worker.min.js` | 1.29MB | 无法渲染 |
| `cmaps/`（169 个 .bcmap） | `cmaps/` | 1.5MB | 中文/日韩 CID 字体未嵌入时乱码或空白 |
| `standard_fonts/`（16 个） | `standard_fonts/` | 804KB | Helvetica/Times 等 14 标准字体缺字 |
| `wasm/{openjpeg,jbig2,qcms_bg}.wasm` + `*_nowasm_fallback.js` + LICENSE | `wasm/` | ~0.93MB | 扫描件（JPEG2000/JBIG2）解码失败或极慢 |
| `iccs/CGATS001Compat-v2-micro.icc` + LICENSE | `iccs/` | 8KB | CMYK 色彩偏移 |


不复制 `wasm/quickjs-eval.*`（0.47MB，PDF 脚本用不到）。脚本以 `.version` 文件做版本短路，避免每次 build 重复复制 190 个文件。

### 3.3 getDocument 配置（每一项都有明确理由）

```js
const task = pdfjsLib.getDocument({
  data: pdfBytes.slice(),                 // pdfjs 会 transfer 并 detach 传入的 buffer，必须传副本
  cMapUrl: PDFJS_BASE + 'cmaps/',         // 四个 URL 必须都以 / 结尾（内部做字符串拼接）
  cMapPacked: true,
  standardFontDataUrl: PDFJS_BASE + 'standard_fonts/',
  wasmUrl: PDFJS_BASE + 'wasm/',
  iccUrl: PDFJS_BASE + 'iccs/',
  disableFontFace: true,                  // VSCode CSP font-src 无 blob:，pdf.js 默认用 FontFace(url(blob:)) 会整页无字
  isEvalSupported: false,                 // VSCode CSP script-src 无 unsafe-eval
  useSystemFonts: false,                  // 四端字形一致
  password: password || undefined,
})
```

### 3.4 渲染主循环（串行 + 立即释放）

```js
for (const pageNum of pages) {
  if (cancelled.value) break
  const page = await pdfDoc.value.getPage(pageNum)
  try {
    const viewport = page.getViewport({ scale })
    const w = Math.ceil(viewport.width), h = Math.ceil(viewport.height)
    if (w * h > 40e6) throw new Error(`第 ${pageNum} 页 ${w}×${h} 过大，请降低清晰度`)  // 留出 Chromium 画布上限余量
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const task = page.render({ canvasContext: canvas.getContext('2d'), viewport, background: bg })
    currentRenderTask.value = task
    await task.promise                     // 取消时抛 RenderingCancelledException
    const blob = await canvasToBlob(canvas, mime, quality.value)
    canvas.width = canvas.height = 0        // 立刻释放像素缓冲
    results.value.push({ page: pageNum, name, size: blob.size, blob, url: URL.createObjectURL(blob) })
  } finally {
    page.cleanup()
  }
  await new Promise((r) => setTimeout(r, 0))  // 让出主线程，进度条与取消按钮才可响应
}
```

- A4@300DPI = 2481×3508 ≈ 35MB RGBA，pdf.js 内部峰值约 2–3 倍；串行 + 逐页释放保证同一时刻只有 1 张画布。
- 预览默认只渲染前 12 张缩略图，超过时可点「查看全部」展开全部页面（再点「收起」还原，`el-image` 懒加载）；结果 Blob 全部保留（ZIP 需要）。
- 超过 50 页时 `ElMessageBox.confirm` 提示耗时与体积。

### 3.5 ZIP（store 模式，逐页喂）

```js
import { Zip, ZipPassThrough } from 'fflate'
const chunks = []
const zip = new Zip((err, dat, final) => { if (err) throw err; if (dat?.length) chunks.push(dat) })
for (const r of results.value) {
  const entry = new ZipPassThrough(r.name)   // level 0：位图已压缩，deflate 只烧 CPU
  zip.add(entry)
  entry.push(new Uint8Array(await r.blob.arrayBuffer()), true)
  await new Promise((res) => setTimeout(res, 0))
}
zip.end()
```

文件名 `${basename}_p${page 补零}.${ext}`，basename 去除 `\/:*?"<>|`。

### 3.6 清理顺序

```js
currentRenderTask.value?.cancel()
await currentRenderTask.value?.promise.catch(() => {})
await loadingTask.value?.destroy().catch(() => {})   // 不要用 pdfDoc.destroy()
pdfDoc.value = null; loadingTask.value = null; pdfBytes.value = null
results.value.forEach((r) => URL.revokeObjectURL(r.url))
URL.revokeObjectURL(thumbUrl.value); URL.revokeObjectURL(zipUrl.value)
```

---

## 4. 文件改动清单

### 阶段 A — 依赖与资源管道

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools/package.json` | deps 加 `"pdfjs-dist": "~5.7.284"`、`"fflate": "^0.8.3"`；scripts 加 `"predev"` / `"prebuild": "node scripts/copy-pdfjs-assets.mjs"` |
| `miaoaa-tools/scripts/copy-pdfjs-assets.mjs` | **新建**（`scripts/` 目录当前不存在，一并创建）。用 `createRequire` 定位 `pdfjs-dist/package.json`，复制 3.2 表格内容，写 `.version` 短路 |
| `miaoaa-tools/.gitignore` | 追加 `public/pdfjs/` |
| `miaoaa-tools/vite.config.js` | 加 `optimizeDeps: { exclude: ['pdfjs-dist'] }`、`build: { chunkSizeWarningLimit: 1200 }` |


验证：`npm run build` 后 `dist/pdfjs/` 应含 worker + `cmaps/(169)` + `standard_fonts/(16)` + `wasm/(11)` + `iccs/` + `.version`。

### 阶段 B — 工具本体

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools/src/views/convert/PdfImageView/pdfUtils.js` | **新建**：`parsePageRange`（全角逗号/顿号/`~`归一、区间反序自动纠正、越界报错、去重升序）、`dpiToScale`、`formatSize`、`MIME`/`EXT` 常量 |
| `miaoaa-tools/src/views/convert/PdfImageView/PdfImageView.vue` | **新建**：第 2、3 节的全部内容 |
| `miaoaa-tools/src/menu.js` | `转换工具` children 末尾（`/convert/json-to-excel` 之后）加 `{ key: '/convert/pdf-to-image', label: 'PDF转图片' }` |
| `miaoaa-tools/src/router/index.js` | `json-to-excel` 路由之后、`/image/crop` 之前插入 `path/name/component/meta` 四项 |


> **位置约束（重要）**：`miaoaa-tools-vscode/scripts/sync-webview.js:51-73` 用精确字符串删除 `audio-to-word` 的菜单项与路由（匹配块以 `],` 结尾）。新增项只能插在 convert 分组内，**不得**追加到音频分组尾或 routes 数组末尾。改完实跑一次 `npm run package`（含 `npm run sync`）确认日志出现「已过滤不可用功能」。

### 阶段 C — 壳的 CSP（推荐执行，各 1 行）

VSCode 与 MV3 扩展的 CSP 默认不含 `'wasm-unsafe-eval'`：扫描件的 JPEG2000/JBIG2 只能走 JS 解码器（`*_nowasm_fallback.js`），单页可能慢数秒。

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools-vscode/src/extension.ts:123` | `script-src ${webview.cspSource} 'nonce-${nonce}'` → 追加 ` 'wasm-unsafe-eval'` |
| `miaoaa-tools-browser/manifest.json` | 新增 `"content_security_policy": { "extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self'" }` |


不改也能出图（自动回退 JS 解码），但扫描件体验明显下降。

### 阶段 D — 文档与计数

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools-doc/docs/tools/convert/pdf-to-image.md` | **新建**，按 `gif-split.md` 结构：简介 / 所属分类 / 使用步骤 / 参数说明 / 技术实现（pdfjs-dist + fflate + Canvas）/ 截图 / 相关工具 |
| `miaoaa-tools-doc/docs/.vitepress/config.mts` | `convertTools` 数组加 `{ text: 'PDF 转图片', link: '/tools/convert/pdf-to-image' }` |
| `miaoaa-tools-doc/docs/tools/index.md` | 总数 36→37；`## 转换工具（16）`→`（17）`；表格加一行 |
| `miaoaa-tools-doc/docs/index.md` | 两处 36→37 |
| `miaoaa-tools-doc/docs/guide/overview.md` | 两处 36→37；转换工具 16→17；**删除「待实现：PDF 和图片互转」** |
| `miaoaa-tools-doc/docs/guide/vscode.md` | 36→37 |
| `README.md`（根） | 36→37 |
| `miaoaa-tools/README.md` | 转换工具行补「PDF 转图片」；**删除第 23 行待实现说明** |
| `miaoaa-tools-browser/manifest.json` | description 36+→37+（注意 132 字符上限，只改数字） |
| `miaoaa-tools-utools/plugin.json` | 同上 |
| 三个壳的 README | 36→37 |


截图 `docs/public/screenshots/convert-pdf-to-image.png` 实现后补，避免文档站构建告警。

### 阶段 E — 回归

`npm run lint` → `npm run build` → 四端实跑（见第 6 节）；三个壳的打包脚本都只是 `copyDir(dist)`，无需改动。

---

## 5. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| VSCode 1.85 = Chromium 114 | pdfjs 6 直接崩 | 锁 `~5.7.284` + legacy 构建（已核实 polyfill 齐全） |
| VSCode CSP `font-src` 无 `blob:` | 文字全部消失 | `disableFontFace: true`（改走矢量路径绘制） |
| VSCode CSP 无 `unsafe-eval` | 字体优化路径抛错 | `isEvalSupported: false` |
| uTools `file://` 下 Worker/资源可能被拦 | 卡主线程或彻底失败 | 依赖 pdfjs 自动伪 worker 回退 + 错误文案映射；**首个实测项**，若彻底不可用，后续可改 `?raw` + Blob URL 方案 |
| `data` 被 transfer 后 detach | 密码重试/二次转换失败 | 每次 `pdfBytes.value.slice()` |
| 300DPI × 100 页 | 内存爆 / 页面崩溃 | 单页 40M px 上限 + 总像素预算确认 + 逐页释放 + 只预览 12 张 |
| VSCode 下载桥 base64 | 大 ZIP 内存翻 1.33 倍 | ZIP 超 200MB 时提示"建议减少页数或降低 DPI" |
| 透明背景 | 多数 PDF 自带白底，导出仍不透明 | 文档注明"仅当页面未绘制底色时生效"，不承诺 |
| `sync-webview.js` 精确匹配 | VSCode 版多出「语音转文字」 | 新增项只放 convert 分组，打包后核对 |
| 安装包 1.3MB → 约 5MB | 首次安装变慢 | 已裁掉 quickjs；如仍嫌大可去掉 `standard_fonts`（−804KB） |


---

## 6. 验收清单

**功能**：中文纯文本 PDF / 未嵌入标准字体英文 PDF / CID 未嵌入中文 PDF（无 CMap 警告）/ 扫描件 JPX / CMYK 彩页 / 加密 PDF（错误+正确密码）/ `1-5,8`、`5-1`、`1,1,2`、`20`（越界）/ 304 页大文件进度与取消 / 300DPI 单页输出 2481×3508 / 透明 PNG 与 JPEG 强制白底 / 单页关闭 ZIP / 中文文件名 ZIP 内不乱码。

**四端**：Web dev、Chrome 扩展（`chrome-extension://` 下 worker 无 404）、VSCode（无 `Promise.withResolvers` 报错、窄宽度塌单列、下载走保存对话框）、uTools（worker 被拦时可读提示或主线程出图）。

**工程**：菜单与 `MenuSearch` 可检索、hash 路由刷新直达、`dist/pdfjs/**` 进入 vsix/upxs/zip、`lint` 与 `build` 无新增告警。

---

## 附录：四端平台兼容性核查

| 平台 | 页面协议 | Worker | 字体 | WASM | 结论 |
|---|---|---|---|---|---|
| Web（dev / 静态站） | `http(s)://` | 正常 | 正常 | 正常 | 无风险 |
| Chrome / Edge 扩展（MV3） | `chrome-extension://` | 正常 | 正常 | 需 CSP 放行 | 低风险 |
| VSCode Webview | `vscode-cdn` | MIME 风险 | **致命坑（已解）** | 需 CSP 放行 | 中，已全部规避 |
| uTools | `file://` | 可能被拦 | 正常 | 正常 | 高，需真机验证 |

**VSCode Webview**
1. `extension.ts:126` 的 `font-src ${cspSource} data:` 不含 `blob:`。pdf.js 默认用 `new FontFace(blob:...)` 加载内嵌字体，被拒后不抛异常，表现为**整页文字消失、只剩图形**。→ `disableFontFace: true`。
2. `script-src` 无 `unsafe-eval`，pdf.js 的 `isEvalSupported` 会用 `new Function`。→ `isEvalSupported: false`。
3. 资源服务不保证 `.mjs` 返回 `text/javascript`，而 worker 以 `new Worker(url, { type: 'module' })` 加载。→ worker 落 `public/` 并改名为 `.js`。
4. `extension.ts` 只改写 `index.html` 中的 `src|href="./..."`，**不注入 `<base>`**。→ 运行时资源基址必须基于 `document.baseURI`，不能用 `import.meta.url`（会指向 `assets/` 子目录）。
5. 下载桥接把 blob 读成 base64 走 postMessage，内存放大 1.33×，叠加原 blob 与字符串拷贝峰值约 3×。→ ZIP 超 200MB 提示降低 DPI 或分批。
6. 底部面板可能极窄，320px 参数面板需 860px 断点塌单列。

**Chrome / Edge 扩展（MV3）**
1. 默认 `extension_pages` CSP 缺 `'wasm-unsafe-eval'`，扫描件退回 JS 解码（功能不丢，单页慢数秒）。→ manifest 加 1 行。
2. MV3 禁止远程代码；本方案资源全本地，合规。
3. `chrome-extension://` 不满足 pdf.js 的 `isValidFetchUrl`（只认 http/https），`useWorkerFetch` 不启用，cmaps/字体改主线程同源 fetch，功能无影响。
4. 包体积由约 1.3MB 增至约 5MB，是四端中唯一用户可直接感知的成本。

**uTools（唯一可能不可用）**
1. `new Worker(file://...)` 可能被 Chromium 安全策略拒绝 → pdf.js 自动切伪 worker（主线程渲染），功能保留、UI 卡顿。
2. 伪 worker 需动态 `import()` 加载 worker 模块，`file://` 下的 ESM CORS 检查可能直接拒绝 → 报 `Setting up fake worker failed`，工具不可用。
3. `fetch(file://...)` 取 cmaps/wasm 可能被拒 → 仅影响未嵌入字体的中文 PDF。
4. 兜底：worker 以 `?raw` 字符串内联 + Blob URL 构造，可绕开协议限制，代价是主 chunk 增加 1.29MB。**需真机实测后再决定是否启用。**

**不受影响**：三个壳的打包脚本均为 `copyDir(dist)`，除 CSP 两行外无需改动；pdfjs 走路由懒加载 + 动态 `import()`，只在进入该工具时加载。