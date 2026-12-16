# docs/design

功能设计文档归档：记录工具开发时的技术选型、实现约束与验收清单，仅供实现追溯，**可能与当前代码存在出入**；面向用户的使用说明以 [miaoaa-tools-doc](../../miaoaa-tools-doc/README.md) 为准。

| 文档 | 对应工具 | 备注 |
| --- | --- | --- |
| [PDF转图片-实施方案.md](./PDF转图片-实施方案.md) | [PDF 转图片](../../miaoaa-tools-doc/docs/tools/convert/pdf-to-image.md) | 含 `pdfjs-dist` 版本选型（legacy 构建与 polyfill）与四端兼容性核查；文中个别约束已过时，见文内标注 |
| [图片转PDF-设计方案.md](./图片转PDF-设计方案.md) | [图片转 PDF](../../miaoaa-tools-doc/docs/tools/convert/image-to-pdf.md) | 含自动排版 / 自由排版两种模式、坐标换算、`pdf-lib` 嵌入策略与验收清单 |
