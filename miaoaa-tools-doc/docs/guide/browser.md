# 浏览器插件

`miaoaa-tools-browser/` 是 Miaoaa Tools 的**浏览器插件形态**：点击工具栏图标，在新标签页打开完整离线工具集。**Chrome / Edge / Firefox** 均可用。

## 打包

```bash
cd miaoaa-tools-browser
npm install
npm run package           # 同时产出 Chromium 与 Firefox 两份
npm run package:chrome    # 只出 Chromium
npm run package:firefox   # 只出 Firefox
```

产物：

- `dist/` —— Chromium 可加载目录（供「加载已解压的扩展程序」使用）
- `miaoaa-tools-browser-<version>.zip` —— Chromium 分发用压缩包
- `dist-firefox/` —— Firefox 可加载目录（供「临时载入附加组件」使用）
- `miaoaa-tools-browser-<version>.xpi` —— Firefox 分发用压缩包

两份产物的 Web 内容完全一致，差异只在 `manifest.json`：Chromium 用 `background.service_worker`，Firefox 用事件页 `background.scripts`；Firefox 还需要 `browser_specific_settings.gecko`（附加组件 ID、最低版本、数据收集声明）。版本号统一取自 `miaoaa-tools/package.json`，打包时写入。

## 安装 —— Chrome / Edge

1. 地址栏打开 `chrome://extensions`（Edge 为 `edge://extensions`）。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择 `dist/` 目录。
4. 点击浏览器工具栏的 Miaoaa Tools 图标，即可在新标签页打开工具集。

> 提示：zip 分发包需先解压，再按第 3 步加载解压后的目录。

官方说明：[Chrome 加载已解压的扩展](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Edge 旁加载扩展](https://learn.microsoft.com/microsoft-edge/extensions/getting-started/extension-sideloading)。

## 安装 —— Firefox

Firefox 正式版**强制附加组件签名**，没有「加载已解压的扩展程序」入口，分两种情况。官方说明：[临时安装扩展](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) · [签名与分发](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)。

**临时使用（无需签名，重启失效）**

1. 地址栏打开 `about:debugging#/runtime/this-firefox`。
2. 点「临时载入附加组件…」。
3. 选择 `dist-firefox/manifest.json`（选的是 manifest 文件，不是目录）。
4. 点击工具栏的 Miaoaa Tools 图标即可打开工具集；Firefox 重启后需重新载入。

**长期使用（需签名）**

打包产出的 `.xpi` 是**未签名**的，双击安装会提示「此附加组件无法安装，因为它未通过验证」。Firefox 正式版不提供关闭签名校验的开关（该 pref 只对 Developer Edition / Nightly 生效），必须先签名：

*方式一：网页上传（不需要 API key）*

1. 打开 <https://addons.mozilla.org/developers/addon/submit/distribution>。
2. 选「On your own」（自分发 / unlisted），上传 `miaoaa-tools-browser-<version>.xpi`。
3. 审核通过后下载签名版 xpi，即可安装。

*方式二：命令行签名*

在 <https://addons.mozilla.org/developers/addon/api/key/> 生成密钥后设置环境变量，再执行：

```bash
# bash
export WEB_EXT_API_KEY="user:xxxxx:xxx"
export WEB_EXT_API_SECRET="xxxxxxxx"
# PowerShell
$env:WEB_EXT_API_KEY="user:xxxxx:xxx"
$env:WEB_EXT_API_SECRET="xxxxxxxx"

npm run sign:firefox         # unlisted：只签名，自行分发
npm run sign:firefox:listed  # listed：提交 AMO 商店审核
```

签名后的 xpi 输出到 `web-ext-artifacts/`。

> 产物是压缩过的 bundle，AMO 审核通常会要求补交可读源码（[官方源码提交说明](https://extensionworkshop.com/documentation/publish/source-code-submission/)），附上仓库源码 zip 并注明构建命令 `npm run build`。仅本地调试不必签名，用 `about:debugging` 临时载入即可（[官方临时安装说明](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/)）。

## 本地校验

```bash
npx web-ext lint --source-dir dist-firefox   # AMO 同款静态校验
npx web-ext run  --source-dir dist-firefox   # 起临时 Firefox 配置调试
```

参数见官方 [web-ext 命令参考](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/)。

## 兼容性

- 扩展页 CSP 为 `script-src 'self' 'wasm-unsafe-eval'`，两个浏览器都接受（pdf.js 的 wasm 依赖它）。
- 路由用 hash 模式、构建产物用相对路径，Firefox 的 `moz-extension://<随机 UUID>/` 源下同样可加载。
- 音视频工具依赖 WebCodecs（Firefox 130+ 提供）。
- `strict_min_version` 定为 140（ESR）：`data_collection_permissions` 数据收集声明自 Firefox 140 起才被识别（[官方说明](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent)），比 WebCodecs 的 130 更高，取两者较大值。

## 发布到商店

账号资质、审核时效与回滚操作以官方文档为准：Chrome [注册](https://developer.chrome.com/docs/webstore/register) / [发布](https://developer.chrome.com/docs/webstore/publish) / [回滚](https://developer.chrome.com/docs/webstore/rollback)；Edge [注册](https://learn.microsoft.com/microsoft-edge/extensions/publish/create-dev-account) / [发布](https://learn.microsoft.com/microsoft-edge/extensions/publish/publish-extension) / [更新与下架](https://learn.microsoft.com/microsoft-edge/extensions/update/update-extension)；AMO [提交附加组件](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) / [源码提交](https://extensionworkshop.com/documentation/publish/source-code-submission/) / [版本回滚](https://extensionworkshop.com/documentation/publish/version-rollback/)。

本项目注意点：三个渠道都要求版本号严格递增；Chrome / Edge 共用 Chromium zip；Firefox 上架 AMO 用 `npm run sign:firefox:listed`，自行分发用 `npm run sign:firefox`；Chrome 与 AMO 支持版本回滚，Edge 无回滚只能升版本号重提；AMO 审核可能要求补交源码 zip。详见仓库 [miaoaa-tools-browser/README.md](https://gitee.com/miaoaa66/miaoaa-tools/blob/master/miaoaa-tools-browser/README.md)。

## 技术栈

- WebExtensions MV3：Chromium 用 service worker（`manifest.json`），Firefox 用事件页（`manifest.firefox.json`）
