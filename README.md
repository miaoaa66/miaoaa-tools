# miaoaa-tools

[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)
[![Version](https://img.shields.io/badge/version-1.4.0-green.svg)](https://gitee.com/miaoaa66/miaoaa-tools/releases)
[![Tools](https://img.shields.io/badge/tools-37-orange.svg)](./miaoaa-tools-doc/docs/tools/index.md)

本地离线开发工具集合（**37 个工具**），所有工具均在本地运行，数据不上传，保护隐私。同一套工具集提供四种形态，按使用习惯任选：

| 形态 | 说明 | 目录 | 详细文档 |
| --- | --- | --- | --- |
| **Web 应用** | Vue 3 + Vite + Element Plus 纯前端工具集，浏览器直接使用 · [在线体验](https://miaoaa-tools.2397163786.workers.dev/#/) | `miaoaa-tools/` | [Web 应用说明](./miaoaa-tools/README.md) |
| **浏览器插件** | Chrome / Edge / Firefox 扩展（MV3），点击工具栏图标在新标签页打开工具集 | `miaoaa-tools-browser/` | [浏览器插件说明](./miaoaa-tools-browser/README.md) |
| **VSCode 插件** | 嵌入底部面板 / 主侧边栏 / 辅助侧边栏（VSCode ≥ 1.85） | `miaoaa-tools-vscode/` | [使用说明](./miaoaa-tools-vscode/README.md) · [发布说明](./miaoaa-tools-vscode/README.md#发布到-marketplace) |
| **uTools 插件** | 搜索框输入 `miaoaa` / `toolbox` / `工具` / `工具集` 唤起（uTools ≥ 5.0） | `miaoaa-tools-utools/` | [uTools 插件说明](./miaoaa-tools-utools/README.md) |

![Miaoaa Tools 界面](./preview/chrome.png)

> 其余形态的使用截图、各端安装图示与商店上架流程，见对应子目录 README。

## 线上商店

三种插件形态均已发布到线上商店，可直接搜索安装（所有工具仍在本地离线运行，数据不上传）：

| 形态 | 线上商店地址 |
| --- | --- |
| **浏览器插件** · Edge | [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/miaoaa-tools/pdccmpobgeojpfnjanpjgghekpkajeip) |
| **浏览器插件** · Firefox | [Firefox Add-ons（AMO）](https://addons.mozilla.org/zh-CN/firefox/addon/miaoaa-tools/) |
| **VSCode 插件** | [Visual Studio Marketplace](https://marketplace.visualstudio.com/items?itemName=miaoaa.miaoaa-tools-vscode) |
| **uTools 插件** | [uTools 插件市场](https://www.u-tools.cn/plugins/detail/miaoaa-tools-utools/) |

> 需要离线安装包或从源码构建，见下方[下载与安装](#下载与安装)。

## 下载与安装

最新版安装包见 [Gitee Releases](https://gitee.com/miaoaa66/miaoaa-tools/releases)（主仓库）或 [GitHub Releases](https://github.com/miaoaa66/miaoaa-tools/releases)（镜像）。每个版本附带以下文件，文件名中的 `<version>` 即版本号（当前为 `1.4.0`）：

| 安装包 | 对应形态 / 环境 | 怎么用 | 详解 |
| --- | --- | --- | --- |
| `miaoaa-tools-vscode-<version>.vsix` | VSCode 插件（VSCode ≥ 1.85） | 扩展面板右上角 `…` →「从 VSIX 安装…」选择该文件；或命令行 `code --install-extension miaoaa-tools-vscode-<version>.vsix` | [VSCode 插件说明](./miaoaa-tools-vscode/README.md) |
| `miaoaa-tools-browser-<version>.zip` | 浏览器插件 · Chrome / Edge | 解压后打开 `chrome://extensions`（Edge 为 `edge://extensions`）→ 开启「开发者模式」→「加载已解压的扩展程序」→ 选择解压出的目录（根目录含 `manifest.json`） | [浏览器插件说明](./miaoaa-tools-browser/README.md) |
| `miaoaa-tools-browser-<version>.xpi` | 浏览器插件 · Firefox | 与 zip 同源、**未签名**，Firefox 正式版不能直接安装：临时调试用 `about:debugging#/runtime/this-firefox` 载入 `dist-firefox/manifest.json`；长期使用需提交 AMO 签名或 `npm run sign:firefox` 签名后安装 | [Firefox 安装说明](./miaoaa-tools-browser/README.md) |
| `miaoaa-tools-utools-<version>.upxs` | uTools 插件（uTools ≥ 5.0） | ① 资源管理器选中 `.upxs`，按鼠标中键呼出超级面板 →「安装插件应用」；② 或复制 `.upxs`，按 `Alt + Space` 呼出搜索框 → 粘贴 →「安装插件应用」。安装时会弹安全提示，确认即可 | [uTools 插件说明](./miaoaa-tools-utools/README.md#安装-upxs) |
| 源码包（`Source code` / `1.4.0.zip` 等） | 源码，含 Web 应用 | Web 版无独立安装包：解压后 `cd miaoaa-tools && npm install && npm run build`，把 `dist/` 部署到任意静态托管，或 `npm run dev` 本地使用 | [Web 应用说明](./miaoaa-tools/README.md) |

> 升级时下载同名的新版本包覆盖安装即可；发布前自测、商店上架与版本回滚见各子目录 README。

## 工具一览

37 个工具分为 7 类，完整清单与逐工具说明见 [工具索引](./miaoaa-tools-doc/docs/tools/index.md) 与文档站：

| 分类 | 数量 | 代表工具 |
| --- | --- | --- |
| 转换工具 | 18 | 格式互转、URL / Base64、时间戳、二维码 / 条形码、JSON → Excel、AVIF / WebP → PNG、PDF 转图片、图片转 PDF |
| 图片工具 | 8 | 裁剪、压缩、九宫格切图、加圆角、加背景、加水印、旋转、翻转 |
| 格式化工具 | 3 | JSON、SQL、文字竖排 |
| 代码工具 | 2 | 代码对比、正则测试 |
| 视频工具 | 2 | 视频时长裁剪、视频 & GIF 互转 |
| 音频工具 | 3 | 音频时长裁剪、文本转语音 |
| Mock 工具 | 1 | Mock 数据生成器 |

## 快速开始

环境要求：Node.js `^22.18.0 || >=24.12.0`（与各包 `engines` 一致）。

```bash
cd miaoaa-tools
npm install
npm run dev      # 开发
npm run build    # 构建生产版本（dist/）
```

各形态的打包产物、本地安装与商店上架流程见对应子目录文档：

- 浏览器插件：[打包与本地安装](./miaoaa-tools-browser/README.md#打包) · [发布到商店（Chrome / Edge / Firefox）](./miaoaa-tools-browser/README.md#发布到商店)
- VSCode 插件：[使用与打包](./miaoaa-tools-vscode/README.md) · [发布到 Marketplace](./miaoaa-tools-vscode/README.md#发布到-marketplace)
- uTools 插件：[打包 `.upxs` 与发布到插件市场](./miaoaa-tools-utools/README.md#发布到插件市场)

## 版本号约定

以 `miaoaa-tools/package.json` 的 `version` 为唯一基准，其余位置的版本号由仓库根目录脚本统一写入，不再手改（覆盖各子包 `package.json` / `package-lock.json`、两份浏览器 manifest、uTools `plugin.json`、文档站 `package.json` 与 README 版本引用，清单见 `scripts/lib/version-targets.mjs`）。在仓库根目录执行（只依赖 Node，无需先 `npm install`）：

```bash
npm run bump -- 1.4.0   # 升版：基准与全仓版本号统一改为 1.4.0（只允许递增）
npm run bump            # 同步：以基准为准修复漂移（如某个子包漏改）
npm run bump:check      # 校验：只检查是否漂移，有漂移时退出码为 1

npm run release         # 一键打包：浏览器插件 zip + xpi、VSCode 插件 vsix，并组装 uTools dist/
```

`npm run release` 先校验全仓版本号一致与各包依赖，再依次调用各形态既有打包脚本（Web 应用只构建一次），最后把安装包收集到 `release/v<版本>/` 并生成 `MANUAL_STEPS.md` 人工收尾清单。可加 `--only=browser|utools|vscode` 只打部分形态，`--with-docs` 顺带构建文档站。

各商店均要求新版本号严格大于上一版，漏改会被拒。仍无法自动化的只有：uTools 开发者工具里「打包」与「发布版本」两处版本号需手动填写新版本（两处互不关联，也不读 `plugin.json`），以及各商店的网页上传。各版本变更记录见 [CHANGELOG.md](./CHANGELOG.md)。

## 文档站

`miaoaa-tools-doc/` 是基于 VitePress 的完整使用文档，详细介绍四种形态、全部工具（含运行截图）以及作者的其他开源项目：

```bash
cd miaoaa-tools-doc
npm install
npm run docs:dev      # 本地预览
npm run docs:build    # 构建静态站点（docs/.vitepress/dist/）
```

## 目录结构

```
miaoaa-tools/
├── miaoaa-tools/          # Web 应用（Vue 3 + Vite + Element Plus）
├── miaoaa-tools-browser/  # 浏览器插件（Chrome / Edge / Firefox，MV3）
├── miaoaa-tools-vscode/   # VSCode 插件（README 含 Marketplace 发布说明）
├── miaoaa-tools-utools/   # uTools 插件（plugin.json + Web 嵌入）
├── miaoaa-tools-doc/      # 文档站点（VitePress）
├── docs/design/           # 功能设计文档归档（PDF 转图片、图片转 PDF 等）
├── preview/               # README 与各端文档引用的截图
├── scripts/               # 仓库级脚本：版本号同步（bump-version.mjs）、一键打包（release.mjs）
├── package.json           # 仓库级命令入口：bump / bump:check / release
├── release/               # 打包产物副本（npm run release 生成，git 忽略）
├── CHANGELOG.md           # 版本变更记录
├── LICENSE
└── README.md
```

## 仓库说明

本项目**主仓库位于 Gitee**，GitHub 为自动单向同步的只读镜像。

1. 你可以自由 Fork GitHub 上的代码副本，但所有代码提交、Bug 反馈、功能建议、Pull Request，请前往 Gitee 主仓库。
2. GitHub 仓库所有文件由 Gitee 自动同步覆盖，任何在此处的手动修改都会丢失。

- 主仓库地址：<https://gitee.com/miaoaa66/miaoaa-tools>
- 问题反馈：<https://gitee.com/miaoaa66/miaoaa-tools/issues>（Bug 反馈与功能建议统一在此处理）

## 相关项目

开发模板：[plugin-forge](https://github.com/miaoaa66/plugin-forge)（[Gitee 镜像](https://gitee.com/miaoaa66/plugin-forge)）

## 许可证

[MIT](./LICENSE)
