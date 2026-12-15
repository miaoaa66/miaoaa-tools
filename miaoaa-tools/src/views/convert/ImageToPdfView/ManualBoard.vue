<template>
  <div class="manual-board">
    <aside class="tray">
      <div class="tray-head">
        <span class="tray-title">素材</span>
        <span class="tray-total">{{ assets.length }} 张</span>
      </div>
      <div class="tray-list">
        <div
          v-for="asset in assets"
          :key="asset.id"
          class="tray-item"
          :class="{ 'is-placed': placedCount(asset.id) > 0 }"
          :title="`${asset.name}（点击添加到当前页，或拖入页面）`"
          @pointerdown="onTrayPointerDown($event, asset)"
        >
          <div class="tray-thumb">
            <img :src="asset.thumbUrl" :alt="asset.name" draggable="false" />
            <span v-if="placedCount(asset.id)" class="tray-badge">×{{ placedCount(asset.id) }}</span>
            <button
              type="button"
              class="tray-remove"
              title="移除素材"
              @pointerdown.stop
              @click.stop="emit('remove-asset', asset.id)"
            >
              ×
            </button>
          </div>
          <div class="tray-name">{{ asset.name }}</div>
        </div>
      </div>
      <p class="tray-tip">拖到页面，或点击添加</p>
    </aside>

    <div class="board-main">
      <div class="board-toolbar">
        <div class="history-ops">
          <el-button size="small" :disabled="!state.canUndo" @click="doc.undo()">撤销</el-button>
          <el-button size="small" :disabled="!state.canRedo" @click="doc.redo()">重做</el-button>
        </div>
        <span class="board-hint">从素材拖入页面；选中图片后可拖动、四角缩放、右侧旋转 / 调层级</span>
      </div>

      <div class="canvas-area">
        <div
          v-if="activePage"
          ref="pageRef"
          class="page"
          :class="{ 'is-drop': dropActive }"
          :style="pageStyle"
          @pointerdown="onPagePointerDown"
        >
          <div class="page-clip">
            <img
              v-for="it in activePage.items"
              :key="it.id"
              class="placed"
              :src="assetMap.get(it.assetId)?.thumbUrl"
              :style="itemStyle(it)"
              :alt="assetMap.get(it.assetId)?.name || ''"
              draggable="false"
              @pointerdown.stop="onItemPointerDown($event, it)"
            />
          </div>

          <div class="page-overlay">
            <div v-if="guide.x !== null" class="guide guide-v" :style="{ left: pct(guide.x, state.pageW) }"></div>
            <div v-if="guide.y !== null" class="guide guide-h" :style="{ top: pct(guide.y, state.pageH) }"></div>
            <div v-if="selectedItem" class="sel-box" :style="itemStyle(selectedItem)">
              <span
                v-for="handle in handles"
                :key="handle.dir"
                class="handle"
                :class="handle.cls"
                :style="handle.style"
                @pointerdown.stop.prevent="onHandlePointerDown($event, selectedItem, handle)"
              ></span>
            </div>
          </div>

          <div v-if="!activePage.items.length && !dropActive" class="page-empty">
            <p>从左侧拖入图片</p>
            <p class="page-empty-sub">或点击素材添加到当前页</p>
          </div>
        </div>
      </div>

      <div class="page-strip">
        <div class="strip-label">页面</div>
        <div ref="stripRef" class="strip-list">
          <div
            v-for="(page, i) in state.pages"
            :key="page.id"
            class="strip-thumb"
            :class="{
              active: page.id === state.activePageId,
              'is-dragging': pageDrag && pageDrag.fromIndex === i,
              'is-drop-target': pageDrag && pageDrag.overIndex === i && pageDrag.overIndex !== pageDrag.fromIndex,
            }"
            :style="{ aspectRatio: `${state.pageW} / ${state.pageH}`, backgroundColor: state.background }"
            :title="`第 ${i + 1} 页（点击切换，拖动调整页序）`"
            @pointerdown="onThumbPointerDown($event, i)"
          >
            <div v-for="it in page.items" :key="it.id" class="strip-item" :style="stripItemStyle(it)"></div>
            <span class="strip-no">{{ i + 1 }}</span>
          </div>
        </div>
        <div class="strip-ops">
          <el-button size="small" @click="doc.addPage()">＋ 新建页</el-button>
          <el-button size="small" @click="doc.duplicatePage()">复制</el-button>
          <el-button size="small" :disabled="state.pages.length <= 1" @click="doc.deletePage()">删除</el-button>
        </div>
      </div>
    </div>

    <Teleport to="body">
      <div v-if="ghost" class="tray-ghost" :style="{ left: `${ghost.x}px`, top: `${ghost.y}px` }">
        <img :src="ghost.url" alt="" />
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import {
  MIN_ITEM_SIDE_MM,
  clamp,
  computeNewItem,
  mmToPt,
  resizeItemByDrag,
  snapItemMove,
} from './pdfLayout'

const props = defineProps({
  doc: { type: Object, required: true },
  assets: { type: Array, required: true },
})
const emit = defineEmits(['remove-asset'])

const doc = props.doc
const state = doc.state

const pageRef = ref(null)
const stripRef = ref(null)
const ghost = ref(null)
const dropActive = ref(false)
const pageDrag = ref(null)
const guide = reactive({ x: null, y: null })

const handles = [
  { dir: 'nw', sx: -1, sy: -1, cls: 'handle-nw', style: { left: '0%', top: '0%' } },
  { dir: 'ne', sx: 1, sy: -1, cls: 'handle-ne', style: { left: '100%', top: '0%' } },
  { dir: 'se', sx: 1, sy: 1, cls: 'handle-se', style: { left: '100%', top: '100%' } },
  { dir: 'sw', sx: -1, sy: 1, cls: 'handle-sw', style: { left: '0%', top: '100%' } },
]

let gesture = null

const assetMap = computed(() => new Map(props.assets.map((a) => [a.id, a])))

const activePage = computed(
  () => state.pages.find((p) => p.id === state.activePageId) || state.pages[0] || null,
)

const selectedItem = computed(() => {
  const page = activePage.value
  if (!page || !state.selectedItemId) return null
  return page.items.find((it) => it.id === state.selectedItemId) || null
})

const placedCountMap = computed(() => {
  const map = new Map()
  for (const page of state.pages) {
    for (const it of page.items) map.set(it.assetId, (map.get(it.assetId) || 0) + 1)
  }
  return map
})

const pageStyle = computed(() => ({
  aspectRatio: `${state.pageW} / ${state.pageH}`,
  backgroundColor: state.background,
}))

function placedCount(assetId) {
  return placedCountMap.value.get(assetId) || 0
}

function pct(value, total) {
  return `${((value / total) * 100).toFixed(4)}%`
}

function itemStyle(it) {
  return {
    left: pct(it.cx, state.pageW),
    top: pct(it.cy, state.pageH),
    width: pct(it.w, state.pageW),
    height: pct(it.h, state.pageH),
    transform: `translate(-50%, -50%) rotate(${it.rotation || 0}deg)`,
  }
}

function stripItemStyle(it) {
  const asset = assetMap.value.get(it.assetId)
  return {
    left: pct(it.cx, state.pageW),
    top: pct(it.cy, state.pageH),
    width: pct(it.w, state.pageW),
    height: pct(it.h, state.pageH),
    transform: `translate(-50%, -50%) rotate(${it.rotation || 0}deg)`,
    backgroundImage: asset ? `url("${asset.thumbUrl}")` : 'none',
  }
}

function isPrimaryPointer(e) {
  if (e.pointerType === 'mouse' && e.button !== 0) return false
  if (e.isPrimary === false) return false
  return true
}

function onPagePointerDown() {
  if (gesture) return
  doc.clearSelection()
}

// ---------- 页面内：拖动图片 ----------

function onItemPointerDown(e, item) {
  if (gesture || !isPrimaryPointer(e)) return
  const pageEl = pageRef.value
  if (!pageEl) return
  e.preventDefault()
  doc.selectItem(item.id)

  const startX = e.clientX
  const startY = e.clientY
  const startCx = item.cx
  const startCy = item.cy
  let dragging = false
  let done = false

  const onMove = (ev) => {
    const dxPx = ev.clientX - startX
    const dyPx = ev.clientY - startY
    if (!dragging) {
      if (Math.hypot(dxPx, dyPx) < 3) return
      dragging = true
      doc.beginChange()
    }
    const rect = pageEl.getBoundingClientRect()
    if (!rect.width) return
    const scale = rect.width / state.pageW
    const rawCx = clamp(startCx + dxPx / scale, 0, state.pageW)
    const rawCy = clamp(startCy + dyPx / scale, 0, state.pageH)
    const others = (activePage.value?.items || []).filter((it) => it.id !== item.id)
    const snapped = snapItemMove(
      { cx: rawCx, cy: rawCy, w: item.w, h: item.h, rotation: item.rotation },
      state.pageW,
      state.pageH,
      others,
      8 / scale,
    )
    item.cx = snapped.cx
    item.cy = snapped.cy
    guide.x = snapped.guideX
    guide.y = snapped.guideY
  }

  const finish = (cancelled) => {
    if (done) return
    done = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    guide.x = null
    guide.y = null
    gesture = null
    if (dragging) {
      if (cancelled) doc.cancelChange()
      else doc.endChange()
    }
  }
  const onUp = () => finish(false)
  const onCancel = () => finish(true)

  gesture = { cancel: () => finish(true) }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

// ---------- 页面内：四角等比缩放 ----------

function onHandlePointerDown(e, item, handle) {
  if (gesture || !isPrimaryPointer(e)) return
  const pageEl = pageRef.value
  if (!pageEl) return
  e.stopPropagation()
  e.preventDefault()
  doc.selectItem(item.id)
  doc.beginChange()

  const startItem = { ...item }
  const minSide = Math.min(mmToPt(MIN_ITEM_SIDE_MM), Math.min(state.pageW, state.pageH) * 0.4)
  let done = false

  const onMove = (ev) => {
    const rect = pageEl.getBoundingClientRect()
    if (!rect.width) return
    const scale = rect.width / state.pageW
    const px = (ev.clientX - rect.left) / scale
    const py = (ev.clientY - rect.top) / scale
    const resized = resizeItemByDrag(startItem, handle.sx, handle.sy, px, py, minSide)
    item.cx = resized.cx
    item.cy = resized.cy
    item.w = resized.w
    item.h = resized.h
  }

  const finish = (cancelled) => {
    if (done) return
    done = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    gesture = null
    if (cancelled) doc.cancelChange()
    else doc.endChange()
  }
  const onUp = () => finish(false)
  const onCancel = () => finish(true)

  gesture = { cancel: () => finish(true) }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

// ---------- 素材条：点击添加 / 拖入页面 ----------

function addAssetToPage(asset, cx, cy, cascade = false) {
  const page = activePage.value
  if (!page) return
  let targetX = cx
  let targetY = cy
  if (cascade) {
    const offset = (page.items.length % 6) * 12
    targetX = state.pageW / 2 + offset
    targetY = state.pageH / 2 + offset
  }
  const base = computeNewItem(asset, state.pageW, state.pageH)
  base.cx = clamp(targetX, 0, state.pageW)
  base.cy = clamp(targetY, 0, state.pageH)
  doc.addItem(asset.id, base)
}

function onTrayPointerDown(e, asset) {
  if (gesture || !isPrimaryPointer(e)) return
  e.preventDefault()
  const startX = e.clientX
  const startY = e.clientY
  let dragging = false
  let done = false

  const onMove = (ev) => {
    if (!dragging) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return
      dragging = true
      ghost.value = { url: asset.thumbUrl, x: ev.clientX, y: ev.clientY }
    }
    ghost.value.x = ev.clientX
    ghost.value.y = ev.clientY
    const rect = pageRef.value?.getBoundingClientRect()
    dropActive.value = Boolean(
      rect &&
        ev.clientX >= rect.left &&
        ev.clientX <= rect.right &&
        ev.clientY >= rect.top &&
        ev.clientY <= rect.bottom,
    )
  }

  const finish = (cancelled) => {
    if (done) return
    done = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    gesture = null
    const wasDragging = dragging
    const point = ghost.value ? { x: ghost.value.x, y: ghost.value.y } : null
    ghost.value = null
    dropActive.value = false
    if (!wasDragging) {
      if (!cancelled) addAssetToPage(asset, state.pageW / 2, state.pageH / 2, true)
      return
    }
    if (cancelled || !point) return
    const rect = pageRef.value?.getBoundingClientRect()
    if (!rect || !rect.width) return
    const inside =
      point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom
    if (!inside) return
    const scale = rect.width / state.pageW
    addAssetToPage(asset, (point.x - rect.left) / scale, (point.y - rect.top) / scale)
  }
  const onUp = () => finish(false)
  const onCancel = () => finish(true)

  gesture = { cancel: () => finish(true) }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

// ---------- 页缩略图：切换 / 拖拽重排 ----------

function onThumbPointerDown(e, index) {
  if (gesture || !isPrimaryPointer(e)) return
  const page = state.pages[index]
  if (!page) return
  e.preventDefault()
  const startX = e.clientX
  const startY = e.clientY
  const fromIndex = index
  let dragging = false
  let done = false

  const computeTarget = (clientX) => {
    const nodes = stripRef.value ? Array.from(stripRef.value.querySelectorAll('.strip-thumb')) : []
    if (!nodes.length) return fromIndex
    let insertion = nodes.length
    for (let i = 0; i < nodes.length; i++) {
      const rect = nodes[i].getBoundingClientRect()
      if (clientX < rect.left + rect.width / 2) {
        insertion = i
        break
      }
    }
    const target = insertion > fromIndex ? insertion - 1 : insertion
    return clamp(target, 0, state.pages.length - 1)
  }

  const onMove = (ev) => {
    if (!dragging) {
      if (Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return
      dragging = true
      pageDrag.value = { fromIndex, overIndex: fromIndex }
    }
    pageDrag.value.overIndex = computeTarget(ev.clientX)
  }

  const finish = (cancelled) => {
    if (done) return
    done = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    gesture = null
    const wasDragging = dragging
    const target = pageDrag.value ? pageDrag.value.overIndex : fromIndex
    pageDrag.value = null
    if (cancelled) return
    if (!wasDragging) doc.setActivePage(page.id)
    else if (target !== fromIndex) doc.reorderPage(fromIndex, target)
  }
  const onUp = () => finish(false)
  const onCancel = () => finish(true)

  gesture = { cancel: () => finish(true) }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

// ---------- 键盘 ----------

function isTypingTarget(target) {
  if (!target) return false
  const tag = String(target.tagName || '').toLowerCase()
  if (tag === 'textarea' || tag === 'select') return true
  if (tag === 'input') {
    const type = String(target.getAttribute('type') || 'text').toLowerCase()
    return !['radio', 'checkbox', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(type)
  }
  return Boolean(target.isContentEditable)
}

function onKeydown(e) {
  const key = e.key
  if (key === 'Escape') {
    if (gesture) {
      e.preventDefault()
      gesture.cancel()
      return
    }
    if (state.selectedItemId) {
      e.preventDefault()
      doc.clearSelection()
    }
    return
  }
  if (isTypingTarget(e.target)) return
  const ctrl = e.ctrlKey || e.metaKey
  if (ctrl && !e.altKey && key.toLowerCase() === 'z') {
    e.preventDefault()
    if (e.shiftKey) doc.redo()
    else doc.undo()
    return
  }
  if (ctrl && !e.altKey && key.toLowerCase() === 'y') {
    e.preventDefault()
    doc.redo()
    return
  }
  if ((key === 'Delete' || key === 'Backspace') && !ctrl && state.selectedItemId) {
    e.preventDefault()
    doc.removeSelected()
  }
}

onMounted(() => {
  window.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
  if (gesture) gesture.cancel()
  ghost.value = null
  dropActive.value = false
})
</script>

<style scoped>
.manual-board {
  display: grid;
  grid-template-columns: 140px minmax(0, 1fr);
  gap: 12px;
  align-items: start;
}

.tray {
  min-width: 0;
  padding: 10px 8px;
  background: var(--panel-bg);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}

.tray-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 4px;
  margin-bottom: 8px;
}

.tray-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.tray-total {
  font-size: 11px;
  color: var(--el-text-color-secondary);
}

.tray-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-height: 540px;
  overflow-y: auto;
  padding-right: 2px;
}

.tray-item {
  position: relative;
  min-width: 0;
  cursor: grab;
  user-select: none;
  touch-action: none;
}

.tray-item:active {
  cursor: grabbing;
}

.tray-thumb {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  aspect-ratio: 4 / 3;
  overflow: hidden;
  background: var(--stage-bg);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 4px;
}

.tray-item.is-placed .tray-thumb {
  border-color: var(--el-color-primary-light-5);
}

.tray-thumb img {
  display: block;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  pointer-events: none;
}

.tray-badge {
  position: absolute;
  left: 3px;
  bottom: 3px;
  padding: 0 4px;
  font-size: 10px;
  line-height: 15px;
  color: #fff;
  background: var(--el-color-primary);
  border-radius: 3px;
  pointer-events: none;
}

.tray-remove {
  position: absolute;
  top: 2px;
  right: 2px;
  width: 16px;
  height: 16px;
  padding: 0;
  font-size: 12px;
  line-height: 14px;
  color: #fff;
  cursor: pointer;
  background: rgba(0, 0, 0, 0.55);
  border: 0;
  border-radius: 50%;
  opacity: 0;
  transition: opacity 0.15s ease;
}

.tray-item:hover .tray-remove,
.tray-remove:focus-visible {
  opacity: 1;
}

.tray-name {
  margin-top: 3px;
  overflow: hidden;
  font-size: 11px;
  line-height: 1.4;
  color: var(--el-text-color-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tray-tip {
  margin: 8px 0 0;
  font-size: 11px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.board-main {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.board-toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 6px 12px;
}

.history-ops {
  display: flex;
  gap: 6px;
}

.history-ops .el-button {
  margin-left: 0;
}

.board-hint {
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.canvas-area {
  display: flex;
  justify-content: center;
  padding: 18px 16px 22px;
  background: var(--stage-bg);
  border-radius: 6px;
}

.page {
  position: relative;
  width: 100%;
  max-width: 560px;
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 2px;
  box-shadow: 0 2px 12px rgba(0, 0, 0, 0.12);
  user-select: none;
  touch-action: none;
}

.page.is-drop {
  outline: 2px dashed var(--el-color-primary);
  outline-offset: 3px;
}

.page-clip {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.page-overlay {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.placed {
  position: absolute;
  display: block;
  max-width: none;
  cursor: move;
  user-select: none;
  -webkit-user-drag: none;
  touch-action: none;
}

.sel-box {
  position: absolute;
  box-sizing: border-box;
  border: 1.5px solid var(--el-color-primary);
  pointer-events: none;
}

.handle {
  position: absolute;
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  background: var(--panel-bg);
  border: 1.5px solid var(--el-color-primary);
  border-radius: 2px;
  transform: translate(-50%, -50%);
  pointer-events: auto;
  touch-action: none;
}

.handle-nw,
.handle-se {
  cursor: nwse-resize;
}

.handle-ne,
.handle-sw {
  cursor: nesw-resize;
}

.guide {
  position: absolute;
  background: var(--el-color-primary);
  opacity: 0.9;
}

.guide-v {
  top: 0;
  bottom: 0;
  width: 1px;
  transform: translateX(-50%);
}

.guide-h {
  right: 0;
  left: 0;
  height: 1px;
  transform: translateY(-50%);
}

.page-empty {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 16px;
  font-size: 13px;
  color: var(--el-text-color-secondary);
  text-align: center;
  pointer-events: none;
}

.page-empty p {
  margin: 0;
}

.page-empty-sub {
  font-size: 12px;
  opacity: 0.85;
}

.page-strip {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 10px;
  padding: 8px 10px;
  background: var(--panel-bg);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}

.strip-label {
  flex-shrink: 0;
  font-size: 12px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.strip-list {
  display: flex;
  flex: 1;
  gap: 8px;
  min-width: 120px;
  padding: 3px 2px;
  overflow-x: auto;
}

.strip-thumb {
  position: relative;
  flex: 0 0 auto;
  height: 56px;
  overflow: hidden;
  cursor: pointer;
  user-select: none;
  border: 1px solid var(--el-border-color);
  border-radius: 2px;
  box-sizing: border-box;
  touch-action: none;
}

.strip-thumb.active {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 1px var(--el-color-primary);
}

.strip-thumb.is-dragging {
  opacity: 0.5;
}

.strip-thumb.is-drop-target {
  outline: 2px solid var(--el-color-warning);
  outline-offset: 1px;
}

.strip-item {
  position: absolute;
  background-repeat: no-repeat;
  background-position: center;
  background-size: cover;
  pointer-events: none;
}

.strip-no {
  position: absolute;
  bottom: 2px;
  left: 2px;
  padding: 0 3px;
  font-size: 10px;
  line-height: 14px;
  color: #fff;
  pointer-events: none;
  background: rgba(0, 0, 0, 0.55);
  border-radius: 2px;
}

.strip-ops {
  display: flex;
  flex-shrink: 0;
  gap: 4px;
}

.strip-ops .el-button {
  margin-left: 0;
}

.tray-ghost {
  position: fixed;
  z-index: 3000;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 84px;
  height: 64px;
  overflow: hidden;
  pointer-events: none;
  background: var(--panel-bg);
  border: 1px solid var(--el-color-primary);
  border-radius: 4px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  opacity: 0.9;
  transform: translate(-50%, -50%);
}

.tray-ghost img {
  display: block;
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
}

@media (max-width: 1100px) {
  .manual-board {
    grid-template-columns: minmax(0, 1fr);
  }

  .tray {
    padding: 8px 10px;
  }

  .tray-head {
    margin-bottom: 6px;
  }

  .tray-list {
    flex-direction: row;
    max-height: none;
    padding-bottom: 4px;
    overflow-x: auto;
    overflow-y: hidden;
  }

  .tray-item {
    flex: 0 0 76px;
    width: 76px;
  }

  .tray-name,
  .tray-tip {
    display: none;
  }
}
</style>
