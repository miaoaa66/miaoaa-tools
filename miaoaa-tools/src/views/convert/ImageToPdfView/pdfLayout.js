/**
 * 图片转 PDF 的纯几何 / 页面计算。
 * 所有长度以 pt（1/72 英寸）为单位；手动排版模型使用「页面左上角为原点、y 向下」的坐标系，
 * 导出时再由 placementToPdf 换算为 PDF 的「左下角原点、y 向上」坐标。
 */

export const MM_TO_PT = 72 / 25.4
export const MAX_PAGE_PT = 14400
export const MAX_CANVAS_SIDE = 16384
export const MAX_CANVAS_PIXELS = 40e6
export const MIN_ITEM_SIDE_MM = 8

let seq = 0
export function uid(prefix = 'id') {
  seq += 1
  return `${prefix}_${Date.now().toString(36)}_${seq.toString(36)}`
}

export const PAGE_PRESETS = [
  { value: 'a4', label: 'A4（210×297 mm）', width: 210, height: 297 },
  { value: 'a3', label: 'A3（297×420 mm）', width: 297, height: 420 },
  { value: 'a5', label: 'A5（148×210 mm）', width: 148, height: 210 },
  { value: 'b5', label: 'B5（176×250 mm）', width: 176, height: 250 },
  { value: 'letter', label: 'Letter（215.9×279.4 mm）', width: 215.9, height: 279.4 },
]

export const FIT_DPI_OPTIONS = [72, 96, 150, 300]

export const MAX_EDGE_OPTIONS = [
  { value: 2048, label: '2048 px' },
  { value: 3000, label: '3000 px' },
  { value: 4096, label: '4096 px（推荐）' },
  { value: 0, label: '不限制' },
]

export function createAutoSettings() {
  return {
    pageMode: 'fit',
    preset: 'a4',
    customW: 210,
    customH: 297,
    orientation: 'auto',
    fitDpi: 96,
    marginMm: 0,
    fit: 'contain',
    background: '#ffffff',
  }
}

export function getPreset(value) {
  return PAGE_PRESETS.find((p) => p.value === value) || PAGE_PRESETS[0]
}

export function mmToPt(mm) {
  return (Number(mm) || 0) * MM_TO_PT
}

export function ptToMm(pt) {
  return (Number(pt) || 0) / MM_TO_PT
}

export function clamp(v, min, max) {
  return Math.min(max, Math.max(min, v))
}

export function round1(v) {
  return Math.round(v * 10) / 10
}

function normalizeDims(w, h) {
  return { short: Math.min(w, h), long: Math.max(w, h) }
}

function clampMargin(margin, pageW, pageH) {
  return Math.min(Math.max(0, margin), pageW * 0.45, pageH * 0.45)
}

/**
 * 自动排版：单张图片一页。返回页面尺寸、内容区（同时兼容 DOM 左上原点与 PDF 对称边距）与图片位置。
 * clip 采用 pt；由于四边页边距相等，(m, m, w, h) 在 PDF 坐标（y 向上）与 DOM 坐标（y 向下）下数值一致。
 */
export function resolveAutoPage(asset, settings) {
  const background = settings.background || '#ffffff'
  const marginInput = mmToPt(clamp(Number(settings.marginMm) || 0, 0, 50))
  const dpi = Number(settings.fitDpi) || 96
  const iw = (asset.width * 72) / dpi
  const ih = (asset.height * 72) / dpi

  if (settings.pageMode === 'fit') {
    let pageW = iw + marginInput * 2
    let pageH = ih + marginInput * 2
    const longest = Math.max(pageW, pageH)
    let ratio = 1
    if (longest > MAX_PAGE_PT) {
      ratio = MAX_PAGE_PT / longest
      pageW *= ratio
      pageH *= ratio
    }
    const margin = clampMargin(marginInput * ratio, pageW, pageH)
    const cw = Math.max(1, pageW - margin * 2)
    const ch = Math.max(1, pageH - margin * 2)
    return {
      pageW,
      pageH,
      background,
      clip: { x: margin, y: margin, w: cw, h: ch },
      item: { cx: pageW / 2, cy: pageH / 2, w: cw, h: ch, rotation: 0 },
      clamped: longest > MAX_PAGE_PT,
    }
  }

  let baseW
  let baseH
  if (settings.pageMode === 'custom') {
    baseW = mmToPt(clamp(Number(settings.customW) || 210, 10, 5000))
    baseH = mmToPt(clamp(Number(settings.customH) || 297, 10, 5000))
  } else {
    const preset = getPreset(settings.preset)
    baseW = mmToPt(preset.width)
    baseH = mmToPt(preset.height)
  }
  const dims = normalizeDims(baseW, baseH)
  let landscape
  if (settings.orientation === 'landscape') landscape = true
  else if (settings.orientation === 'portrait') landscape = false
  else landscape = asset.width > asset.height
  const pageW = landscape ? dims.long : dims.short
  const pageH = landscape ? dims.short : dims.long

  const margin = clampMargin(marginInput, pageW, pageH)
  const cw = Math.max(1, pageW - margin * 2)
  const ch = Math.max(1, pageH - margin * 2)
  const fit = settings.fit || 'contain'
  let scale = 1
  if (fit === 'contain') scale = Math.min(cw / iw, ch / ih)
  else if (fit === 'cover') scale = Math.max(cw / iw, ch / ih)

  return {
    pageW,
    pageH,
    background,
    clip: { x: margin, y: margin, w: cw, h: ch },
    item: { cx: pageW / 2, cy: pageH / 2, w: iw * scale, h: ih * scale, rotation: 0 },
    clamped: false,
  }
}

/**
 * 自动页面 → 导出任务（图片使用原素材的 id）。
 */
export function autoPageToExport(asset, settings) {
  const spec = resolveAutoPage(asset, settings)
  return {
    pageW: spec.pageW,
    pageH: spec.pageH,
    background: spec.background,
    clip: spec.clip,
    items: [{ assetId: asset.id, ...spec.item }],
  }
}

/**
 * 手动排版模型（中心坐标 + 旋转）→ pdf-lib drawImage 参数。
 * pdf-lib 的 drawImage 以 (x, y) 为原点（左下角）先平移、再旋转、再缩放，正角为 PDF 逆时针；
 * 模型 rotation 为屏幕顺时针，因此取反，并解出使图片中心落在 (cx, pageH - cy) 的左下角坐标。
 */
export function placementToPdf(item, pageH) {
  const rotation = Number(item.rotation) || 0
  const rad = (-rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const centerX = item.cx
  const centerY = pageH - item.cy
  const x = centerX - ((item.w / 2) * cos - (item.h / 2) * sin)
  const y = centerY - ((item.w / 2) * sin + (item.h / 2) * cos)
  return { x, y, w: item.w, h: item.h, rotate: -rotation }
}

export function normalizeAngle(deg) {
  let a = ((((Number(deg) || 0) % 360) + 360) % 360)
  if (a > 180) a -= 360
  return Math.round(a * 100) / 100
}

export function itemAabb(item) {
  const rad = ((Number(item.rotation) || 0) * Math.PI) / 180
  const cos = Math.abs(Math.cos(rad))
  const sin = Math.abs(Math.sin(rad))
  const halfW = (item.w * cos + item.h * sin) / 2
  const halfH = (item.w * sin + item.h * cos) / 2
  return {
    minX: item.cx - halfW,
    maxX: item.cx + halfW,
    minY: item.cy - halfH,
    maxY: item.cy + halfH,
  }
}

/**
 * 拖动时的吸附：页面左/中/右、上/中/下 + 其他图片 AABB 的边与中心。
 * threshold 单位 pt；返回吸附后的中心与参考线位置（null 表示无参考线）。
 */
export function snapItemMove(item, pageW, pageH, others, threshold) {
  const aabb = itemAabb(item)
  const xTargets = [0, pageW / 2, pageW]
  const yTargets = [0, pageH / 2, pageH]
  for (const other of others) {
    const b = itemAabb(other)
    xTargets.push(b.minX, (b.minX + b.maxX) / 2, b.maxX)
    yTargets.push(b.minY, (b.minY + b.maxY) / 2, b.maxY)
  }
  const xPoints = [aabb.minX, (aabb.minX + aabb.maxX) / 2, aabb.maxX]
  const yPoints = [aabb.minY, (aabb.minY + aabb.maxY) / 2, aabb.maxY]

  let bestX = null
  for (const p of xPoints) {
    for (const t of xTargets) {
      const d = t - p
      if (Math.abs(d) <= threshold && (!bestX || Math.abs(d) < Math.abs(bestX.d))) {
        bestX = { d, target: t }
      }
    }
  }
  let bestY = null
  for (const p of yPoints) {
    for (const t of yTargets) {
      const d = t - p
      if (Math.abs(d) <= threshold && (!bestY || Math.abs(d) < Math.abs(bestY.d))) {
        bestY = { d, target: t }
      }
    }
  }

  const wantedCx = item.cx + (bestX ? bestX.d : 0)
  const wantedCy = item.cy + (bestY ? bestY.d : 0)
  const cx = clamp(wantedCx, 0, pageW)
  const cy = clamp(wantedCy, 0, pageH)
  const guideX = bestX && Math.abs(cx - wantedCx) < 0.01 ? bestX.target : null
  const guideY = bestY && Math.abs(cy - wantedCy) < 0.01 ? bestY.target : null
  return { cx, cy, guideX, guideY }
}

/**
 * 四角等比缩放：固定对角顶点，按局部坐标轴投影计算缩放系数（支持任意旋转角）。
 * sx / sy 为被拖角相对中心的方向（-1 或 1）；px / py 为指针在页面坐标系（pt）中的位置。
 */
export function resizeItemByDrag(startItem, sx, sy, px, py, minSide) {
  const theta = ((Number(startItem.rotation) || 0) * Math.PI) / 180
  const ux = Math.cos(theta)
  const uy = Math.sin(theta)
  const vx = -Math.sin(theta)
  const vy = Math.cos(theta)
  const halfW = startItem.w / 2
  const halfH = startItem.h / 2

  const anchorX = startItem.cx - sx * halfW * ux - sy * halfH * vx
  const anchorY = startItem.cy - sx * halfW * uy - sy * halfH * vy
  const dx = px - anchorX
  const dy = py - anchorY
  const projectedW = (dx * ux + dy * uy) * sx
  const projectedH = (dx * vx + dy * vy) * sy
  const ratio = startItem.w / startItem.h

  let scale = (projectedW / startItem.w + projectedH / startItem.h) / 2
  if (!Number.isFinite(scale) || scale < 0) scale = 0

  let newW = startItem.w * scale
  const minW = ratio >= 1 ? minSide * ratio : minSide
  newW = clamp(newW, minW, 40000)
  const newH = newW / ratio
  const cx = anchorX + sx * (newW / 2) * ux + sy * (newH / 2) * vx
  const cy = anchorY + sx * (newW / 2) * uy + sy * (newH / 2) * vy
  return { cx, cy, w: newW, h: newH }
}

/**
 * 从素材条拖入 / 点击添加时的默认尺寸：等比缩放到页面宽高 70% 以内。
 */
export function computeNewItem(asset, pageW, pageH, ratio = 0.7) {
  const w0 = Math.max(1, asset.width)
  const h0 = Math.max(1, asset.height)
  const scale = Math.min((pageW * ratio) / w0, (pageH * ratio) / h0)
  return {
    assetId: asset.id,
    cx: pageW / 2,
    cy: pageH / 2,
    w: w0 * scale,
    h: h0 * scale,
    rotation: 0,
  }
}

/**
 * 在固定尺寸页面上按「页边距 + 适配方式」计算位置（自动模式与手动初始化共用）。
 */
export function computeFixedPlacement(asset, { pageW, pageH, marginMm, fit, fitDpi }) {
  const margin = clampMargin(mmToPt(marginMm), pageW, pageH)
  const cw = Math.max(1, pageW - margin * 2)
  const ch = Math.max(1, pageH - margin * 2)
  const dpi = Number(fitDpi) || 96
  const iw = (asset.width * 72) / dpi
  const ih = (asset.height * 72) / dpi
  let scale = 1
  if (fit === 'cover') scale = Math.max(cw / iw, ch / ih)
  else if (fit !== 'original') scale = Math.min(cw / iw, ch / ih)
  return {
    cx: pageW / 2,
    cy: pageH / 2,
    w: iw * scale,
    h: ih * scale,
    rotation: 0,
  }
}

/**
 * 首次进入自由排版时，由自动排版配置生成初始手动文档。
 * - 固定页面：沿用自动模式的预设 / 自定义；「跟随图片」回退到 A4。
 * - 方向：显式方向优先；否则按第一张图片横竖决定。
 * - 每张图片一页，按自动模式的页边距与适配方式摆放。
 */
export function buildInitialManual(assets, settings) {
  let baseW
  let baseH
  let landscape

  if (settings.pageMode === 'custom') {
    baseW = mmToPt(clamp(Number(settings.customW) || 210, 10, 5000))
    baseH = mmToPt(clamp(Number(settings.customH) || 297, 10, 5000))
  } else if (settings.pageMode === 'preset') {
    const preset = getPreset(settings.preset)
    baseW = mmToPt(preset.width)
    baseH = mmToPt(preset.height)
  } else {
    baseW = mmToPt(210)
    baseH = mmToPt(297)
  }

  const dims = normalizeDims(baseW, baseH)
  if (settings.pageMode !== 'fit' && settings.orientation === 'landscape') landscape = true
  else if (settings.pageMode !== 'fit' && settings.orientation === 'portrait') landscape = false
  else landscape = Boolean(assets[0] && assets[0].width > assets[0].height)

  const pageW = landscape ? dims.long : dims.short
  const pageH = landscape ? dims.short : dims.long
  const fit = settings.fit || 'contain'
  const marginMm = settings.marginMm

  const pages = assets.map((asset) => ({
    id: uid('page'),
    items: [
      {
        id: uid('it'),
        assetId: asset.id,
        ...computeFixedPlacement(asset, { pageW, pageH, marginMm, fit, fitDpi: settings.fitDpi }),
      },
    ],
  }))

  return {
    pageW,
    pageH,
    background: settings.background || '#ffffff',
    pages: pages.length ? pages : [{ id: uid('page'), items: [] }],
  }
}

export function scalePagesForResize(pages, oldW, oldH, newW, newH) {
  const k = Math.min(newW / oldW, newH / oldH)
  const sx = newW / oldW
  const sy = newH / oldH
  return pages.map((page) => ({
    id: page.id,
    items: page.items.map((it) => ({
      ...it,
      cx: it.cx * sx,
      cy: it.cy * sy,
      w: it.w * k,
      h: it.h * k,
    })),
  }))
}

export function sanitizeBaseName(name) {
  const base = String(name || '')
    .trim()
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]/g, '_')
  let cleaned = ''
  for (const ch of base) {
    cleaned += ch.charCodeAt(0) < 32 ? '_' : ch
  }
  return cleaned.replace(/\s+/g, ' ').trim().replace(/[. ]+$/g, '')
}

export function hexToRgb01(hex) {
  let h = String(hex || '#ffffff').replace('#', '').trim()
  if (h.length === 3) h = h.split('').map((c) => c + c).join('')
  if (!/^[0-9a-f]{6}$/i.test(h)) return { r: 1, g: 1, b: 1 }
  return {
    r: parseInt(h.slice(0, 2), 16) / 255,
    g: parseInt(h.slice(2, 4), 16) / 255,
    b: parseInt(h.slice(4, 6), 16) / 255,
  }
}

export function detectPreset(pageW, pageH) {
  const shortMm = ptToMm(Math.min(pageW, pageH))
  const longMm = ptToMm(Math.max(pageW, pageH))
  for (const preset of PAGE_PRESETS) {
    if (
      Math.abs(shortMm - Math.min(preset.width, preset.height)) < 0.8 &&
      Math.abs(longMm - Math.max(preset.width, preset.height)) < 0.8
    ) {
      return preset.value
    }
  }
  return 'custom'
}
