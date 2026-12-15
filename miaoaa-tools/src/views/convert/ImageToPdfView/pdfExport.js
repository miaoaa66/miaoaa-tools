/**
 * 图片转 PDF 导出管线：动态加载 pdf-lib，按素材嵌入（缓存去重），逐页绘制并返回 Blob。
 * 页面模型：{ pageW, pageH, background, clip: {x,y,w,h}, items: [{assetId,cx,cy,w,h,rotation}] }
 * clip 使用 PDF 坐标系（左下原点，y 向上）。
 */
import { hexToRgb01, placementToPdf } from './pdfLayout'
import { prepareImageBytes } from './imageMeta'

export class ExportCancelledError extends Error {
  constructor() {
    super('已取消导出')
    this.name = 'ExportCancelledError'
  }
}

let pdfLibPromise = null
function loadPdfLib() {
  if (!pdfLibPromise) {
    pdfLibPromise = import('pdf-lib').catch((err) => {
      pdfLibPromise = null
      throw err
    })
  }
  return pdfLibPromise
}

function nextTick0() {
  return new Promise((resolve) => setTimeout(resolve, 0))
}

function setMeta(pdf, baseName) {
  const now = new Date()
  pdf.setTitle(baseName || '图片合集')
  pdf.setCreator('Miaoaa Tools')
  pdf.setProducer('Miaoaa Tools')
  pdf.setCreationDate(now)
  pdf.setModificationDate(now)
}

/**
 * @param {object} params
 * @param {Array} params.pages 导出页面列表（自动模式每图一页；手动模式已过滤空页）
 * @param {Map} params.assetMap assetId -> asset
 * @param {object} params.options { compress, quality, maxEdge, background }
 * @param {string} params.baseName 输出文件名（不含 .pdf）
 * @param {(p: {stage:string, current:number, total:number}) => void} [params.onProgress]
 * @param {() => boolean} [params.isCancelled]
 */
export async function buildPdf({ pages, assetMap, options, baseName, onProgress, isCancelled }) {
  if (!pages.length) throw new Error('没有可导出的页面')

  onProgress?.({ stage: 'load', current: 0, total: 0 })
  const { PDFDocument, degrees, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } =
    await loadPdfLib()
  if (isCancelled?.()) throw new ExportCancelledError()

  const pdf = await PDFDocument.create()
  setMeta(pdf, baseName)

  const usedIds = []
  const seen = new Set()
  for (const page of pages) {
    for (const item of page.items) {
      if (!seen.has(item.assetId)) {
        seen.add(item.assetId)
        usedIds.push(item.assetId)
      }
    }
  }

  const embedCache = new Map()
  onProgress?.({ stage: 'images', current: 0, total: usedIds.length })
  for (let i = 0; i < usedIds.length; i++) {
    if (isCancelled?.()) throw new ExportCancelledError()
    const asset = assetMap.get(usedIds[i])
    if (!asset) throw new Error('图片素材缺失，请重新添加图片')
    let prepared
    try {
      prepared = await prepareImageBytes(asset, options)
    } catch (err) {
      throw new Error(`第 ${i + 1} 张图片（${asset.name}）处理失败：${err?.message || '未知错误'}`, { cause: err })
    }
    try {
      const pdfImage =
        prepared.kind === 'jpeg' ? await pdf.embedJpg(prepared.bytes) : await pdf.embedPng(prepared.bytes)
      embedCache.set(asset.id, pdfImage)
    } catch (err) {
      throw new Error(`第 ${i + 1} 张图片（${asset.name}）嵌入 PDF 失败：${err?.message || '未知错误'}`, { cause: err })
    }
    onProgress?.({ stage: 'images', current: i + 1, total: usedIds.length })
    await nextTick0()
  }

  for (let i = 0; i < pages.length; i++) {
    if (isCancelled?.()) throw new ExportCancelledError()
    const spec = pages[i]
    let page
    try {
      page = pdf.addPage([spec.pageW, spec.pageH])
    } catch (err) {
      throw new Error(`第 ${i + 1} 页生成失败：${err?.message || '页面尺寸无效'}`, { cause: err })
    }

    const bg = spec.background || '#ffffff'
    if (bg.toLowerCase() !== '#ffffff') {
      const c = hexToRgb01(bg)
      page.drawRectangle({ x: 0, y: 0, width: spec.pageW, height: spec.pageH, color: rgb(c.r, c.g, c.b) })
    }

    const clipSpec = spec.clip || { x: 0, y: 0, w: spec.pageW, h: spec.pageH }
    page.pushOperators(
      pushGraphicsState(),
      rectangle(clipSpec.x, clipSpec.y, clipSpec.w, clipSpec.h),
      clip(),
      endPath(),
    )
    for (const item of spec.items) {
      const pdfImage = embedCache.get(item.assetId)
      if (!pdfImage) throw new Error(`第 ${i + 1} 页引用了缺失的图片`)
      const draw = placementToPdf(item, spec.pageH)
      page.drawImage(pdfImage, {
        x: draw.x,
        y: draw.y,
        width: draw.w,
        height: draw.h,
        rotate: degrees(draw.rotate),
      })
    }
    page.pushOperators(popGraphicsState())
    onProgress?.({ stage: 'pages', current: i + 1, total: pages.length })
    await nextTick0()
  }

  if (isCancelled?.()) throw new ExportCancelledError()
  onProgress?.({ stage: 'save', current: 0, total: 0 })
  await nextTick0()
  let bytes
  try {
    bytes = await pdf.save({ useObjectStreams: true })
  } catch (err) {
    throw new Error(`写入 PDF 失败：${err?.message || '未知错误'}`, { cause: err })
  }
  return new Blob([bytes], { type: 'application/pdf' })
}
