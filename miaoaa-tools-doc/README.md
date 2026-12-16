# miaoaa-tools-doc

Miaoaa Tools 的官方文档站点，基于 [VitePress](https://vitepress.dev) 构建，介绍四种形态、全部 37 个工具（含运行截图）以及作者的其他开源项目。

## 本地开发

```bash
cd miaoaa-tools-doc
npm install
npm run docs:dev       # 本地预览（热更新）
npm run docs:build     # 构建静态站点，产物在 docs/.vitepress/dist/
npm run docs:preview   # 预览构建产物
```

## 内容结构

```
docs/
├── index.md            # 首页
├── guide/              # 四种形态说明
│   ├── overview.md     # 项目总览与形态对比
│   ├── web.md          # Web 应用
│   ├── browser.md      # 浏览器插件
│   ├── vscode.md       # VSCode 插件
│   └── utools.md       # uTools 插件
├── tools/              # 工具文档（按分类分目录，index.md 为工具索引）
├── external/           # 作者的其他开源项目
├── public/             # 静态资源
└── .vitepress/         # 站点配置（config.mts 中含侧边栏与工具清单）
```

## 新增或修改文档

- **工具页**：在 `docs/tools/<分类>/` 下新增 `.md`，并在 `docs/.vitepress/config.mts` 对应分类数组里加一项侧边栏链接；同步更新 `docs/tools/index.md` 与首页的工具数量；
- **形态说明**：编辑 `docs/guide/` 下对应文件；各形态更细的打包、安装、上架流程以仓库各子目录的 README 为准；
- **外链项目**：在 `docs/external/` 下新增页面并在 `config.mts` 的 `externalProjects` 中登记。

## 许可证

[MIT](../LICENSE)
