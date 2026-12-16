# Miaoaa Tools

把 `miaoaa-tools` 离线工具集合（Vue 3 + Vite + Element Plus）嵌入到 VSCode 中，约 **37 个**本地工具，**所有处理在本地完成，数据不上传**。

## 功能

按类别分组（侧边栏菜单顺序）：

- **图片工具**：裁剪、压缩、九宫格切图、加圆角、加背景、加水印、旋转、翻转；图片 ↔ Base64、图片 ↔ SVG、图片转 ICO、GIF 拆分/合并、AVIF/WebP → PNG
- **转换工具**：二维码生成与解码、条形码生成与解码、URL 编码/解码、变量格式转换、大小写互转、金额大小写、时间戳、JSON → Excel、PDF 转图片、图片转 PDF
- **格式化工具**：JSON 格式化、SQL 格式化、文字竖排
- **代码工具**：代码对比、正则测试、Mock 数据生成器
- **视频工具**：视频时长裁剪、视频&GIF互转
- **音频工具**：音频时长裁剪、文本转语音、文本转语音（跟读变色）

## 使用方式

安装后默认显示在 **底部面板**（与「输出/终端/问题」同一栏，多出一个「Miaoaa Tools」标签），点击即可打开。

也可以把视图**拖到主侧边栏**或**辅助侧边栏**（VSCode 1.85+）使用：

- 在面板 tab 上右键 → **Move to** → Primary Side Bar / Secondary Side Bar
- 或直接拖动 tab

命令面板：`Miaoaa Tools: 打开`

## 开发与打包

```bash
npm install        # 安装依赖
npm run package    # 构建 miaoaa-tools 并打包成 .vsix
npm run sync       # 仅重新构建 / 拷贝 webview 产物（不打包）
npm run build      # 仅重新打包扩展端 TS
```

打包产物为 `miaoaa-tools-vscode-<version>.vsix`，在 VSCode 扩展面板「从 VSIX 安装」即可（[官方说明](https://code.visualstudio.com/docs/configure/extensions/extension-marketplace#_install-from-a-vsix)）。

发布到 VS Code Marketplace 的流程见文末「发布到 Marketplace」一节。

开发调试：用 VSCode 打开本目录，按 **F5** 启动 Extension Development Host（已配好 `.vscode/launch.json`；官方教程：[Your First Extension](https://code.visualstudio.com/api/get-started/your-first-extension)）。

## 系统要求

- VSCode **1.85** 及以上（辅助侧边栏从该版本开始支持）
- 无运行时依赖，所有资源打包在扩展内

## 已知限制

由于 VSCode Webview 的沙箱限制（官方 [Webview 指南](https://code.visualstudio.com/api/extension-guides/webview)），部分浏览器能力不可用，扩展做了如下适配：

| 功能 | 状态 | 说明 |
|---|---|---|
| 文件下载（导出图片/JSON/二维码等） | ✅ 桥接 | 通过系统保存对话框，扩展端写入文件 |
| 文件上传 / 拖拽 | ✅ 桥接 | 通过系统打开对话框，扩展端读取后回传 |
| 剪贴板 | ✅ 桥接 | 走扩展端 `env.clipboard` |
| Canvas 图像处理、格式化、代码、路由、主题 | ✅ 完全可用 | 无需改动 |
| 文本转语音 / 音频裁剪 | ⚠️ 待实测 | Webview 内可能可用，建议实测 |

## 与原版差异

本扩展版相对原项目 `miaoaa-tools` 移除了以下功能（因 VSCode Webview 沙箱限制，不可用）：

- **全屏按钮**：各视图右上角的全屏按钮

保留但建议实测（仅标 ⚠️ 待实测，未移除）：

- 音频时长裁剪、文本转语音（含跟读变色）

## 相关项目

- 原项目（纯前端工具集，Webview 内容来源）：`../miaoaa-tools`
- 本扩展工程：`miaoaa-tools-vscode/`

## 许可证

MIT

## 反馈

遇到问题或有建议，欢迎在项目仓库提交 Issue。

## 发布到 Marketplace

> 面向维护者，普通使用者可跳过。官方文档：[Publishing extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)，账号资质、字段校验、下架与删除规则均以官方为准。

### 项目信息

- `publisher` 为 `miaoaa`，需与 [发布者管理页](https://marketplace.visualstudio.com/manage) 的 Publisher ID 一致；ID 创建后不可改，`displayName` 全市场唯一。
- `package.json` 已声明 `repository`（Gitee 主仓库地址）、`license`、`icon`（`media/logo.png`，PNG ≥128×128）。
- 版本号由仓库根目录 `npm run bump -- <X.Y.Z>` 统一写入（基准为 `miaoaa-tools/package.json`），不要手改本目录 `package.json`。

### 发布方式

2026-12-01 起 Azure DevOps 全局 PAT 已停用，`vsce login` + PAT 不能再用于发布。三种可用方式：

1. **网页上传**（最省事）：`npm run package` 生成 `miaoaa-tools-vscode-<version>.vsix`，在发布者管理页上传，通常数分钟生效。
2. **GitHub Actions Trusted Publishing**：发布者页 → Trusted Publishing 新建策略（仓库 owner / 仓库名 / workflow 文件名 / 可选 environment）；工作流授予 `id-token: write` 后执行 `npx @vscode/vsce publish --oidc`。`vsce publish` 会自动跑 `vscode:prepublish`（同步 webview + 构建扩展端），无需手动打包。官方介绍：[Trusted Publishing for Visual Studio Marketplace](https://developer.microsoft.com/blog/trusted-publishing-visual-studio-marketplace/)。
3. **Azure Pipelines + Entra ID 托管身份**：配置 WIF 服务连接后执行 `vsce publish --azure-credential`，步骤见官方文档。

本地 `.vsix` 安装验证示意（扩展面板 → 右上角 `…` → 从 VSIX 安装）：

![VSCode 从 VSIX 安装 1](https://gitee.com/miaoaa66/miaoaa-tools/raw/master/preview/vscode_install.png)
![VSCode 从 VSIX 安装 2](https://gitee.com/miaoaa66/miaoaa-tools/raw/master/preview/vscode_install2.png)

安装后效果（默认位于底部面板）：

![VSCode 插件使用](https://gitee.com/miaoaa66/miaoaa-tools/raw/master/preview/vscode.png)

### 本项目踩坑

- vsce 只自动识别 GitHub / GitLab 主机。`repository` 指向 Gitee 时，README 中的相对路径链接或图片会报 `Couldn't detect the repository`，须写成绝对 https 地址（或打包时显式传 `--baseContentUrl` / `--baseImagesUrl`）。
- README / CHANGELOG 的图片必须是 https 外链且不能是 SVG（受信徽章服务除外）；图标不能是 SVG。
- 删除指定版本不可逆、版本号永久失效，且不能删除最新版本；只想停用请用 Unpublish 或 Deprecate，Remove 会永久占用扩展名。

### 发布前检查清单

- [ ] 仓库根目录 `npm run bump:check` 通过（全仓版本号与基准一致）
- [ ] `npm run package`（或根目录 `npm run release`）通过，`.vsix` 本地安装验证正常
- [ ] README 中链接与图片均为绝对 https 地址
- [ ] 使用自动化发布时，Trusted Publishing 策略处于激活状态
