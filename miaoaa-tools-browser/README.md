# miaoaa-tools-browser

Miaoaa Tools 的**浏览器插件形态**：点击工具栏图标，在新标签页打开完整离线工具集（图片 / 编码 / 格式化 / 代码 / 音视频等 37 个工具）。**Chrome / Edge / Firefox** 可用。

## 打包

```bash
cd miaoaa-tools-browser
npm install
npm run package           # 同时出 Chromium 与 Firefox 两份产物
npm run package:chrome    # 只出 Chromium
npm run package:firefox   # 只出 Firefox
```

产物：

- `dist/` + `miaoaa-tools-browser-<version>.zip` —— Chromium 版（Chrome / Edge）
- `dist-firefox/` + `miaoaa-tools-browser-<version>.xpi` —— Firefox 版

两份产物的 Web 内容完全相同，差别只在 `manifest.json`：Chromium 用 `background.service_worker`，Firefox 用事件页 `background.scripts`，且 Firefox 需要 `browser_specific_settings.gecko`。版本号取自 `../miaoaa-tools/package.json`，打包时自动写入两份 manifest。

## 安装 —— Chrome / Edge

1. 地址栏打开 `chrome://extensions`（Edge 为 `edge://extensions`）。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择 `dist/` 目录。
4. 点击浏览器工具栏的 Miaoaa Tools 图标，即可在新标签页打开工具集。

> 提示：zip 分发包需先解压，再按第 3 步加载解压后的目录。

官方说明：[Chrome 加载已解压的扩展](https://developer.chrome.com/docs/extensions/get-started/tutorial/hello-world#load-unpacked) · [Edge 旁加载扩展](https://learn.microsoft.com/microsoft-edge/extensions/getting-started/extension-sideloading)

离线安装示意（Chrome）：

![Chrome 离线安装](../preview/chrome_install.png)

离线安装示意（Edge）：

![Edge 离线安装 1](../preview/chrome_install2.png)
![Edge 离线安装 2](../preview/chrome_install3.png)

使用效果：

![浏览器插件使用](../preview/chrome.png)

## 安装 —— Firefox

Firefox 正式版**强制附加组件签名**，没有 Chrome 那种「加载已解压的扩展程序」，因此分两种情况。官方说明：[临时安装扩展](https://extensionworkshop.com/documentation/develop/temporary-installation-in-firefox/) · [签名与分发](https://extensionworkshop.com/documentation/publish/signing-and-distribution-overview/)。

**临时使用（无需签名，重启失效）**

1. 地址栏打开 `about:debugging#/runtime/this-firefox`。
2. 点「临时载入附加组件…」。
3. 选择 `dist-firefox/manifest.json`（注意是选 manifest 文件，不是选目录）。
4. 点击工具栏的 Miaoaa Tools 图标即可打开工具集。Firefox 重启后需重新载入。

**长期使用（需签名）**

打包产出的 `.xpi` 是**未签名**的，双击安装只会弹「此附加组件无法安装，因为它未通过验证」—— 而 Firefox 正式版不提供关闭签名校验的开关（该 pref 只在 Developer Edition / Nightly 生效）。所以需要先签名，二选一：

*方式一：网页上传（不需要 API key，一次性操作最省事）*

1. 打开 <https://addons.mozilla.org/developers/addon/submit/distribution>。
2. 选「On your own」（自分发 / unlisted），上传 `miaoaa-tools-browser-<version>.xpi`。
3. 审核通过后在开发者面板下载签名版 xpi，即可正常安装。

*方式二：命令行签名*

先在 <https://addons.mozilla.org/developers/addon/api/key/> 生成 API key / secret（AMO 账号**必须已开启两步验证**），然后设置环境变量（只需设一次）：

```bash
# bash / Git Bash
export WEB_EXT_API_KEY="user:xxxxx:xxx"
export WEB_EXT_API_SECRET="xxxxxxxx"
# PowerShell
$env:WEB_EXT_API_KEY="user:xxxxx:xxx"
$env:WEB_EXT_API_SECRET="xxxxxxxx"
```

再执行：

```bash
npm run sign:firefox
```

签名后的 xpi 落在 `web-ext-artifacts/`，那个文件才能装进正式版 Firefox。`sign:firefox` 走 `--channel=unlisted`（只签名、不上架 AMO 商店）；要直接提交上架 AMO 商店用 `npm run sign:firefox:listed`（`--channel=listed`，需填写商店资料并等待审核）。

## 本地校验 Firefox 版

```bash
npx web-ext lint --source-dir dist-firefox          # AMO 同款静态校验
npx web-ext run  --source-dir dist-firefox          # 起一个临时 Firefox 配置调试
```

命令参数见官方 [web-ext 命令参考](https://extensionworkshop.com/documentation/develop/web-ext-command-reference/)。

## 发布到商店

三个渠道的账号资质、审核时效与表单字段随时可能调整，**以官方文档为准**，这里只记本项目注意点。

| 渠道 | 入口与官方文档 |
| --- | --- |
| Chrome Web Store | [开发者控制台](https://chrome.google.com/webstore/devconsole) · [注册](https://developer.chrome.com/docs/webstore/register) · [发布](https://developer.chrome.com/docs/webstore/publish) · [更新](https://developer.chrome.com/docs/webstore/update) · [回滚](https://developer.chrome.com/docs/webstore/rollback) · [商店政策](https://developer.chrome.com/docs/webstore/program-policies) |
| Microsoft Edge 加载项 | [Partner Center](https://partner.microsoft.com/dashboard/microsoftedge/public/login) · [注册](https://learn.microsoft.com/microsoft-edge/extensions/publish/create-dev-account) · [从 Chrome 移植](https://learn.microsoft.com/microsoft-edge/extensions/developer-guide/port-chrome-extension) · [发布](https://learn.microsoft.com/microsoft-edge/extensions/publish/publish-extension) · [更新与下架](https://learn.microsoft.com/microsoft-edge/extensions/update/update-extension) · [开发者政策](https://learn.microsoft.com/legal/microsoft-edge/extensions/developer-policies) |
| Firefox Add-ons（AMO） | [开发者面板](https://addons.mozilla.org/developers/) · [发布文档](https://extensionworkshop.com/documentation/publish/) · [提交附加组件](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/) · [源码提交](https://extensionworkshop.com/documentation/publish/source-code-submission/) · [版本回滚](https://extensionworkshop.com/documentation/publish/version-rollback/) |

- **上传包**：Chrome / Edge 传 `miaoaa-tools-browser-<version>.zip`；Firefox 上架 AMO（listed）用 Developer Hub 提交或 `npm run sign:firefox:listed`，自行分发（unlisted）用 `npm run sign:firefox`。
- **版本号**：三家都要求新版本号严格大于上一版；在仓库根目录先 `npm run bump -- <X.Y.Z>` 统一升版，再 `npm run package`（或直接根目录 `npm run release` 一次打全）。
- **账号门槛速记**：Chrome 需开启两步验证且有一次性注册费；Edge 用 Microsoft 账号注册 Partner Center（免费）；AMO 需两步验证 + API Key，且审核可能要求补交源码 zip 与构建命令说明。
- **权限披露**：Chromium 版 manifest 未声明任何 `permissions` / `host_permissions`，按“不收集用户数据”如实披露即可。
- **回滚与下架**：Chrome 与 AMO 后台支持回滚到上一版本（AMO 需已有 ≥2 个已批准版本），Edge 无版本回滚、只能升版本号重提；具体操作见上表官方文档。
- **不可随意改动项**：`gecko.id`、`data_collection_permissions` 与 `strict_min_version: 140.0`，原因见下方兼容性说明。

## 兼容性说明

- 扩展页 CSP 为 `script-src 'self' 'wasm-unsafe-eval'`，两端都合法（pdf.js 的 wasm 依赖它）。
- 路由为 hash 模式且构建用相对路径，`moz-extension://<随机 UUID>/` 下可正常加载。
- 音视频工具依赖 WebCodecs（Firefox 130+ 提供）。
- `strict_min_version` 定为 140（ESR）：WebCodecs 130 就够用，但 `data_collection_permissions` 这条数据收集声明自 Firefox 140 起才被识别，取两者较高值；官方说明见 [Firefox built-in consent](https://extensionworkshop.com/documentation/develop/firefox-builtin-data-consent)。
- Chrome / Edge 版无任何权限声明，manifest 的 `description` 需控制在 [Chrome 限制的 132 字符内](https://developer.chrome.com/docs/extensions/reference/manifest/description)。

## 许可证

[MIT](../LICENSE)
