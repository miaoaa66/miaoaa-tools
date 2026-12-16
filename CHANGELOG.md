# 更新日志

本文件记录 Miaoaa Tools 各版本的主要变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。安装包见 [Gitee Releases](https://gitee.com/miaoaa66/miaoaa-tools/releases)（[GitHub Releases](https://github.com/miaoaa66/miaoaa-tools/releases) 为镜像）。

## [Unreleased]

## [1.4.0] - 2026-12-16

### 新增

- Web 应用左侧导航栏底部新增版本号与「意见反馈」入口：版本号 `v1.4.0` 由 `vite.config.js` 在构建时从 `miaoaa-tools/package.json` 注入（`__APP_VERSION__`），不再手写；「意见反馈」新标签页打开 Gitee Issues。
- 新增仓库级发版脚本（在仓库根目录执行，只依赖 Node）：
  - `npm run bump -- <X.Y.Z>` / `npm run bump` / `npm run bump:check`：以 `miaoaa-tools/package.json` 为唯一基准，统一写入或校验全仓 15 处版本号（各子包 `package.json` 与 `package-lock.json`、仓库根 `package.json`、浏览器两份 manifest、uTools `plugin.json`、文档站、README 版本引用）；只允许递增，`--dry-run` 可预览，同步时拒绝静默回退高于基准的版本。
  - `npm run release`：一条命令打包全部形态——浏览器插件 `.zip` + `.xpi`、VSCode 插件 `.vsix` 并组装 uTools `dist/`，Web 应用只构建一次；先校验版本号一致与依赖，产物统一收集到 `release/v<版本>/` 并生成 `MANUAL_STEPS.md` 人工收尾清单；支持 `--only=browser|utools|vscode`、`--with-docs`。
- 浏览器插件新增 `npm run sign:firefox:listed`（`web-ext sign --channel=listed`），用于直接提交 AMO 商店上架审核；`sign:firefox` 保持 `--channel=unlisted`，仅签名不上架。

### 变更

- VSCode 插件 `package.json` 补充 `repository` 字段（指向 Gitee 主仓库），`npm run package` 移除 `--allow-missing-repository`。
- 全仓版本号升至 1.4.0，README 安装包文件名与版本引用同步更新。

### 文档

- README 重构为“根 README 导航 + 各子目录 README 承载细节”：根 README 增补各形态说明与发版脚本用法；浏览器插件 README 补充 Chrome / Edge 离线安装示意图、Firefox 签名说明与三个商店的发布注意点；VSCode 插件与 uTools 插件 README 补充 Marketplace / 插件市场发布流程与官方文档链接。
- 文档站各形态指南同步补充下载发布入口、部署说明与官方文档引用（安装、打包、商店上架流程以各子目录 README 为准）。
- 设计文档 `PDF转图片-实施方案.md`、`图片转PDF-设计方案.md` 归档至 `docs/design/`，新增归档说明 `docs/design/README.md`。
- 新增本更新日志 `CHANGELOG.md`，并补充文档站说明 `miaoaa-tools-doc/README.md`。

## [1.3.0] - 2026-12-16

### 新增

- 新增「图片转 PDF」工具，工具总数增至 37 个：
  - 自动排版（默认）：一页一图批量合并，按文件名自然排序，可拖拽调整页序；
  - 自由排版：页面画布拖拽拼版，支持移动吸附、等比缩放、旋转、层级调整、多页管理、撤销重做；
  - 页面选项：页面尺寸预设 / 自定义、换算分辨率（72–300 DPI）、方向、页边距、适配方式（完整显示 / 填满裁边 / 原始尺寸）、背景色；
  - 保真：JPEG / PNG 默认以原始字节直嵌，EXIF 方向非 1 时先校正，透明 PNG 以 SMask 保留透明；可选「压缩体积」导出；
  - 基于 `pdf-lib` 纯前端实现，首次导出时按需动态加载。

### 变更

- 各形态与文档版本号升至 1.3.0，工具数量表述同步为 37 个。

## [1.2.1] - 2026-12-04

> 该版本未单独生成 Release 页，构建产物随后随 1.3.0 一并发布。

### 新增

- 浏览器插件新增 Firefox 版本：采用事件页 `background.scripts` 的 MV3 清单，声明 `gecko.id`、`strict_min_version: 140.0` 与 `data_collection_permissions: none`；打包同时产出 Chromium（`.zip`）与 Firefox（`.xpi`）两份产物。

### 修复

- 剪贴板：uTools 的 `preload.js` 不再改写 `navigator.clipboard` 原型，改为只暴露 `window.__MIAOAA_HOST__` 宿主桥接；新增 `src/utils/clipboard.js`，按「原生 API → 宿主桥接 → `execCommand`」逐级降级，16 个视图统一改用。

### 移除

- **破坏性变更**：下线「语音转文字」工具。该功能依赖浏览器厂商云端识别，与本地离线、数据不上传的定位冲突，且在 uTools / VSCode 容器内不可用；工具数由 37 减至 36。

### 变更

- 精简浏览器插件市场介绍文案；同步各形态与文档中的工具数与“本地离线”表述。

## [1.2.0] - 2026-11-29

### 新增

- 新增「PDF 转图片」工具（工具总数由 36 增至 37）：
  - 逐页渲染为 PNG / JPEG / WebP，支持页码范围（如 `1-5,8`）、96 / 150 / 300 DPI 或自定义倍率；
  - 支持输入打开密码解锁加密 PDF；背景可选透明 / 白底；
  - 单页直接下载，多页可打包 ZIP 或逐张下载；
  - 基于 `pdfjs-dist` legacy 构建与 `fflate`，内置 cmaps、标准字体与 wasm 解码资源，全部本地加载。

### 变更

- 统一各形态版本号为 1.2.0。
- 更新各端预览图与 uTools 端文案。

## [1.0.0] - 2026-09-02

### 新增

- 首次发布：本地离线可用的开发工具集合，共 **36 个工具**，分为 7 大类：图片工具（8）、转换工具（16）、格式化工具（3）、代码工具（2）、Mock 工具（1）、视频工具（2）、音频工具（4）。
- 同一套工具集提供四种形态：
  - **Web 应用**：Vue 3 + Vite + Element Plus 纯前端实现；
  - **浏览器插件**：Chrome / Edge 扩展（MV3）；
  - **VSCode 插件**：嵌入底部面板 / 主侧边栏 / 辅助侧边栏；
  - **uTools 插件**：搜索框关键词唤起。
- VitePress 文档站，介绍四种形态与全部工具（含运行截图）。
- 所有工具在本地运行，数据不上传；MIT 许可证开源。

[1.4.0]: https://gitee.com/miaoaa66/miaoaa-tools/releases/tag/1.4.0
[1.3.0]: https://gitee.com/miaoaa66/miaoaa-tools/releases/tag/1.3.0
[1.2.0]: https://gitee.com/miaoaa66/miaoaa-tools/releases/tag/1.2.0
[1.0.0]: https://gitee.com/miaoaa66/miaoaa-tools/releases/tag/1.0.0
