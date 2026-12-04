/**
 * 剪贴板写入工具。
 *
 * 为什么不用「改写 navigator.clipboard 原型」的老方案：
 * 在 preload 里劫持标准 API 会连带影响包内第三方库的复制行为，属于隐式全局副作用。
 * 这里改为显式降级链，由调用方决定何时使用：
 *   1. 浏览器原生 navigator.clipboard（安全上下文可用）
 *   2. 宿主桥接 window.__MIAOAA_HOST__（uTools 的 utools.copyText / copyImage）
 *   3. document.execCommand('copy') 兜底（非安全上下文，仅支持文本）
 */

function getHostBridge() {
  if (typeof window === 'undefined') return null
  return window.__MIAOAA_HOST__ || null
}

/** 同步降级：通过临时 textarea + execCommand 写入文本 */
function execCommandCopyText(value) {
  if (typeof document === 'undefined' || !document.body) return false
  const textarea = document.createElement('textarea')
  textarea.value = value
  textarea.setAttribute('readonly', '')
  textarea.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0'
  document.body.appendChild(textarea)
  textarea.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    document.body.removeChild(textarea)
  }
}

/**
 * 写入文本到剪贴板，成功返回 true；三条路径全部失败时抛出最后一次错误。
 * @param {string} text
 */
export async function copyText(text) {
  const value = String(text ?? '')
  let lastError = null

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch (err) {
      lastError = err
    }
  }

  const host = getHostBridge()
  if (host?.copyText) {
    try {
      await host.copyText(value)
      return true
    } catch (err) {
      lastError = lastError || err
    }
  }

  if (execCommandCopyText(value)) return true

  throw lastError || new Error('当前环境不支持写入剪贴板')
}

/**
 * 把图片（data URL）写入剪贴板。
 * 原生 ClipboardItem 不可用时退回宿主桥接（uTools 的 copyImage 接收 data URL）。
 * @param {string} dataUrl
 */
export async function copyImageDataUrl(dataUrl) {
  let lastError = null

  const hasAsyncClipboard =
    typeof navigator !== 'undefined' &&
    navigator.clipboard?.write &&
    typeof ClipboardItem !== 'undefined'

  if (hasAsyncClipboard) {
    try {
      const blob = await (await fetch(dataUrl)).blob()
      await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
      return true
    } catch (err) {
      lastError = err
    }
  }

  const host = getHostBridge()
  if (host?.copyImage) {
    try {
      await host.copyImage(dataUrl)
      return true
    } catch (err) {
      lastError = lastError || err
    }
  }

  throw lastError || new Error('当前环境不支持写入图片剪贴板')
}
