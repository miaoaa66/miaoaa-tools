# 图片转 PDF 工具 — 设计方案

## 1. 结论

**可以实现，且不需要任何服务端能力。** 现有「PDF 转图片」是 `PDF → 位图`，本方案新增互逆的「图片 → PDF」：在 `convert` 分组新增 `/convert/image-to-pdf`，纯前端、离线、四端（Web / 浏览器插件 / VSCode / uTools）通用。

产品上提供**两种排版方式**，共用同一套素材与导出管线：

| 模式 | 行为 | 适用场景 |
| --- | --- | --- |
| 自动排版（默认） | 一页一图，按图片顺序逐页生成；初始按文件名自然排序，可拖拽调序 | 扫描件、照片、批量截图合成 PDF |
| 自由排版 | 页面画布编辑器：从素材条把图片拖入页面任意位置，支持拖动、等比缩放、旋转、层级、多页管理、吸附、撤销重做 | 一页拼多图、证件照排版、凭证粘贴等 |

**技术选型**：`pdf-lib@^1.17.1`（MIT，纯 JS，无 Worker / WASM / 网络请求；`dist/pdf-lib.min.js` 实测 525KB、gzip 206KB，首次点击导出时动态 `import()` 独立 chunk）+ 自研指针手势（不引拖拽库，也不引 fabric / Konva 这类画布编辑器）。

**核心原则**：

1. **预览与导出共享同一份布局模型**（pt 坐标 + 中心点 + 尺寸 + 旋转角）。页面内图片用 DOM 按百分比定位，导出用同一套纯函数换算成 PDF 坐标。**不是把预览截图塞进 PDF**——导出是页面 + 原始图片 XObject，清晰度不受屏幕分辨率影响。
2. **以图片原始压缩数据为主**：JPG / PNG 默认直接嵌入（不二次压缩），仅 EXIF 方向异常、格式不受支持或用户主动开启压缩时才经 canvas 重编码。
3. **两种模式状态隔离**：切换模式不会破坏另一种模式的设置与布局，导出只取当前激活模式。

**明确不做**（范围边界）：PDF 加密、合并已有 PDF、文字 / 水印 / 页码 / 批注、书签、跨页连续画布、多选与对齐分布（列入 P1）。手机端不做专门触屏排版优化，窄屏保证可用即可。

---

## 2. 功能规格

### 2.1 页面结构与整体流程

沿用现有工具的统一骨架：`el-card`（header：标题 + 重置）→ 左「工作区」+ 右 320px 参数面板（`minmax(0,1fr) 320px`，1100px / 860px 两级断点）→ 卡片外 `.actions`（导出 PDF / 取消 / 结果条）。

流程：**拖拽或点击上传（可多选）→ 素材读取与缩略图 → 选择排版方式 → 调整参数 / 排版 → 导出 PDF（自动下载）**。

上传区与工作区互斥（同现有工具：有素材后不再显示大上传框，改为顶部「共 N 张 · 共 xx MB · ＋追加图片 / 清空」信息条）。模式切换放在信息条下方，用 `el-radio-group`（按钮式）：

```
[自动排版（一页一图）]  [自由排版（拖拽布局）]       共 5 张 · 4.2 MB   [＋追加图片] [清空]
```

### 2.2 素材接入与处理

**支持格式**：`.jpg` `.jpeg` `.png` `.webp` `.gif` `.bmp` `.avif`（先按扩展名 / MIME 白名单筛，再以实际解码成功为准）。

| 输入格式 | 原图模式（默认） | 压缩体积模式 | 说明 |
| --- | --- | --- | --- |
| JPEG | 原始字节直接 `embedJpg`；仅当 EXIF 方向非 1 时经 canvas 校正后重编码（JPEG q=0.95） | canvas 重编码为 JPEG（质量 q、长边上限） | 原始嵌入不损失画质，体积最小 |
| PNG | 原始字节直接 `embedPng`，alpha 通道 → PDF SMask | 带透明通道的保留 PNG；不透明的转 JPEG | 透明 PNG 即使压缩也保留透明 |
| WebP / GIF / BMP / AVIF | 解码后编码为 PNG（保留可能的透明；GIF 取首帧） | 编码为 JPEG（透明区域按页面背景色填充） | 无损模式体积可能变大，界面提示可切压缩 |
| HEIC / TIFF / SVG / 多页 TIFF | 不支持，拒绝并提示 | — | 浏览器无法可靠解码或语义不符，不做 |

**接入规则**：

- 多选 / 多次追加均可；同一文件允许重复添加（按素材 id 区分，不按文件名去重）。
- **初始批次按文件名自然排序**（`String.prototype.localeCompare(b, undefined, { numeric: true })`，`img2.jpg` 排在 `img10.jpg` 前）；后续追加保持所选顺序追加到末尾；提供「按文件名排序」按钮可重新排序。
- 读取阶段逐个生成 240px 缩略图（JPEG q=0.8）与原图元信息（宽高、大小、EXIF 方向、透明标记）；原图 `File` 保留引用、导出时再按需读取字节，避免一次性把全部原图读进内存。
- 坏图 / 不支持的文件跳过并汇总提示（「已跳过 2 个文件：a.heic、b.tiff」），不影响其余图片；全部失败则停留在上传态。
- 限额：单张 > 50MB 提示；总数 > 100 张或总大小 > 300MB 二次确认；> 500 张或 > 1GB 拒绝并建议分批。
- 清空 / 重置：清空恢复上传态；重置同时释放所有 `objectURL` 与导出缓存。已有手动排版内容时，重置前 `ElMessageBox.confirm` 确认。

### 2.3 自动排版（默认模式）

一页一图，素材列表顺序即页序。每行结构：序号 + 拖拽手柄 + 页面缩略图 + 文件名 + 像素尺寸 / 体积 + 上移 / 下移 / 移除。缩略图按当前参数渲染为「迷你页面」（真实页面比例、背景色、页边距、图片适配效果），参数变动实时更新。行内同时保留「上移 / 下移」按钮与拖拽手柄，兼顾窄屏与可访问性（与 `GifMergeView` 的既有做法一致）。

| 参数 | 控件 | 默认 | 说明 |
| --- | --- | --- | --- |
| 页面尺寸 | 下拉：跟随图片 / A4 / A3 / A5 / B5 / Letter / 自定义 | 跟随图片 | 跟随图片：页面随每张图片尺寸变化，不留白不裁切 |
| 换算分辨率 | 下拉：72 / 96 / 150 / 300 DPI（「跟随图片」或固定尺寸选「原始尺寸」时显示） | 96 | 仅决定像素换算的物理页面大小，不影响清晰度 |
| 方向 | 单选：自动 / 纵向 / 横向（仅固定尺寸显示） | 自动 | 自动 = 每页按该图片横竖选择最贴合的页面方向 |
| 页边距 | 数字输入 0–50 mm（步进 1） | 0 | 四边等距；背景色会显示在边距区 |
| 适配方式 | 下拉：完整显示 / 填满裁边 / 原始尺寸（仅固定尺寸显示） | 完整显示 | 见下方公式 |
| 背景色 | `el-color-picker`，默认 `#FFFFFF` | 白色 | 填满整页；透明 PNG 下方透出的颜色 |

**布局公式**（`pdfLayout.js` 纯函数，预览与导出共用）：

- 单位换算：`1 mm = 72 / 25.4 pt`，`1 px` 在 DPI 下对应 `px × 72 / DPI pt`；页边距 `m = marginMm × 72 / 25.4`。
- 跟随图片：`imgW = w × 72 / DPI`，`imgH = h × 72 / DPI`，`pageW = imgW + 2m`，`pageH = imgH + 2m`，图片铺满内容区。单边超过 `14400pt`（PDF 页面尺寸上限 200 英寸）时等比缩小页面并提示。
- 固定页面：`contentW = pageW - 2m`，`contentH = pageH - 2m`，图片居中放在内容区内：
  - 完整显示：`s = min(contentW / imgW, contentH / imgH)`，完整可见；
  - 填满裁边：`s = max(...)`，超出内容区的部分裁掉（导出时显式按内容区裁剪，不侵入页边距）；
  - 原始尺寸：`s = 1`（`imgW / imgH` 按 DPI 换算），居中放置，超出内容区部分裁掉。
- 页面预设：A4 210×297mm、A3 297×420mm、A5 148×210mm、B5 176×250mm、Letter 215.9×279.4mm；自定义 10–5000mm。方向「横向」交换宽高。

### 2.4 自由排版（手动拖拽）

**布局**（三栏 + 底部页条）：

```
┌────────┬──────────────────────────────────┬────────────────────┐
│ 素材条  │  页面画布（按容器宽度缩放适配）      │  属性面板           │
│ [缩略]  │   ┌──────────────────────────┐    │ 选中图片：          │
│ [缩略]  │   │    ┌──────┐              │    │  位置 X/Y、宽/高     │
│ [缩略]  │   │    │ 图片  ◢ 手柄         │    │  旋转 ↺90 ↻90 角度  │
│ ...    │   │    └──────┘              │    │  层级 / 移至第 N 页  │
│        │   └──────────────────────────┘    │  删除               │
│        │  [▧1] [2▧] [＋新建页] [复制] [删除] │ 未选中：页面设置     │
│        │                                   │ 图片处理 / 文件名    │
└────────┴──────────────────────────────────┴────────────────────┘
```

- 宽度 ≥ 1100px：三栏 `148px minmax(0,1fr) 300px`；< 1100px：素材条收为画布上方横向滚动条；≤ 860px：与现有工具一致塌成单列（画布 → 页条 → 属性面板），保证 VSCode 窄面板可用。
- 画布宽度自适应（`width: 100%; max-width: 720px`，`aspect-ratio: pageW / pageH`），高度随比例；页面内图片全部用百分比定位，缩放窗口无需 JS 重算；指针坐标换算时读取 `pageEl.getBoundingClientRect()`。

**进入规则**：

- 首次从自动排版切到自由排版时，按当前素材生成初始页面：页面尺寸取自动模式下已选的固定预设 / 自定义（若自动模式为「跟随图片」则用 A4）；方向取自动模式显式方向，若为「自动」则按第一张图的横竖决定；背景色沿用；每张图一页，按自动模式的页边距与适配方式摆放（跟随图片按「完整显示」处理）。切换后 toast 提示「已生成 N 页，可在右侧修改页面尺寸」。
- 手动排版状态在本次会话内保留：切回自动再切回手动不重新生成，除非点击「从自动排版重新生成」（二次确认，清空当前手动布局与撤销历史）。
- 手动模式下新追加的图片只进入素材条（未放置），不自动入页；移除素材会同步移除它在所有页面中的放置（有放置时先确认，并清空撤销历史，见 2.4 撤销重做一节）。

**画布与页面内交互**：

| 操作 | 行为 |
| --- | --- |
| 添加图片 | 从素材条按住拖到页面，松手处为图片中心，加入最上层；默认大小为「等比缩放到页面宽高 70% 以内」；指针不在页面内松手则取消。点击素材条则添加到当前页中心（重叠时按 12pt 阶梯偏移） |
| 选中 | 单击图片选中（显示旋转后的边框与 4 个角手柄）；点页面空白或 Esc 取消。画布分「裁剪层」（`overflow:hidden` 的页面内容）与「浮层」（选框、手柄、参考线，不裁剪），图片越界时手柄仍可操作 |
| 拖动位置 | 指针移动超过 3px 判定为拖动；图片中心跟随指针；中心点约束在页面范围内（允许图片部分溢出版面，导出时按页面裁剪）；拖动中吸附并显示参考线；松手提交一次撤销快照 |
| 缩放 | 拖动四角手柄，**锁定宽高比**，对角顶点保持不动，最小边 8mm；任意旋转角下按图片局部坐标轴计算（见 3.6）；不限制页面边界（允许铺满 / 出血）；松手提交快照 |
| 旋转 | 属性面板「↺ 90° / ↻ 90°」与角度输入（-180°–180°，步进 1°），绕图片中心旋转，位置不变；画布上不做旋转手柄（P1） |
| 层级 | 属性面板：置顶 / 上移 / 下移 / 置底；数据模型中数组顺序即绘制顺序 |
| 删除放置 | 选中后按 Delete / Backspace（焦点不在输入框时）或属性面板「移除」；仅移除该页的这张放置，素材仍在素材条 |
| 移至其他页 | 属性面板「所在页面」下拉选择目标页；坐标不变、越界按中心约束修正，放到目标页最上层 |
| 精确调整 | 属性面板输入 X / Y / 宽 / 高（mm，一位小数；X/Y 为未旋转外框左上角），宽高联动锁比例；`Enter` 或失焦提交一次快照 |

**页面与文档级操作**：

- 页面尺寸（预设 / 自定义 mm）、方向、背景色为**整份手动文档统一**。修改尺寸或方向时，所有页面的图片按比例重排：中心点 `(cx, cy)` 映射为 `(cx × W'/W, cy × H'/H)`，宽高乘 `k = min(W'/W, H'/H)`（保持比例且不越界），旋转角不变；该操作可撤销，并在面板注明「修改页面尺寸会等比缩放内容」。
- 页条支持：新建页（插在当前页后并切换）、复制当前页（含全部放置）、删除当前页（仅 1 页时禁用）、拖拽调整页序；缩略图用素材缩略图 + 相同百分比定位渲染，避免额外解码。
- 空页允许存在（便于先建好页面再放图）；导出时跳过空页并在结果中提示；全部为空则禁止导出并提示。
- 素材条：展示全部素材（含已放置的），右上角显示「已放置 ×N」角标，未放置保持可用；悬停显示「移除」按钮（移除素材，有放置时确认）。
- 页数上限 300 页（超出提示），单页放置数量不设硬限制（实际受内存约束）。

**撤销 / 重做**：

- 覆盖手动文档的布局操作：添加 / 移动 / 缩放 / 旋转 / 层级 / 删除放置 / 跨页移动 / 增删复制页面 / 页重排 / 改页面尺寸与背景 / 从自动重新生成。快照为手动文档的深拷贝（只含 id 与数值，体积极小），最多 50 步。拖动、缩放等连续操作只在松手时入栈。
- 快捷键：`Ctrl+Z` 撤销、`Ctrl+Shift+Z` / `Ctrl+Y` 重做；仅手动模式且焦点不在输入框时生效；工具栏提供撤销 / 重做按钮及禁用态。
- **移除素材不入撤销历史**：因历史快照引用素材 id，移除素材时清空手动撤销历史与重做栈，并在有放置时确认「该图片已放置 N 处，移除后不可恢复」。

### 2.5 导出设置与导出流程

**共用设置**（两种模式都显示在右侧面板底部）：

| 参数 | 控件 | 默认 | 说明 |
| --- | --- | --- | --- |
| 图片处理 | 单选：原图 / 压缩体积 | 原图 | 压缩时显示下方两项 |
| 压缩质量 | 滑块 0.5–0.95（仅压缩） | 0.82 | JPEG 编码质量 |
| 长边上限 | 下拉 2048 / 3000 / 4096 / 不限制 px（仅压缩） | 4096 | 超出等比缩小 |
| 输出文件名 | 文本输入，自动补 `.pdf` | 单张取第一张图片主文件名；多张为「图片合集」 | 过滤 `\/:*?"<>|`，空值回退「图片合集」 |

压缩模式提示：「不透明图片转为 JPEG，透明区域按页面背景色填充；带透明通道的 PNG 保持 PNG」。原图模式提示：「JPG / PNG 直接嵌入，清晰度不损失；WebP 等其他格式会转为 PNG」。

**导出动作**：

- 点击「导出 PDF」后单次完成生成并**直接触发下载**（无需再点一次下载按钮），底部结果条展示：文件名 · 页数 · 体积 · 耗时 ·「再次下载」。再次导出会替换旧结果并释放旧 `objectURL`；导出后若修改任何设置或布局，结果条标记「参数已变更」并禁用「再次下载」。
- 导出中按钮区变为进度条 + 阶段文案（「正在处理图片 3/12」→「正在生成页面 8/12」→「正在写入 PDF…」）+ 取消按钮。取消在图片处理与页面生成阶段生效（阶段间检查标志位），`pdf.save()` 阶段不可中断，完成后直接丢弃结果。
- 导出校验：自动模式需有素材；手动模式需至少一页非空，否则禁用 / 报错并提示「请先向页面添加图片」。手动模式跳过空页时在结果条注明「已跳过 2 个空白页」。
- 错误提示带定位信息：如「第 3 张图片（IMG_003.webp）解码失败」「第 2 页生成失败」「图片过大，请开启压缩体积或先缩小图片」。

### 2.6 范围与优先级

| 优先级 | 内容 |
| --- | --- |
| **P0（本期）** | 批量上传与自然排序、自动排版（页面尺寸 / 换算 DPI / 方向 / 页边距 / 适配 / 背景 / 排序）、自由排版（拖入、移动、吸附、等比缩放、旋转、层级、精确输入、跨页移动、页管理与页重排、撤销重做）、两种图片处理模式、导出与进度 / 取消、窄屏降级、文档与四端回归 |
| **P1（后续增强）** | 画布旋转手柄、方向键微调（1pt / Shift 10pt）、多选与对齐 / 分布、画布缩放、拖到页缩略图跨页移动、剪贴板粘贴图片、自动网格（每页 2/4/9 张）、每页独立尺寸 |
| **明确不做** | PDF 加密、合并已有 PDF、水印 / 文字 / 页码（中文需嵌入字体，成本高）、书签、云上传、HEIC / TIFF / SVG 解码 |

---

## 3. 核心技术实现

### 3.1 技术选型对比

| 方案 | 结论 | 依据 |
| --- | --- | --- |
| **pdf-lib 1.17.1（选用）** | ✅ | MIT、纯 JS、ESM / CJS 双构建；`dist/pdf-lib.min.js` 实测 525KB（gzip 206KB），动态 `import()` 为独立 chunk；原生支持 `embedJpg` / `embedPng` 原始字节直接嵌入、PNG alpha → SMask、自定义页面尺寸、坐标变换、对象流压缩；顶层导出 `pushGraphicsState / popGraphicsState / rectangle / clip / endPath` 操作符，可做内容区裁剪。缺点是最后发布于 2023 年、不支持加密与 WebP 直接嵌入——前者非需求，后者由 canvas 兜底。 |
| jsPDF 4.x | ❌ | 面向文本排版设计，图片经内部 canvas 重编码，体积更大、对"原始字节直嵌"控制弱；本工具只需要画图与分页，pdf-lib 的 API 更直接。 |
| 自写 PDF 生成器 | ❌ | 仅 JPG 直嵌尚可，但 PNG alpha（SMask / 滤波重建）、多页交叉引用、对象流、裁剪与旋转都要自行维护，跨阅读器兼容风险与维护成本远高于 206KB 的依赖。 |
| html2canvas + 图片塞 PDF | ❌ | 预览截图导出，清晰度受屏幕分辨率限制、文字与图片失真、透明背景变白，与"图片转 PDF"的保真目标相悖。 |

- pdf-lib 通过 `import('pdf-lib')` 在首次导出时按需加载（与现有 `loadPdfjs()` 缓存 Promise 的模式一致），不进入首屏 chunk；`vite.config.js` 现有 `chunkSizeWarningLimit: 1200` 已覆盖，无需改构建配置，也不需要 `public/` 资源与 `pre*` 复制脚本。
- pdf-lib 无 Worker、无 WASM、无 `eval`、无网络请求，四端 CSP 均无需改动（详见附录）。

### 3.2 数据模型

```js
// 素材（上传的每张图）
asset = {
  id, name, size, type,
  file,                  // 原始 File，导出时按需 arrayBuffer()
  width, height,         // 已按 EXIF 方向校正后的像素尺寸
  exifOrientation,       // 1–8；非 1 时禁止直接嵌入原始 JPEG 字节
  pngHasAlpha,           // PNG IHDR 颜色类型 4/6 或存在 tRNS
  thumbUrl,              // 240px 缩略图 objectURL（onBeforeUnmount / 移除时 revoke）
}

// 自动排版设置（document 级）
auto = {
  order: [assetId],              // 页序
  pageMode: 'fit' | 'preset' | 'custom',
  preset: 'a4', custom: { w: 210, h: 297 },   // mm
  orientation: 'auto' | 'portrait' | 'landscape',
  fitDpi: 96, marginMm: 0,
  fit: 'contain' | 'cover' | 'original',
  background: '#ffffff',
}

// 自由排版文档（document 级）
manual = {
  initialized: false,
  pageW, pageH,                  // pt，整份文档统一
  background: '#ffffff',
  pages: [{ id, items: [item] }], // items 数组顺序 = 绘制层级
  activePageId, selectedItemId,  // 选中态不入撤销快照
}
item = {
  id, assetId,
  cx, cy,                        // 图片中心，pt，原点为页面左上角，y 向下
  w, h,                          // 图片未旋转时的外框，pt；宽高比 = 素材宽高比
  rotation,                      // 度，屏幕顺时针为正（与 CSS rotate 一致）
}

// 导出共用设置
exportOpts = { compress: false, quality: 0.82, maxEdge: 4096, filename: '' }
```

- `asset.file`、`thumbUrl` 等原始对象放 `shallowRef` / `markRaw`，避免 Vue 深度代理 Blob 带来的性能与兼容问题（沿用现有工具对 `results` 使用 `shallowRef` 的做法）。
- 自动页内容不落盘：由 `resolveAutoPage(asset, auto)` 实时计算；手动页内容存 `item`。导出时把两种模式统一编译为 `{ pageW, pageH, background, ops: [{ image, cx, cy, w, h, rotation }] }` 的绘制任务列表。

### 3.3 坐标系与导出绘制（关键正确性）

预览与 PDF 的差异只有两点：**y 轴方向**（DOM 向下、PDF 向上）与**旋转方向**（CSS 正角为屏幕顺时针，PDF 正角为逆时针）。

- DOM 预览：`left = cx / pageW * 100%`，`top = cy / pageH * 100%`，`width = w / pageW * 100%`，`height = h / pageH * 100%`，`transform: translate(-50%, -50%) rotate(rotation deg)`。百分比定位使画布缩放时无需重算坐标。
- PDF 导出：已核实 pdf-lib 1.17.1 的 `drawImage` 实现为 `translate(x, y) → rotate(θ) → scale(w, h) → drawObject`，即 **绕左下角 `(x, y)` 旋转**（正角逆时针）。为绕图片中心旋转，设 PDF 中心 `(CX, CY) = (cx, pageH - cy)`，PDF 旋转角 `θ = -rotation`（弧度 `rad`）：

```js
// placementToPdf(item, pageH)
const rad = (-item.rotation * Math.PI) / 180          // CSS 顺时针 → PDF 逆时针取反
const CX = item.cx
const CY = pageH - item.cy                            // 翻转 y 轴
const x = CX - ((item.w / 2) * Math.cos(rad) - (item.h / 2) * Math.sin(rad))
const y = CY - ((item.w / 2) * Math.sin(rad) + (item.h / 2) * Math.cos(rad))
return { x, y, width: item.w, height: item.h, rotate: degrees(-item.rotation) }
// page.drawImage(pdfImage, { x, y, width, height, rotate: degrees(-item.rotation) })
```

校验样例：`w=2, h=1`，CSS `rotation=90°`（屏幕顺时针 90°），PDF 角度 `-90°`；中心 `(5,5)` 时解出 `x=4.5, y=6`，`drawImage` 后局部中心 `(1, 0.5)` 经旋转平移落在 `(5,5)`。实现时用 0° / 90° / 180° / 270° 与 30° 五个用例逐一对拍预览与导出结果（`pdfLayout.js` 纯函数，便于单测）。

**页面绘制顺序**（保证背景、透明、裁剪正确）：

```js
const page = pdf.addPage([pageW, pageH])
if (background !== '#ffffff') {
  page.drawRectangle({ x: 0, y: 0, width: pageW, height: pageH, color: hexToRgb(background) })
}
// 显式裁剪到页面（自动模式为内容区，手动模式为整页），避免 cover / 越界图片画到页外
page.pushOperators(
  pushGraphicsState(),
  rectangle(clip.x, clip.y, clip.w, clip.h),   // PDF 坐标，原点左下
  clip(),
  endPath(),
)
for (const op of ops) {                          // ops 顺序即层级
  const { x, y, width, height, rotate } = placementToPdf(op, pageH)
  page.drawImage(embedCache.get(op.assetId), { x, y, width, height, rotate })
}
page.pushOperators(popGraphicsState())
```

- 自动模式的 `clip` 为内容区（页面去掉四边页边距），手动模式为整页 `(0, 0, pageW, pageH)`；`cover` 与溢出图片因此不会侵入页边距或画到 MediaBox 外。
- 透明 PNG 有 SMask，会在背景色（或下层图片）之上正确透出；页面背景最后绘制一次，order 保证「页背景 → 图片按层级」。

### 3.4 图片规范化（imageMeta.js + pdfExport.js）

1. **上传读取**：`URL.createObjectURL(file)` → `new Image()` → `decode()`（现代 Chromium 自动应用 EXIF 方向，`naturalWidth/naturalHeight` 即校正后尺寸）→ 画 240px 缩略图 → 读取元信息。JPEG 用 `file.slice(0, 128KB)` 解析 APP1（`Exif\0\0`、TIFF 头、IFD0 标记 `0x0112`）得到 orientation；PNG 解析 IHDR（第 25 字节颜色类型，4/6 表示 alpha；索引色检查 `tRNS` 块）。
2. **导出时按素材逐个嵌入，缓存 `assetId → PDFImage`**（同一图片在拼贴中出现多次只嵌入一次，PDF 内共享同一 XObject）：
   - 原图模式 · JPEG 且 `exifOrientation === 1`：`pdf.embedJpg(bytes)`。
   - 原图模式 · PNG：`pdf.embedPng(bytes)`（含 alpha → SMask；超大 PNG 经 UPNG 纯 JS 解码较慢，进度按图片推进并提示可切压缩）。
   - 原图模式 · 其他格式，或 JPEG 方向异常：`<img>` 解码 → 按目标尺寸画 canvas → 方向异常用 JPEG q=0.95 重编码、其他格式编码 PNG → 再 `embedJpg/embedPng`。
   - 压缩模式：不透明图片画 canvas（等比缩到长边上限，`imageSmoothingQuality = 'high'`，透明区域先铺页面背景色）→ JPEG q → `embedJpg`；带透明通道的 PNG 保留 PNG 直嵌（不缩不放，避免透明语义丢失；面板提示）。**整个导出过程同一时刻只持有 1 张待转码图片的 canvas**，用后 `canvas.width = canvas.height = 0` 立即释放。
3. **保护**：重编码路径画布单边 > 16384 或面积 > 40M 像素时拒绝并提示「图片过大，请开启压缩体积或先缩小图片」（与现有 `PdfImageView` 的 40M 上限一致）；原始字节嵌入不经过 canvas。`canvas.toBlob` 返回空时抛错，避免产出坏 PDF。

### 3.5 导出管线（pdfExport.js）

```js
// 纯 JS 模块，不依赖 Vue，便于测试
export async function buildPdf({ assets, assetMap, ops, options, onProgress, isCancelled }) {
  const { PDFDocument, degrees, rgb, pushGraphicsState, popGraphicsState,
          rectangle, clip, endPath } = await import('pdf-lib')
  const pdf = await PDFDocument.create()
  pdf.setTitle(baseName); pdf.setCreator('Miaoaa Tools'); pdf.setProducer('Miaoaa Tools')
  pdf.setCreationDate(new Date()); pdf.setModificationDate(new Date())

  // 1) 嵌入引用到的唯一素材：onProgress('images', i, n)，阶段间检查 isCancelled()
  // 2) 逐页绘制：onProgress('pages', i, n)
  // 3) 保存：onProgress('save'); const bytes = await pdf.save({ useObjectStreams: true })
  return new Blob([bytes], { type: 'application/pdf' })
}
```

- 进度回调 `{ stage, current, total }`；取消标志在图片之间、页面之间、阶段之间检查；取消即丢弃 PDF 对象与已读缓冲。
- 保存后 `URL.createObjectURL(blob)` → 复用现有工具的 `downloadBlob`（`<a download>`）触发下载；VSCode Webview 的下载桥已有该路径，无需新增通信协议。
- 结果条保存上次导出的 `{ url, name, size, pages, skippedEmpty, elapsedMs }`；下次导出、清空、重置、组件卸载时 `URL.revokeObjectURL`。
- 错误映射：`image/*` 解码失败 → 指出文件名；`RangeError` / 内存不足 → 建议开启压缩或减少图片；`pdf-lib` 嵌入异常 → 指出第几张；页面生成异常 → 指出页码。

### 3.6 指针手势、吸附与几何（pdfLayout.js / ManualBoard.vue）

不引拖拽库：统一用 Pointer Events + `setPointerCapture`（鼠标 / 触控笔 / 触屏一致，VSCode Webview 与 Chrome 扩展内表现稳定）。每次只允许一个活动手势（拖入 / 移动 / 缩放 / 列表排序 / 页排序），手势结束或 `pointercancel` 统一清理。

- **屏幕 → pt**：`scale = pageEl.getBoundingClientRect().width / pageW`；`Δpt = ΔscreenPx / scale`。百分比定位保证只读一次尺寸即可换算。
- **吸附（仅移动）**：阈值 8 CSS px（换算为 `8 / scale` pt）。候选线为 X / Y 两组：页面左 / 中 / 右（或上 / 中 / 下），以及其他图片旋转后 AABB 的左 / 中 / 右（上 / 中 / 下）。取各轴差值绝对值最小且小于阈值的一条，将图片中心平移对齐，并渲染参考线；命中后松手坐标按 `0.1mm` 取整。
- **旋转后 AABB**：半宽 `halfW = (w·|cosθ| + h·|sinθ|) / 2`，半高 `halfH = (w·|sinθ| + h·|cosθ|) / 2`（θ 为弧度）；AABB 用于吸附与命中参考，不需要考虑顺时针方向。
- **等比缩放（任意旋转角）**：设被拖角相对中心的方向符号 `(sx, sy) ∈ {±1}²`，固定对角顶点为 `A = center - sx·(w/2)·u - sy·(h/2)·v`，其中 `u = (cosθ, sinθ)`、`v = (-sinθ, cosθ)` 为屏幕坐标下的局部轴（θ 为屏幕顺时针角）：
  - 指针 `P` 在局部轴上的投影相对 `A` 的有效边长：`pw = ((P - A)·u)·sx`、`ph = ((P - A)·v)·sy`；
  - 由宽高比锁定的缩放系数 `s = (pw / w + ph / h) / 2`，新尺寸 `w' = max(minSide, w·s)`、`h' = w'·(h/w)`；
  - 新中心 `center' = A + sx·(w'/2)·u + sy·(h'/2)·v`。
  - 该式在 0° / 90° 等角度下自然退化为普通角缩放，保证对角点不动。
- **列表排序（自动页序 / 页条）**：指针按在拖拽手柄上开始排序，记录各项中线位置，根据指针当前坐标计算插入索引，实时移动数组并显示占位高亮；`Esc` 或 `pointercancel` 还原。行内「上移 / 下移」按钮走同一套数组变更与快照逻辑。
- **撤销**：所有操作调用 `manualCtx.commit(label)` 前先保存快照；连续手势只在 `pointerup` 时入栈一次；使用 `structuredClone` 或手写 JSON 克隆（数据只含 id 与数字，开销可忽略）。

### 3.7 性能与资源管理

- 缩略图统一 240px，列表 / 素材条 / 页条均复用同一 `thumbUrl`；不渲染高清预览 canvas。
- 导出按素材顺序读取 `File` 字节并嵌入，不预先 `arrayBuffer()` 全部文件；`PDFImage` 缓存避免重复嵌入；canvas 用完即释放。
- `watch` 只监听参数对象与文档的浅层变更；避免对 `assets` 做深度监听（File 对象大且不可枚举）。
- 清理清单（`onBeforeUnmount` / `reset`）：置取消标志、`revokeObjectURL` 所有缩略图与导出 URL、清空撤销栈与导出缓存、移除 window 级键盘监听。

---

## 4. 文件改动清单

### 阶段 A — 依赖

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools/package.json` | dependencies 增加 `"pdf-lib": "^1.17.1"`（安装后以实际解析版本为准） |

无需新增构建脚本、`public/` 资源、Vite 配置或 CSP 改动。

### 阶段 B — 工具本体（均新建，位于 `miaoaa-tools/src/views/convert/ImageToPdfView/`）

| 文件 | 职责 |
| --- | --- |
| `pdfLayout.js` | 常量（页面预设、限额、`MM_TO_PT`）、`pageToPt`、`resolveAutoPage`（自动页面尺寸 + 适配 + 背景）、`computeAutoPlacement`（统一为 `ops`）、`placementToPdf`（中心 + 旋转 → pdf-lib 参数）、`itemAabb`、`resizeItem`、`snapMove`、`scaleItemsOnPageResize`、`sanitizeBaseName`、`hexToRgb` |
| `imageMeta.js` | `readImageAsset(file)`：解码校验、方向校正后的宽高、EXIF 方向解析、PNG 透明标记、240px 缩略图；`encodeAssetForPdf(asset, opts)`：原图 / 压缩两种模式下的字节或转码结果 |
| `pdfExport.js` | `buildPdf({ assets, assetMap, pageSpecs, options, onProgress, isCancelled })`：动态加载 pdf-lib、嵌入素材缓存、逐页绘制（背景 → 裁剪 → 图片）、保存 Blob；错误定位信息 |
| `useManualDoc.js` | 手动文档状态与操作（初始化、选中、增删改放置、页操作、页面尺寸重排、撤销重做栈、快捷键处理所需动作） |
| `ManualBoard.vue` | 自由排版工作区：素材条、页面画布（裁剪层 + 浮层）、页缩略图条、拖入 / 移动 / 缩放 / 吸附 / 页与素材排序手势；通过 props 接收 `manualCtx` 与 `assets`，全部变更走 `manualCtx` 方法 |
| `ImageToPdfView.vue` | 页面壳：上传与素材读取、信息条、模式切换、自动排版列表与右侧参数面板、手动属性面板（读 `manualCtx`）、导出动作 / 进度 / 结果条、重置与清理 |

> 组件体量参考：`PdfImageView.vue` 约 1000 行；本工具交互更多，拆成上表 6 个文件，`ImageToPdfView.vue` 目标控制在 700 行内，`ManualBoard.vue` 约 400–500 行。

### 阶段 C — 接入菜单与路由

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools/src/menu.js` | 「转换工具」children 中 `/convert/pdf-to-image` 之后新增 `{ key: '/convert/image-to-pdf', label: '图片转PDF' }` |
| `miaoaa-tools/src/router/index.js` | `pdf-to-image` 路由之后插入 `path: '/convert/image-to-pdf'`、`name: 'image-to-pdf'`、懒加载 `ImageToPdfView.vue`、`meta: { title: '图片转PDF' }` |

### 阶段 D — 文档与计数

当前实际 36 个工具、转换工具 17 个；新增后为 **37 个工具、转换工具 18 个**。

| 文件 | 改动 |
| --- | --- |
| `miaoaa-tools-doc/docs/tools/convert/image-to-pdf.md` | **新建**，按 `pdf-to-image.md` 结构：简介 / 所属分类 / 使用步骤（自动 + 自由排版）/ 参数说明 / 技术实现（pdf-lib + Canvas + Pointer Events）/ 使用限制 / 截图 / 相关工具 |
| `miaoaa-tools-doc/docs/.vitepress/config.mts` | `convertTools` 数组末尾追加 `{ text: '图片转 PDF', link: '/tools/convert/image-to-pdf' }` |
| `miaoaa-tools-doc/docs/tools/index.md` | 共 36→37；`## 转换工具（17）`→`（18）`；表格追加一行 |
| `miaoaa-tools-doc/docs/tools/convert/pdf-to-image.md` | 「相关工具」增加图片转 PDF 链接（可选） |
| `miaoaa-tools-doc/docs/index.md` | 两处 36→37（第 22 行标题、第 57 行） |
| `miaoaa-tools-doc/docs/guide/overview.md` | 两处 36→37；分类表转换工具 17→18、内容补充「图片转 PDF」 |
| `miaoaa-tools-doc/docs/guide/vscode.md` | 36→37 |
| `README.md`（根） | 第 3 行 36→37 |
| `miaoaa-tools/README.md` | 「转换工具」行补「图片转 PDF」 |
| `miaoaa-tools-browser/manifest.json` | description 36→37（注意 132 字符上限，只改数字） |
| `miaoaa-tools-utools/plugin.json` | description 36→37；可在「PDF 转图片」后补「、图片转 PDF」（受长度限制则只改数字） |
| 三个壳的 README | 36→37 |
| `miaoaa-tools-doc/docs/public/screenshots/convert-image-to-pdf.png` | 实现后补截图（避免文档站构建告警） |

### 阶段 E — 回归

`npm run lint` → `npm run build` → 核对产物：出现独立的 `pdf-lib-*.js` 异步 chunk（约 500KB / gzip 200KB 级），首屏入口 chunk 体积无明显增长 → 四端实跑（见第 6 节）。三个壳的打包脚本均为 `copyDir(dist)`，无需改动。

---

## 5. 风险与对策

| 风险 | 影响 | 对策 |
| --- | --- | --- |
| JPEG 带 EXIF 方向，直接嵌入不生效 | 导出后照片横躺 / 倒置 | 上传时解析 APP1 `0x0112`；方向非 1 一律经 `<img>`（自动校正）→ canvas 重编码后再嵌入；原始字节直嵌仅用于方向为 1 的 JPEG |
| pdf-lib 不支持 WebP / GIF / BMP / AVIF 直接嵌入 | 这些图片无法导出 | 统一通过 canvas 转 PNG（原图模式）/ JPEG（压缩模式）；与用户预期不同处已在面板与文档明示 |
| 超大 PNG 在 `embedPng`（UPNG 解码）时慢、占内存 | 导出卡顿甚至失败 | 进度按图片推进；面板提示可切「压缩体积」；重编码路径设 40M 像素 / 16384 边长上限；提示分批 |
| 透明 PNG 与页面背景 / 叠加顺序 | 透明区域变白或盖住下层 | PNG 保留 SMask；先画页面背景再按层级画图；压缩模式不把透明 PNG 转 JPEG，提示文案明确 |
| 旋转后缩放手柄方向、定位漂移 | 手动排版不可用 | 采用中心点模型 + 局部轴投影公式（3.6）；`placementToPdf` 与 `resizeItem` 作为纯函数，对 0/90/180/270/30° 逐一验收 |
| 预览与导出不一致 | 用户不信任工具 | 预览与导出共用 `computeAutoPlacement` / `item` 模型与同一套尺寸换算；导出显式裁剪到内容区；验收逐项对拍 |
| 窄屏（VSCode 底部面板）三栏不可用 | 手动排版无法操作 | 1100px 收素材条为横向滚动条、860px 塌单列；画布按宽度自适应，不设固定画布高度 |
| 大量图片 / 大文件内存峰值 | 页面卡死或崩溃 | 原图 File 不预读；同刻仅 1 张转码 canvas；>100 张或 >300MB 二次确认；>500 张或 >1GB 拒绝；VSCode 下载桥 base64 放大（PDF > 200MB 提示压缩或分批，沿用现有 ZIP 的提示阈值） |
| pdf-lib 自 2023 年未更新 | 后续维护风险 | MIT、纯 JS、API 稳定、使用广泛；封装在 `pdfExport.js` 单一模块内，必要时可替换为维护分支或 `@cantoo/pdf-lib`；本期不依赖其加密与字体能力 |
| 导出后修改参数，用户仍点「再次下载」拿到旧文件 | 误用旧结果 | 结果条在任意设置 / 布局变更后标记「参数已变更」并禁用「再次下载」，重新导出后恢复 |
| 移除素材后撤销栈引用已删素材 | 撤销后空白 / 报错 | 移除素材时清空手动撤销 / 重做历史，并在有放置时二次确认（2.4） |
| 全部页面为空仍导出 | 产出 0 页无效 PDF | 导出前校验非空页；全部为空禁用按钮并提示；部分为空跳过并提示 |
| 超长全景图页面超过 PDF 上限 | 阅读器异常 | 跟随图片模式页面单边限制 14400pt，超出等比缩小并提示 |

---

## 6. 验收清单

**功能 · 自动排版**

- 多选 JPG / PNG / WebP 上传，初始顺序按 `img2 < img10` 自然排序；追加不改变已有顺序；「按文件名排序」生效；拖拽与上移 / 下移调整页序后导出顺序一致。
- 默认「跟随图片 + 96 DPI + 无页边距」：页面尺寸 = `px × 72 / 96`，一页一图；切换 300 DPI 后物理尺寸变小；超宽全景图被限制在 14400pt 内并提示。
- A4 纵向 / 横向 / 自动：自动方向按每张图横竖逐页切换；页边距 10mm 时背景色显示在边距内；完整显示 / 填满裁边 / 原始尺寸三种适配下，预览与导出一致，cover 不侵入页边距。

**功能 · 自由排版**

- 首次切换初始化规则正确（固定预设沿用、跟随图片用 A4、每图一页）；切回自动再切回手动保留原布局；「从自动排版重新生成」需确认并清空撤销历史。
- 从素材条拖入页面松手处为图片中心；点击素材添加到当前页；默认大小不超过页面 70%；重叠放置按 12pt 偏移。
- 拖动时吸附页面边 / 中心与其他图片边 / 中心并显示参考线；越界图片被裁剪但选框手柄可操作；Delete 与面板移除均可用。
- 图片旋转 90° / 任意角度后四角缩放对角点稳定、宽高比不变、最小边 8mm；层级四个操作、跨页移动、精确输入宽高联动比例。
- 页面新建 / 复制 / 删除（最后一页不可删）/ 拖拽重排；改页面尺寸或方向后内容等比缩放且可撤销；撤销 / 重做 20 步以上正确，拖动只在松手入栈一次。
- 空页允许存在；导出跳过空页并在结果条提示；全部为空禁用导出。

**功能 · 图片与导出**

- 带 EXIF 方向 90° / 180° / 270° 的相机 JPEG 导出方向正确（与系统图片查看器一致）；普通 JPEG 走原始字节嵌入（无二次压缩痕迹）。
- 透明 PNG 放在彩色页面背景与另一张图片上方时，透明区域正确透出；压缩模式下仍保持透明。
- 压缩模式：长边按 4096 缩小、JPEG 质量可调、文件体积明显下降；大图画布超限时有明确报错。
- 输出文件名：中文、空格、非法字符 `\/:*?"<>|`、留空回退「图片合集」、自动补 `.pdf`；单张默认取图片主文件名。
- 导出进度分阶段展示、可取消（取消后无文件下载、无残留 URL）；结果条显示页数 / 体积 / 耗时 /「再次下载」，改参数后标记过期。
- 上传报错文案：不支持格式跳过汇总、损坏图片、HEIC 提示先转 JPG、追加后清空恢复上传态。

**四端**

- Web dev：全流程正常，刷新 `/convert/image-to-pdf` 直达。
- Chrome / Edge 扩展：`chrome-extension://` 下导出下载正常；CSP 未改动无报错；无远程代码请求。
- VSCode 1.85 最低版本：窄宽度下自动模式单列、手动模式画布 / 横向素材条 / 属性面板依次可用；导出经下载桥正常保存；控制台无 CSP 报错。
- uTools：`file://` 下动态加载 pdf-lib chunk、导出与下载正常。

**工程**

- 菜单搜索「图片转PDF」可命中；`lint`、`build` 无新增告警；`dist` 中 pdf-lib 为独立异步 chunk；文档站构建通过，截图与计数已更新；`PDF 转图片` 与 `图片转 PDF` 文档互链。

---

## 附录：四端兼容性核查

| 平台 | 页面协议 | 动态 chunk | Canvas / Blob | 指针事件 | 结论 |
| --- | --- | --- | --- | --- | --- |
| Web（dev / 静态站） | `http(s)://` | 正常 | 正常 | 正常 | 无风险 |
| Chrome / Edge 扩展（MV3） | `chrome-extension://` | 正常 | 正常 | 正常 | 无风险，无需改 CSP |
| VSCode Webview | `vscode-cdn` | 与现有路由 chunk 机制一致 | 正常 | 正常 | 无风险，无需改 CSP |
| uTools | `file://` | 与现有路由 chunk 机制一致 | 正常 | 正常 | 无风险 |

**说明**：与 PDF 转图片不同，本工具不使用 Worker、WASM、eval、远程 fetch 或内嵌字体，因此不受 `script-src` / `font-src` CSP 限制；仅依赖 canvas 编解码与 `URL.createObjectURL`，四项均为四端既有能力（`PdfImageView`、`ImageToIcoView` 等已在使用）。VSCode 下载桥接的 base64 内存放大问题在超大 PDF 时提示分批或压缩；窄面板通过 1100px / 860px 两级断点降级。pdf-lib 通过动态 `import()` 生成独立 chunk，沿用现有 `base: './'` 相对路径机制，在四种协议下均可按需加载。
