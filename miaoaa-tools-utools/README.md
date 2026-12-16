# miaoaa-tools-utools

Miaoaa Tools 的 **uTools 插件形态**：在 uTools 搜索框输入关键词，回车后以独立窗口打开完整的本地离线开发工具集（图片/编码/格式化/代码/音视频等 37 个工具）。

> **重要**：uTools **v5.0.0 起**将安装包格式升级为 **`.upxs`**（加密 + 开发者信息签名），任何普通 zip 工具生成的 `.upx` 在 v5.0.0 及之后版本均不会被识别为插件安装包。`.upxs` 只能由「uTools 开发者工具」图形界面打包生成，官方未提供命令行打包工具。

> 官方参考：[uTools 开发者文档](https://u-tools.online/docs/developer/basic/getting-started.html)。打包、发布与配置规则均以其为准，本文只记本项目对应关系与注意点。

## 目录

```
miaoaa-tools-utools/
├── package.json
├── plugin.json        # uTools 插件清单（开发者工具入口）
├── preload.js         # 预加载脚本（剪贴板兜底 + 扩展点）
├── scripts/
│   └── package.js     # 组装 dist/
└── dist/              # 核心交付物：开发者工具打 .upxs 时会原样打包
    ├── plugin.json
    ├── preload.js
    ├── logo.png
    ├── index.html
    └── assets/
```

## 打包（生成 dist/）

```bash
cd miaoaa-tools-utools
npm install     # 当前 package.json 无第三方依赖，此步仅做幂等校验
npm run package # 构建 miaoaa-tools Web → 组装 dist/（不再产出 .upx）
```

- `--no-build` 跳过 Web 构建（复用 `miaoaa-tools/dist` 现有产物）

## 打包 .upxs

以官方文档《打包为离线安装包》为准：<https://u-tools.online/docs/developer/basic/offline-plugin.html>。

本项目对应操作：打开「uTools 开发者工具」新建项目 → 工程选择 `miaoaa-tools-utools/dist/plugin.json` → 开启运行自测 →「打包」并填写版本号。

## 安装 .upxs

以官方 FAQ《如何离线安装插件应用》为准：<https://www.u-tools.cn/plugins/topic/48>。

简要操作：复制 `.upxs` → 按 `Alt + Space` 呼出搜索框 → 粘贴 →「安装插件应用」。若已开启超级面板，也可在资源管理器中选中 `.upxs` 后按鼠标中键 →「安装插件应用」。安装时会弹安全提示（离线包特性），确认即可。

离线安装示意：

![uTools 离线安装 1](../preview/utools_install2.png)
![uTools 离线安装 2](../preview/utools_install3.png)

## 使用

在 uTools 搜索框输入 `miaoaa` / `toolbox` / `工具` / `工具集`（中文支持拼音及首字母），回车即打开完整工具箱。

![uTools 插件使用](../preview/utools.png)

## 发布到插件市场

以官方文档《发布到应用市场》为准：<https://u-tools.online/docs/developer/basic/publish-plugin.html>（流程：开发者工具 →「发布」→「发布版本」→ 确认版本号与 `dist/` 目录 → 填写资料 → 提交审核，结果在「发布历史」查看）。

本项目注意点：

- **版本号**：`plugin.json` 由仓库根目录 `npm run bump -- <X.Y.Z>` 写入；开发者工具里打包与发布两处的版本号互不关联（也不读 `plugin.json`），需手动填写同一版本；
- **资源清洁**：按官方 FAQ <https://u-tools.online/docs/developer/faq.html> 的要求，静态资源全部打包在 `dist/` 内，不依赖远程加载；
- **回滚**：官方未提供版本回滚能力，出错只能发新版本覆盖，建议保留各版本 `.upxs` 以便本地回退安装；
- **离线包定位**：官方说明离线 `.upxs` 主要用于测试与内部分享，主要分发请走插件市场；
- **上线与下线**：维护义务与主动下线流程见 [uTools 开发者协议](https://u.tools/docs/dev.html)。

插件市场检索并安装：

![uTools 插件市场](../preview/utools_install.png)

## 命名与图标

沿用仓库约定：插件名 `Miaoaa Tools`、logo 取自 `miaoaa-tools/src/assets/imgs/logo.png`。字段含义见官方 [plugin.json 说明](https://u-tools.online/docs/developer/information/plugin-json.html)。如需替换：

- 改 `plugin.json` 的 `pluginName` / `cmds`
- 替换 `logo.png`（建议 256×256 PNG）

## 受限能力

与 Web 版功能一致，仅剪贴板实现方式不同：`preload.js` 不再改写 `navigator.clipboard` 原型，改为暴露 `window.__MIAOAA_HOST__`（`copyText` / `copyImage`），业务层 `src/utils/clipboard.js` 优先用浏览器原生 API，失败再退回宿主桥接。文本转语音使用系统 TTS。`preload.js` 暴露方式遵循官方 [preload 文档](https://u-tools.online/docs/developer/information/preload.html)。

## 许可证

[MIT](../LICENSE)
