/**
 * 素材读取与导出前的图片规范化。
 * - 读取：解码校验、缩略图、EXIF 方向（JPEG APP1 0x0112）、PNG 透明标记。
 * - 导出：按需直接返回原始 JPEG/PNG 字节，或经 canvas 转码（方向校正 / 格式转换 / 压缩）。
 */
import { MAX_CANVAS_PIXELS, MAX_CANVAS_SIDE, uid } from './pdfLayout'

export const ACCEPT_ATTRIBUTE = '.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif,image/jpeg,image/png,image/webp,image/gif,image/bmp,image/avif'

const SUPPORTED_EXT_RE = /\.(jpe?g|png|webp|gif|bmp|avif)$/i
const SUPPORTED_MIME = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/avif',
])

export function isSupportedImage(file) {
  if (!file) return false
  if (SUPPORTED_EXT_RE.test(file.name || '')) return true
  return SUPPORTED_MIME.has(String(file.type || '').toLowerCase())
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('图片编码失败（toBlob 返回空）'))
        if (blob.type && type && blob.type !== type) {
          return reject(new Error(`当前环境不支持 ${type} 编码（实际返回 ${blob.type}）`))
        }
        resolve(blob)
      },
      type,
      quality,
    )
  })
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    const cleanup = () => URL.revokeObjectURL(url)
    img.onload = () => resolve({ img, url, cleanup })
    img.onerror = () => {
      cleanup()
      reject(new Error('图片解码失败，可能格式不受支持或文件已损坏'))
    }
    img.src = url
  })
}

async function readJpegOrientation(file) {
  try {
    const buf = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer())
    if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return 1
    let offset = 2
    while (offset + 4 <= buf.length) {
      if (buf[offset] !== 0xff) break
      const marker = buf[offset + 1]
      if (marker === 0xff) {
        offset += 1
        continue
      }
      if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9)) {
        offset += 2
        continue
      }
      if (marker === 0xda || marker === 0xd9) break
      const segLen = (buf[offset + 2] << 8) | buf[offset + 3]
      if (segLen < 2) break
      const segStart = offset + 4
      if (
        marker === 0xe1 &&
        segStart + 15 <= buf.length &&
        buf[segStart] === 0x45 && // E
        buf[segStart + 1] === 0x78 && // x
        buf[segStart + 2] === 0x69 && // i
        buf[segStart + 3] === 0x66 && // f
        buf[segStart + 4] === 0x00 &&
        buf[segStart + 5] === 0x00
      ) {
        const tiff = segStart + 6
        const little = buf[tiff] === 0x49 && buf[tiff + 1] === 0x49
        const big = buf[tiff] === 0x4d && buf[tiff + 1] === 0x4d
        if (little || big) {
          const u16 = (p) => (little ? buf[p] | (buf[p + 1] << 8) : (buf[p] << 8) | buf[p + 1])
          const u32 = (p) =>
            little
              ? (buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16) | (buf[p + 3] << 24)) >>> 0
              : ((buf[p] << 24) | (buf[p + 1] << 16) | (buf[p + 2] << 8) | buf[p + 3]) >>> 0
          if (u16(tiff + 2) === 0x002a) {
            const ifd = tiff + u32(tiff + 4)
            if (ifd + 2 <= buf.length) {
              const count = u16(ifd)
              for (let i = 0; i < count; i++) {
                const entry = ifd + 2 + i * 12
                if (entry + 12 > buf.length) break
                if (u16(entry) === 0x0112) {
                  const value = u16(entry + 8)
                  if (value >= 1 && value <= 8) return value
                }
              }
            }
          }
        }
      }
      offset += 2 + segLen
    }
  } catch {
    // 解析失败按无方向信息处理
  }
  return 1
}

async function readPngHasAlpha(file) {
  try {
    const buf = new Uint8Array(await file.slice(0, 64 * 1024).arrayBuffer())
    const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
    if (buf.length < 33 || sig.some((b, i) => buf[i] !== b)) return false
    let offset = 8
    while (offset + 12 <= buf.length) {
      const len =
        ((buf[offset] << 24) | (buf[offset + 1] << 16) | (buf[offset + 2] << 8) | buf[offset + 3]) >>> 0
      const type = String.fromCharCode(buf[offset + 4], buf[offset + 5], buf[offset + 6], buf[offset + 7])
      const dataStart = offset + 8
      if (type === 'IHDR') {
        if (dataStart + 10 > buf.length) return false
        const colorType = buf[dataStart + 9]
        // 4 = 灰度 + alpha，6 = RGB + alpha
        if (colorType === 4 || colorType === 6) return true
      }
      if (type === 'tRNS') return true
      if (type === 'IDAT' || type === 'IEND') break
      offset = dataStart + len + 4
    }
  } catch {
    // 解析失败按无透明通道处理
  }
  return false
}

export async function readImageAsset(file) {
  if (!file) throw new Error('文件为空')
  if (!file.size) throw new Error('文件内容为空')

  const { img, cleanup } = await loadImage(file)
  let thumbUrl = ''
  try {
    const width = img.naturalWidth
    const height = img.naturalHeight
    if (!width || !height) throw new Error('图片尺寸无效')

    const scale = Math.min(1, 240 / Math.max(width, height))
    const cw = Math.max(1, Math.round(width * scale))
    const ch = Math.max(1, Math.round(height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建画布上下文')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, cw, ch)
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(img, 0, 0, cw, ch)
    const thumbBlob = await canvasToBlob(canvas, 'image/jpeg', 0.82)
    canvas.width = 0
    canvas.height = 0
    thumbUrl = URL.createObjectURL(thumbBlob)

    const isJpeg = file.type === 'image/jpeg' || /\.jpe?g$/i.test(file.name || '')
    const isPng = file.type === 'image/png' || /\.png$/i.test(file.name || '')
    const exifOrientation = isJpeg ? await readJpegOrientation(file) : 1
    const pngHasAlpha = isPng ? await readPngHasAlpha(file) : false

    return {
      id: uid('asset'),
      name: file.name || 'image',
      size: file.size,
      type: file.type || '',
      file,
      width,
      height,
      isJpeg,
      isPng,
      exifOrientation,
      pngHasAlpha,
      thumbUrl,
    }
  } catch (err) {
    if (thumbUrl) URL.revokeObjectURL(thumbUrl)
    throw err
  } finally {
    cleanup()
  }
}

export function isTransparentPng(asset) {
  return Boolean(asset && asset.isPng && asset.pngHasAlpha)
}

/**
 * 导出时把素材转换为可嵌入 PDF 的字节：{ kind: 'jpeg' | 'png', bytes: Uint8Array }。
 * 原图模式尽量直接使用原始字节；压缩模式统一转 JPEG（透明 PNG 除外）。
 */
export async function prepareImageBytes(asset, options = {}) {
  const { compress = false, quality = 0.82, maxEdge = 4096, background = '#ffffff' } = options
  const isJpeg = Boolean(asset.isJpeg)
  const isPng = Boolean(asset.isPng)
  const q = Math.min(0.95, Math.max(0.5, Number(quality) || 0.82))

  if (!compress) {
    if (isJpeg && (asset.exifOrientation || 1) === 1) {
      return { kind: 'jpeg', bytes: new Uint8Array(await asset.file.arrayBuffer()) }
    }
    if (isPng) {
      return { kind: 'png', bytes: new Uint8Array(await asset.file.arrayBuffer()) }
    }
    if (isJpeg) {
      // EXIF 方向非 1：浏览器 <img> 会先按 EXIF 校正像素，再以高质量 JPEG 重编码
      const blob = await renderAssetToBlob(asset, { type: 'image/jpeg', quality: 0.95 })
      return { kind: 'jpeg', bytes: new Uint8Array(await blob.arrayBuffer()) }
    }
    const blob = await renderAssetToBlob(asset, { type: 'image/png' })
    return { kind: 'png', bytes: new Uint8Array(await blob.arrayBuffer()) }
  }

  // 压缩模式：带透明通道的 PNG 保持 PNG，避免透明语义丢失
  if (isPng && asset.pngHasAlpha) {
    return { kind: 'png', bytes: new Uint8Array(await asset.file.arrayBuffer()) }
  }
  const blob = await renderAssetToBlob(asset, {
    type: 'image/jpeg',
    quality: q,
    maxEdge: Number(maxEdge) || 0,
    background,
  })
  return { kind: 'jpeg', bytes: new Uint8Array(await blob.arrayBuffer()) }
}

async function renderAssetToBlob(asset, { type, quality, maxEdge = 0, background = '#ffffff' }) {
  const { img, cleanup } = await loadImage(asset.file)
  let canvas = null
  try {
    const w = img.naturalWidth
    const h = img.naturalHeight
    if (!w || !h) throw new Error('图片尺寸无效')
    const scale = maxEdge > 0 ? Math.min(1, maxEdge / Math.max(w, h)) : 1
    const cw = Math.max(1, Math.round(w * scale))
    const ch = Math.max(1, Math.round(h * scale))
    if (cw > MAX_CANVAS_SIDE || ch > MAX_CANVAS_SIDE || cw * ch > MAX_CANVAS_PIXELS) {
      throw new Error(`图片尺寸过大（${cw}×${ch}），请选择「长边上限」或先缩小图片`)
    }
    canvas = document.createElement('canvas')
    canvas.width = cw
    canvas.height = ch
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('无法创建画布上下文')
    ctx.imageSmoothingQuality = 'high'
    if (type === 'image/jpeg') {
      ctx.fillStyle = background || '#ffffff'
      ctx.fillRect(0, 0, cw, ch)
    }
    ctx.drawImage(img, 0, 0, cw, ch)
    return await canvasToBlob(canvas, type, quality)
  } finally {
    if (canvas) {
      canvas.width = 0
      canvas.height = 0
    }
    cleanup()
  }
}
