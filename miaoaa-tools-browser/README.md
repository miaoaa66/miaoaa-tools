# miaoaa-tools-browser

Miaoaa Tools 的浏览器插件形态：点击工具栏图标，在新标签页打开完整离线工具集（图片 / 编码 / 格式化 / 代码 / 音视频等 37 个工具）。**Chrome / Edge / Firefox** 可用。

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

两份产物的 Web 内容完全相同，差别只在 `manifest.json`：Chromium 用 `background.service_worker`，Firefox 用事件页 `background.scripts`，且 Firefox 需要 `browser_specific_settings.gecko`。版本号取自 `../miaoaa-tools/package.json`，打包时自动写入 manifest。

## 安装 —— Chrome / Edge

1. 地址栏打开 `chrome://extensions`（Edge 为 `edge://extensions`）。
2. 打开右上角「开发者模式」。
3. 点「加载已解压的扩展程序」，选择 `dist/` 目录。
4. 点击浏览器工具栏的 Miaoaa Tools 图标，即可在新标签页打开工具集。

> 提示：zip 分发包需先解压，再按第 3 步加载解压后的目录。

## 安装 —— Firefox

Firefox 正式版**强制附加组件签名**，没有 Chrome 那种「加载已解压的扩展程序」，因此分两种情况：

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

先在 <https://addons.mozilla.org/developers/addon/api/key/> 生成 API key / secret，然后设置环境变量（只需设一次）：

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

签名后的 xpi 落在 `web-ext-artifacts/`，那个文件才能装进正式版 Firefox。

> 本项目产物是压缩过的 bundle，AMO 审核时大概率会要求补交可读源码（`--upload-source-code` 或网页端上传源码 zip），把仓库打包附上并写明构建命令 `npm run build` 即可。临时调试不走签名，直接用上面的 `about:debugging` 方式。

## 本地校验 Firefox 版

```bash
npx web-ext lint --source-dir dist-firefox          # AMO 同款静态校验
npx web-ext run  --source-dir dist-firefox          # 起一个临时 Firefox 配置调试
```

## 兼容性说明

- 扩展页 CSP 为 `script-src 'self' 'wasm-unsafe-eval'`，两端都合法（pdf.js 的 wasm 依赖它）。
- 路由为 hash 模式且构建用相对路径，`moz-extension://<随机 UUID>/` 下可正常加载。
- 语音转文字依赖 `webkitSpeechRecognition`，Firefox 不支持，页面内已有降级提示；音视频工具依赖 WebCodecs（Firefox 130+ 提供）。
- `strict_min_version` 定为 140（ESR）：WebCodecs 130 就够用，但 `data_collection_permissions` 这条数据收集声明自 Firefox 140 起才被识别，取两者较高值。
