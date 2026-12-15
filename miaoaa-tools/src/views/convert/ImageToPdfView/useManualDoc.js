/**
 * 自由排版（手动拖拽）的文档状态、页面操作与撤销 / 重做。
 * 状态集中在 reactive 对象中；所有会修改布局的操作都通过 mutate() 记入历史（最多 50 步）。
 * 素材本体由主页面管理，这里只保存 assetId 引用；移除素材时需调用 removeAsset() 清掉放置并清空历史。
 */
import { reactive } from 'vue'
import { ElMessage } from 'element-plus'
import {
  MAX_PAGE_PT,
  buildInitialManual,
  clamp,
  mmToPt,
  scalePagesForResize,
  uid,
} from './pdfLayout'

const HISTORY_LIMIT = 50
const MAX_PAGES = 300
const DEFAULT_PAGE_W = mmToPt(210)
const DEFAULT_PAGE_H = mmToPt(297)

export function useManualDoc() {
  const state = reactive({
    initialized: false,
    pageW: DEFAULT_PAGE_W,
    pageH: DEFAULT_PAGE_H,
    background: '#ffffff',
    pages: [],
    activePageId: '',
    selectedItemId: '',
    canUndo: false,
    canRedo: false,
  })

  const past = []
  const future = []
  let pending = null

  function clonePages(pages) {
    return pages.map((page) => ({
      id: page.id,
      items: page.items.map((it) => ({ ...it })),
    }))
  }

  function takeSnapshot() {
    return {
      pageW: state.pageW,
      pageH: state.pageH,
      background: state.background,
      pages: clonePages(state.pages),
      activePageId: state.activePageId,
    }
  }

  function updateFlags() {
    state.canUndo = past.length > 0
    state.canRedo = future.length > 0
  }

  function getActivePage() {
    return state.pages.find((p) => p.id === state.activePageId) || state.pages[0] || null
  }

  function ensureSelectionValid() {
    if (!state.selectedItemId) return
    const active = getActivePage()
    if (!active || !active.items.some((it) => it.id === state.selectedItemId)) {
      state.selectedItemId = ''
    }
  }

  function applySnapshot(snap) {
    state.pageW = snap.pageW
    state.pageH = snap.pageH
    state.background = snap.background
    state.pages = clonePages(snap.pages)
    const hasActive = state.pages.some((p) => p.id === snap.activePageId)
    state.activePageId = hasActive ? snap.activePageId : (state.pages[0]?.id || '')
    ensureSelectionValid()
  }

  function clearHistory() {
    past.length = 0
    future.length = 0
    pending = null
    updateFlags()
  }

  function beginChange() {
    if (!pending) pending = takeSnapshot()
  }

  function endChange() {
    if (!pending) return
    const before = JSON.stringify(pending)
    const after = JSON.stringify(takeSnapshot())
    if (before !== after) {
      past.push(pending)
      if (past.length > HISTORY_LIMIT) past.shift()
      future.length = 0
    }
    pending = null
    ensureSelectionValid()
    updateFlags()
  }

  function cancelChange() {
    if (pending) {
      applySnapshot(pending)
      pending = null
    }
    updateFlags()
  }

  function mutate(fn) {
    beginChange()
    try {
      fn()
    } catch (err) {
      cancelChange()
      throw err
    }
    endChange()
  }

  // ---------- 文档生命周期 ----------

  function initFromAuto(assets, settings) {
    const doc = buildInitialManual(assets, settings)
    state.pageW = doc.pageW
    state.pageH = doc.pageH
    state.background = doc.background
    state.pages = doc.pages
    state.activePageId = doc.pages[0]?.id || ''
    state.selectedItemId = ''
    state.initialized = true
    clearHistory()
  }

  function regenerate(assets, settings) {
    initFromAuto(assets, settings)
  }

  function reset() {
    state.initialized = false
    state.pageW = DEFAULT_PAGE_W
    state.pageH = DEFAULT_PAGE_H
    state.background = '#ffffff'
    state.pages = []
    state.activePageId = ''
    state.selectedItemId = ''
    clearHistory()
  }

  // ---------- 撤销 / 重做 ----------

  function undo() {
    if (pending || !past.length) return
    future.push(takeSnapshot())
    applySnapshot(past.pop())
    updateFlags()
  }

  function redo() {
    if (pending || !future.length) return
    past.push(takeSnapshot())
    applySnapshot(future.pop())
    updateFlags()
  }

  // ---------- 选择与页面 ----------

  function selectItem(itemId) {
    if (!itemId) {
      state.selectedItemId = ''
      return
    }
    const active = getActivePage()
    if (active && active.items.some((it) => it.id === itemId)) {
      state.selectedItemId = itemId
    }
  }

  function clearSelection() {
    state.selectedItemId = ''
  }

  function setActivePage(pageId) {
    if (pageId === state.activePageId) return
    if (!state.pages.some((p) => p.id === pageId)) return
    state.activePageId = pageId
    state.selectedItemId = ''
  }

  function addPage() {
    if (state.pages.length >= MAX_PAGES) {
      ElMessage.warning(`最多支持 ${MAX_PAGES} 页`)
      return
    }
    mutate(() => {
      const active = getActivePage()
      const idx = active ? state.pages.findIndex((p) => p.id === active.id) : state.pages.length - 1
      const page = { id: uid('page'), items: [] }
      state.pages.splice(idx + 1, 0, page)
      state.activePageId = page.id
      state.selectedItemId = ''
    })
  }

  function duplicatePage() {
    const active = getActivePage()
    if (!active) return
    if (state.pages.length >= MAX_PAGES) {
      ElMessage.warning(`最多支持 ${MAX_PAGES} 页`)
      return
    }
    mutate(() => {
      const idx = state.pages.findIndex((p) => p.id === active.id)
      const copy = {
        id: uid('page'),
        items: active.items.map((it) => ({ ...it, id: uid('it') })),
      }
      state.pages.splice(idx + 1, 0, copy)
      state.activePageId = copy.id
      state.selectedItemId = ''
    })
  }

  function deletePage(pageId = state.activePageId) {
    if (state.pages.length <= 1) return false
    const idx = state.pages.findIndex((p) => p.id === pageId)
    if (idx < 0) return false
    mutate(() => {
      state.pages.splice(idx, 1)
      if (!state.pages.some((p) => p.id === state.activePageId)) {
        state.activePageId = state.pages[Math.min(idx, state.pages.length - 1)]?.id || ''
        state.selectedItemId = ''
      }
    })
    return true
  }

  function reorderPage(fromIndex, toIndex) {
    if (fromIndex === toIndex) return
    if (fromIndex < 0 || fromIndex >= state.pages.length) return
    const target = clamp(toIndex, 0, state.pages.length - 1)
    if (target === fromIndex) return
    mutate(() => {
      const [moved] = state.pages.splice(fromIndex, 1)
      state.pages.splice(target, 0, moved)
    })
  }

  function applyPageSize(widthPt, heightPt) {
    const newW = clamp(Number(widthPt) || 0, 20, MAX_PAGE_PT)
    const newH = clamp(Number(heightPt) || 0, 20, MAX_PAGE_PT)
    if (Math.abs(newW - state.pageW) < 0.01 && Math.abs(newH - state.pageH) < 0.01) return
    mutate(() => {
      state.pages = scalePagesForResize(state.pages, state.pageW, state.pageH, newW, newH)
      state.pageW = newW
      state.pageH = newH
    })
  }

  function setBackground(color) {
    if (!color || color === state.background) return
    mutate(() => {
      state.background = color
    })
  }

  // ---------- 放置项 ----------

  function addItem(assetId, item) {
    const active = getActivePage()
    if (!active) return ''
    const id = uid('it')
    mutate(() => {
      active.items.push({ ...item, assetId, id })
      state.selectedItemId = id
    })
    return id
  }

  function updateItem(itemId, patch) {
    const active = getActivePage()
    if (!active) return false
    const item = active.items.find((it) => it.id === itemId)
    if (!item) return false
    const changed = Object.keys(patch).some((key) => patch[key] !== item[key])
    if (!changed) return false
    mutate(() => {
      Object.assign(item, patch)
    })
    return true
  }

  function removeItem(itemId) {
    const active = getActivePage()
    if (!active) return false
    const idx = active.items.findIndex((it) => it.id === itemId)
    if (idx < 0) return false
    mutate(() => {
      active.items.splice(idx, 1)
      if (state.selectedItemId === itemId) state.selectedItemId = ''
    })
    return true
  }

  function removeSelected() {
    if (!state.selectedItemId) return false
    return removeItem(state.selectedItemId)
  }

  function changeZ(itemId, action) {
    const active = getActivePage()
    if (!active) return false
    const idx = active.items.findIndex((it) => it.id === itemId)
    if (idx < 0) return false
    const last = active.items.length - 1
    let target = idx
    if (action === 'top') target = last
    else if (action === 'bottom') target = 0
    else if (action === 'up') target = Math.min(last, idx + 1)
    else if (action === 'down') target = Math.max(0, idx - 1)
    if (target === idx) return false
    mutate(() => {
      const [moved] = active.items.splice(idx, 1)
      active.items.splice(target, 0, moved)
    })
    return true
  }

  function moveItemToPage(itemId, targetPageId) {
    const active = getActivePage()
    if (!active) return false
    const target = state.pages.find((p) => p.id === targetPageId)
    if (!target || target.id === active.id) return false
    const idx = active.items.findIndex((it) => it.id === itemId)
    if (idx < 0) return false
    mutate(() => {
      const [moved] = active.items.splice(idx, 1)
      target.items.push(moved)
      state.activePageId = target.id
      state.selectedItemId = moved.id
    })
    return true
  }

  // ---------- 素材关联 ----------

  function countAsset(assetId) {
    let count = 0
    for (const page of state.pages) {
      for (const it of page.items) {
        if (it.assetId === assetId) count += 1
      }
    }
    return count
  }

  function countItems() {
    return state.pages.reduce((sum, page) => sum + page.items.length, 0)
  }

  function removeAsset(assetId) {
    let removed = 0
    for (const page of state.pages) {
      const before = page.items.length
      page.items = page.items.filter((it) => it.assetId !== assetId)
      removed += before - page.items.length
    }
    ensureSelectionValid()
    // 移除素材不入撤销历史；仅当确实删掉了放置项时才清空历史，避免悬空引用
    if (removed > 0) clearHistory()
    return removed
  }

  return {
    state,
    getActivePage,
    initFromAuto,
    regenerate,
    reset,
    beginChange,
    endChange,
    cancelChange,
    undo,
    redo,
    selectItem,
    clearSelection,
    setActivePage,
    addPage,
    duplicatePage,
    deletePage,
    reorderPage,
    applyPageSize,
    setBackground,
    addItem,
    updateItem,
    removeItem,
    removeSelected,
    changeZ,
    moveItemToPage,
    countAsset,
    countItems,
    removeAsset,
  }
}
