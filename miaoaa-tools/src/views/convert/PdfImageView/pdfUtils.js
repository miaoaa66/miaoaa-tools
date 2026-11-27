// PDF 转图片的纯逻辑工具函数（与视图解耦，便于单独校验）

export const MIME = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
}

export const EXT = {
  png: 'png',
  jpeg: 'jpg',
  webp: 'webp',
}

/** 字节数格式化为 B / KB / MB / GB */
export function formatSize(bytes) {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(2)} KB`
  if (n < 1024 * 1024 * 1024) return `${(n / (1024 * 1024)).toFixed(2)} MB`
  return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`
}

/**
 * DPI 与倍率换算：PDF 用户空间单位为 1/72 英寸，故 scale = dpi / 72
 * @param {number|'custom'} preset DPI 预设，或 'custom'
 * @param {number} custom 自定义倍率
 */
export function dpiToScale(preset, custom = 1) {
  if (preset === 'custom') {
    const n = Number(custom)
    if (!Number.isFinite(n) || n <= 0) return 2
    return Math.min(8, Math.max(0.2, n))
  }
  const dpi = Number(preset)
  if (!Number.isFinite(dpi) || dpi <= 0) return 150 / 72
  return dpi / 72
}

/**
 * 解析页码范围，支持 "1-5,8" 形式。
 * 容忍全角逗号、顿号、分号、空格与各种连字符；区间反序自动纠正；结果去重升序。
 * @returns {number[]}
 */
export function parsePageRange(input, total) {
  const max = Number(total) || 0
  if (max <= 0) throw new Error('文档尚未解析完成')

  const text = String(input || '')
    .replace(/[，、；;／/\s]+/g, ',')
    .replace(/[－–—~～至]+/g, '-')
    .replace(/,+/g, ',')
    .replace(/^,|,$/g, '')

  if (!text) throw new Error('请输入页码范围，例如 1-5,8')

  const set = new Set()
  for (const seg of text.split(',')) {
    let m
    if ((m = /^(\d+)$/.exec(seg))) {
      const n = Number(m[1])
      if (n < 1 || n > max) throw new Error(`页码 ${n} 超出范围 1-${max}`)
      set.add(n)
    } else if ((m = /^(\d+)-(\d+)$/.exec(seg))) {
      let a = Number(m[1])
      let b = Number(m[2])
      if (a > b) [a, b] = [b, a]
      if (a < 1 || b > max) throw new Error(`区间 ${seg} 超出范围 1-${max}`)
      for (let i = a; i <= b; i++) set.add(i)
    } else {
      throw new Error(`无法识别 "${seg}"，仅支持 1-5,8 形式`)
    }
  }

  if (!set.size) throw new Error('页码范围为空')
  return [...set].sort((x, y) => x - y)
}

/** 把页码数组压缩成 "1-5,8" 形式的展示文本 */
export function formatPageList(pages) {
  if (!pages || !pages.length) return ''
  const groups = []
  let start = pages[0]
  let prev = pages[0]
  for (let i = 1; i <= pages.length; i++) {
    const cur = pages[i]
    if (cur !== prev + 1) {
      groups.push(start === prev ? `${start}` : `${start}-${prev}`)
      start = cur
    }
    prev = cur
  }
  if (pages.length <= 15) return groups.join(',')
  return `${groups.slice(0, 8).join(',')}…（共 ${pages.length} 页）`
}

/** 由文件名推导安全的基础名（去扩展名、去 Windows 非法字符） */
export function sanitizeBaseName(name) {
  const base = String(name || '')
    .replace(/\.pdf$/i, '')
    .replace(/[\\/:*?"<>|]/g, '_')
    .trim()
  return base || 'pdf'
}

/** 生成单页文件名，页码按总页数补零 */
export function buildPageName(base, page, padLength, ext) {
  const pad = String(page).padStart(Math.max(1, padLength), '0')
  return `${base}_p${pad}.${ext}`
}
