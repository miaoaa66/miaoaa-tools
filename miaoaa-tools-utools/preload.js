// uTools 插件预加载脚本：在窗口加载前执行，可访问 utools API 与 Electron 能力。
//
// 设计原则：只做「宿主能力桥接」，不修改任何标准 Web API 的原型。
// 早期版本在 preload 里用 Object.defineProperty 改写了 navigator.clipboard 原型的
// writeText，属于在渲染层劫持标准 API，会影响包内第三方库的复制行为，已移除。
// 现在改为在 window.__MIAOAA_HOST__ 下暴露命名空间，由业务代码按需调用：
// src/utils/clipboard.js 先尝试浏览器原生剪贴板，失败后才退回这里的桥接方法。

if (typeof utools !== 'undefined') {
  const host = {}

  // 文本写入剪贴板：navigator.clipboard 不可用时的兜底
  if (typeof utools.copyText === 'function') {
    host.copyText = (text) => utools.copyText(String(text ?? ''))
  }

  // 图片写入剪贴板：接收 data URL
  if (typeof utools.copyImage === 'function') {
    host.copyImage = (dataUrl) => utools.copyImage(String(dataUrl ?? ''))
  }

  try {
    Object.defineProperty(window, '__MIAOAA_HOST__', {
      value: Object.freeze(host),
      writable: false,
      configurable: false,
      enumerable: false,
    })
  } catch (e) {
    // 命名空间写入失败时保持默认行为，业务代码会退回浏览器原生剪贴板
  }
}

// 预留：进入插件时可根据 feature code 处理搜索框输入
// if (typeof utools !== 'undefined' && utools.onPluginEnter) {
//   utools.onPluginEnter(({ code, type, payload }) => {
//     // code === 'miaoaa-tools' 时进入
//   })
// }
