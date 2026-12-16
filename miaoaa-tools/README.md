# miaoaa-tools

Miaoaa Tools 的 **Web 应用形态**：本地离线可用的开发工具集合（37 个工具），无需联网，保护隐私，开箱即用。同时是本仓库其他三种形态的**内容来源与版本号基准**。

## 特性

- 完全本地运行，安装后无需网络连接，数据不上传
- 支持图片、文本、音视频、格式化与代码等 37 个工具
- 基于 Vue 3 + Vite，响应快速
- 开源免费，持续更新

## 功能列表

- **图片工具**：裁剪、压缩、九宫格切图、加圆角、加背景、加水印、旋转、水平/垂直翻转
- **图片互转**：图片 ↔ Base64、图片 ↔ SVG、图片转 ICO、GIF 拆分 PNG、多 PNG 合成 GIF、AVIF/WebP → PNG
- **转换工具**：URL 编码/解码、变量格式转换、字母大小写互转、金额大小写互转、时间戳转换、JSON → Excel、PDF 转图片、图片转 PDF
- **二维码 / 条形码**：生成与解码
- **格式化工具**：JSON 格式化、SQL 格式化、文字竖排
- **代码工具**：代码对比、正则表达式测试、Mock 数据生成器
- **视频工具**：视频时长裁剪、视频&GIF互转
- **音频工具**：音频时长裁剪、文本转语音

## 技术栈

- **前端框架**：Vue 3.5
- **构建工具**：Vite 8
- **状态管理**：Pinia
- **UI 组件**：Element Plus
- **路由**：Vue Router（hash 模式，便于在 `file://`、`moz-extension://` 与 Webview 中加载）

## 快速开始

环境要求：Node.js `^22.18.0 || >=24.12.0`（见 `package.json` 的 `engines`）。

```bash
npm install       # 安装依赖
npm run dev       # 启动开发服务器
npm run build     # 构建生产版本
npm run preview   # 预览生产版本
npm run lint      # 代码检查并自动修复
```

## 发布（静态部署）

`npm run build` 产出的 `dist/` 为纯静态文件，可部署到任意静态托管（Nginx、对象存储、GitHub/Gitee Pages 等），无需服务端。仓库中其他形态的打包脚本会直接复用本目录的 `dist/`。

## 项目结构

```
src/
├── components/       # 公共组件
├── views/            # 页面视图
│   ├── convert/      # 转换工具（编码 / 二维码 / 条形码等）
│   ├── image/        # 图片处理工具
│   ├── format/       # 格式化工具
│   ├── code/         # 代码工具
│   ├── mock/         # Mock 数据生成器
│   ├── video/        # 视频工具
│   └── audio/        # 音频工具
├── router/           # 路由配置
├── stores/           # 状态管理
├── vscode/           # VSCode Webview 适配层（能力桥接）
└── assets/           # 静态资源
```

## 与其他形态的关系

- 浏览器插件：[../miaoaa-tools-browser/README.md](../miaoaa-tools-browser/README.md)
- VSCode 插件：[../miaoaa-tools-vscode/README.md](../miaoaa-tools-vscode/README.md)
- uTools 插件：[../miaoaa-tools-utools/README.md](../miaoaa-tools-utools/README.md)
- 文档站点：[../miaoaa-tools-doc/README.md](../miaoaa-tools-doc/README.md)

本目录 `package.json` 的 `version` 是各形态版本号的基准，发版时先升这里。

## 许可证

[MIT](../LICENSE)
