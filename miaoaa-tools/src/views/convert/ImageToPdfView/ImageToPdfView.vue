<template>
  <div class="image-to-pdf">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>图片转 PDF</span>
          <el-button v-if="assets.length" link type="primary" :disabled="exporting || reading" @click="handleReset">
            重置
          </el-button>
        </div>
      </template>

      <el-upload
        v-if="!assets.length"
        drag
        multiple
        :accept="ACCEPT_ATTRIBUTE"
        :auto-upload="false"
        :show-file-list="false"
        :disabled="reading"
        :on-change="onFileChange"
        class="uploader"
      >
        <el-icon class="el-icon--upload">
          <UploadFilled />
        </el-icon>
        <div class="el-upload__text">
          拖拽图片到此处，或 <em>点击上传（可多选）</em>
        </div>
        <template #tip>
          <div class="el-upload__tip">支持 JPG / PNG / WebP / GIF / BMP / AVIF；纯本地处理，文件不会上传</div>
        </template>
      </el-upload>

      <div v-else class="work-area" :class="{ 'is-locked': exporting || reading }">
        <section class="stage">
          <div class="mode-bar">
            <el-radio-group v-model="mode" :disabled="reading || exporting">
              <el-radio-button value="auto">自动排版</el-radio-button>
              <el-radio-button value="manual">自由排版</el-radio-button>
            </el-radio-group>
            <div class="meta-actions">
              <span class="meta-text">共 {{ assets.length }} 张 · {{ formatSize(totalAssetSize) }}</span>
              <el-upload
                :accept="ACCEPT_ATTRIBUTE"
                multiple
                :auto-upload="false"
                :show-file-list="false"
                :disabled="reading || exporting"
                :on-change="onFileChange"
              >
                <el-button size="small" :disabled="reading || exporting">＋ 追加图片</el-button>
              </el-upload>
              <el-button size="small" :disabled="reading || exporting" @click="handleReset">清空</el-button>
            </div>
          </div>

          <div v-if="reading" class="state-box">
            <el-icon class="is-loading" :size="26">
              <Loading />
            </el-icon>
            <p>正在读取图片 {{ readProgress.done }}/{{ readProgress.total }}</p>
          </div>

          <template v-else-if="mode === 'auto'">
            <div class="list-bar">
              <span>共 {{ autoPages.length }} 页 · 每页 1 张</span>
              <el-button link type="primary" size="small" @click="sortAssetsByName">按文件名排序</el-button>
            </div>
            <div ref="listEl" class="page-list">
              <div
                v-for="(p, i) in autoPages"
                :key="p.asset.id"
                class="page-row"
                :class="{
                  'is-dragging': autoDrag && autoDrag.fromIndex === i,
                  'is-drop-target': autoDrag && autoDrag.overIndex === i && autoDrag.overIndex !== autoDrag.fromIndex,
                }"
              >
                <span class="row-no">{{ i + 1 }}</span>
                <span class="drag-handle" title="按住拖动调整顺序" @pointerdown="onAutoRowDragStart($event, i)">⋮⋮</span>
                <div class="mini-slot">
                  <div class="mini-page" :style="{ ...miniPageStyle(p.spec), backgroundColor: p.spec.background }">
                    <div class="mini-clip" :style="miniClipStyle(p.spec)">
                      <img :src="p.asset.thumbUrl" :style="miniItemStyle(p.spec)" draggable="false" alt="" />
                    </div>
                  </div>
                </div>
                <div class="row-info">
                  <div class="row-name" :title="p.asset.name">{{ p.asset.name }}</div>
                  <div class="row-meta">
                    {{ p.asset.width }}×{{ p.asset.height }} px · {{ formatSize(p.asset.size) }}
                  </div>
                </div>
                <div class="row-ops">
                  <el-button link type="primary" size="small" :disabled="i === 0" @click="moveAsset(i, -1)">
                    上移
                  </el-button>
                  <el-button
                    link
                    type="primary"
                    size="small"
                    :disabled="i === autoPages.length - 1"
                    @click="moveAsset(i, 1)"
                  >
                    下移
                  </el-button>
                  <el-button link type="danger" size="small" @click="removeAsset(p.asset.id)">移除</el-button>
                </div>
              </div>
            </div>
          </template>

          <ManualBoard v-else :doc="manualCtx" :assets="assets" @remove-asset="removeAsset" />
        </section>

        <aside class="controls">
          <template v-if="mode === 'auto'">
            <el-form label-position="top">
              <el-form-item label="页面尺寸">
                <el-select v-model="autoSizeChoice" class="full">
                  <el-option label="跟随图片（不留白不裁切）" value="fit" />
                  <el-option label="A4" value="a4" />
                  <el-option label="A3" value="a3" />
                  <el-option label="A5" value="a5" />
                  <el-option label="B5" value="b5" />
                  <el-option label="Letter" value="letter" />
                  <el-option label="自定义尺寸" value="custom" />
                </el-select>
                <div v-if="autoSettings.pageMode === 'custom'" class="size-row">
                  <el-input-number
                    v-model="autoSettings.customW"
                    class="flex-num"
                    :min="10"
                    :max="5000"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                  />
                  <span class="unit">×</span>
                  <el-input-number
                    v-model="autoSettings.customH"
                    class="flex-num"
                    :min="10"
                    :max="5000"
                    :step="1"
                    :precision="1"
                    controls-position="right"
                  />
                  <span class="unit">mm</span>
                </div>
                <div v-if="autoClamped" class="hint">部分图片按 PDF 页面尺寸上限（14400pt）等比缩小</div>
              </el-form-item>

              <el-form-item v-if="showAutoDpi" label="换算分辨率">
                <el-select v-model="autoSettings.fitDpi" class="full">
                  <el-option
                    v-for="dpi in FIT_DPI_OPTIONS"
                    :key="dpi"
                    :label="`${dpi} DPI${dpi === 96 ? '（推荐）' : ''}`"
                    :value="dpi"
                  />
                </el-select>
                <div class="hint">
                  {{ autoSettings.pageMode === 'fit' ? '仅影响页面物理尺寸，不改变图片清晰度' : '「原始尺寸」按该分辨率换算物理大小' }}
                </div>
              </el-form-item>

              <template v-if="autoFixed">
                <el-form-item label="页面方向">
                  <el-radio-group v-model="autoSettings.orientation">
                    <el-radio-button value="auto">自动</el-radio-button>
                    <el-radio-button value="portrait">纵向</el-radio-button>
                    <el-radio-button value="landscape">横向</el-radio-button>
                  </el-radio-group>
                  <div class="hint">自动：每页按该图片横竖选择页面方向</div>
                </el-form-item>

                <el-form-item label="适配方式">
                  <el-select v-model="autoSettings.fit" class="full">
                    <el-option label="完整显示（留白）" value="contain" />
                    <el-option label="填满裁边" value="cover" />
                    <el-option label="原始尺寸（按 DPI）" value="original" />
                  </el-select>
                </el-form-item>
              </template>

              <el-form-item label="页边距">
                <div class="num-row">
                  <el-input-number
                    v-model="autoSettings.marginMm"
                    :min="0"
                    :max="50"
                    :step="1"
                    controls-position="right"
                  />
                  <span class="unit">mm</span>
                </div>
                <div class="hint">
                  {{ autoSettings.pageMode === 'fit' ? '页面尺寸 = 图片尺寸 + 两侧页边距' : '图片摆放在页边距以内的内容区，裁切不会侵入边距' }}
                </div>
              </el-form-item>

              <el-form-item label="页面背景">
                <el-color-picker v-model="autoSettings.background" />
                <span class="color-text">{{ autoSettings.background }}</span>
              </el-form-item>
            </el-form>
          </template>

          <template v-else>
            <template v-if="selectedManualItem">
              <div class="panel-head">
                <span class="panel-title">图片属性</span>
                <el-button link type="primary" size="small" @click="manualCtx.clearSelection()">页面设置</el-button>
              </div>
              <p class="selected-name" :title="selectedAssetName">{{ selectedAssetName }}</p>
              <el-form label-position="top" class="compact-form">
                <el-form-item label="位置（mm）">
                  <div class="size-row">
                    <el-input-number
                      class="flex-num"
                      :model-value="selGeom ? selGeom.x : undefined"
                      :min="-2000"
                      :max="8000"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="setSelX"
                    />
                    <el-input-number
                      class="flex-num"
                      :model-value="selGeom ? selGeom.y : undefined"
                      :min="-2000"
                      :max="8000"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="setSelY"
                    />
                  </div>
                  <div class="hint">X / Y 为未旋转外框左上角</div>
                </el-form-item>

                <el-form-item label="宽 / 高（mm，锁定比例）">
                  <div class="size-row">
                    <el-input-number
                      class="flex-num"
                      :model-value="selGeom ? selGeom.w : undefined"
                      :min="8"
                      :max="5000"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="setSelW"
                    />
                    <el-input-number
                      class="flex-num"
                      :model-value="selGeom ? selGeom.h : undefined"
                      :min="8"
                      :max="5000"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="setSelH"
                    />
                  </div>
                </el-form-item>

                <el-form-item label="旋转">
                  <div class="rot-row">
                    <el-button size="small" @click="rotateSelected(-90)">↺ 90°</el-button>
                    <el-button size="small" @click="rotateSelected(90)">↻ 90°</el-button>
                    <el-input-number
                      class="angle-num"
                      :model-value="selGeom ? selGeom.rot : 0"
                      :min="-180"
                      :max="180"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="setSelectedAngle"
                    />
                  </div>
                </el-form-item>

                <el-form-item label="层级">
                  <div class="z-row">
                    <el-button size="small" :disabled="!canZ.top" @click="changeSelectedZ('top')">置顶</el-button>
                    <el-button size="small" :disabled="!canZ.up" @click="changeSelectedZ('up')">上移</el-button>
                    <el-button size="small" :disabled="!canZ.down" @click="changeSelectedZ('down')">下移</el-button>
                    <el-button size="small" :disabled="!canZ.bottom" @click="changeSelectedZ('bottom')">置底</el-button>
                  </div>
                </el-form-item>

                <el-form-item label="所在页面">
                  <el-select
                    class="full"
                    :model-value="activeManualIndex"
                    :disabled="manualState.pages.length <= 1"
                    @change="onMoveToPage"
                  >
                    <el-option
                      v-for="(page, i) in manualState.pages"
                      :key="page.id"
                      :label="`第 ${i + 1} 页${i === activeManualIndex ? '（当前）' : ''}`"
                      :value="i"
                    />
                  </el-select>
                </el-form-item>

                <div class="inspector-actions">
                  <el-button type="danger" plain size="small" @click="removeSelectedPlacement">移除该图片</el-button>
                </div>
              </el-form>
            </template>

            <template v-else>
              <div class="panel-head">
                <span class="panel-title">页面设置</span>
                <span class="panel-sub">{{ manualState.pages.length }} 页</span>
              </div>
              <p class="panel-tip">点击页面中的图片可编辑位置与大小；从左侧拖入素材到页面。</p>
              <el-form label-position="top">
                <el-form-item label="页面尺寸">
                  <el-select :model-value="manualSizeMode" class="full" @change="onManualSizeModeChange">
                    <el-option v-for="preset in PAGE_PRESETS" :key="preset.value" :label="preset.label" :value="preset.value" />
                    <el-option label="自定义尺寸" value="custom" />
                  </el-select>
                  <div v-if="manualSizeMode === 'custom'" class="size-row custom-row">
                    <el-input-number
                      class="flex-num"
                      :model-value="round1(ptToMm(manualState.pageW))"
                      :min="10"
                      :max="5000"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="onManualCustomW"
                    />
                    <span class="unit">×</span>
                    <el-input-number
                      class="flex-num"
                      :model-value="round1(ptToMm(manualState.pageH))"
                      :min="10"
                      :max="5000"
                      :step="1"
                      :precision="1"
                      controls-position="right"
                      @change="onManualCustomH"
                    />
                    <span class="unit">mm</span>
                  </div>
                </el-form-item>

                <el-form-item label="页面方向">
                  <el-radio-group :model-value="manualOrientation" @change="onManualOrientationChange">
                    <el-radio-button value="portrait">纵向</el-radio-button>
                    <el-radio-button value="landscape">横向</el-radio-button>
                  </el-radio-group>
                  <div class="hint">修改尺寸或方向会等比缩放页面内容，可撤销</div>
                </el-form-item>

                <el-form-item label="页面背景">
                  <el-color-picker :model-value="manualState.background" @change="onManualBgChange" />
                  <span class="color-text">{{ manualState.background }}</span>
                </el-form-item>
              </el-form>
              <el-button size="small" plain class="regen-btn" @click="regenerateManual">
                从自动排版重新生成
              </el-button>
            </template>
          </template>

          <div class="panel-divider"></div>
          <div class="panel-title">导出设置</div>
          <el-form label-position="top">
            <el-form-item label="图片处理">
              <el-radio-group v-model="compressMode">
                <el-radio-button :value="false">原图</el-radio-button>
                <el-radio-button :value="true">压缩体积</el-radio-button>
              </el-radio-group>
              <div class="hint">
                {{ compressMode ? '不透明图片转为 JPEG，透明区域按页面背景色填充；带透明通道的 PNG 保持 PNG。' : 'JPG / PNG 直接嵌入，不二次压缩；WebP / GIF / BMP / AVIF 会转为 PNG。' }}
              </div>
            </el-form-item>

            <template v-if="compressMode">
              <el-form-item label="压缩质量">
                <el-slider v-model="quality" :min="0.5" :max="0.95" :step="0.01" show-input :show-input-controls="false" />
              </el-form-item>
              <el-form-item label="长边上限">
                <el-select v-model="maxEdge" class="full">
                  <el-option v-for="opt in MAX_EDGE_OPTIONS" :key="opt.value" :label="opt.label" :value="opt.value" />
                </el-select>
              </el-form-item>
            </template>

            <el-form-item label="输出文件名">
              <el-input :model-value="filename" placeholder="图片合集" @update:model-value="onFilenameUpdate">
                <template #append>.pdf</template>
              </el-input>
            </el-form-item>
          </el-form>
        </aside>
      </div>
    </el-card>

    <div v-if="assets.length" class="footer-area">
      <div v-if="exporting" class="export-progress">
        <div class="progress-head">
          <span>{{ progressText }}</span>
          <span>{{ exportPercent }}%</span>
        </div>
        <el-progress :percentage="exportPercent" :show-text="false" :stroke-width="6" />
      </div>
      <div v-else-if="lastExport" class="export-result" :class="{ 'is-stale': exportStale }">
        <span class="result-text">
          上次导出：{{ lastExport.name }} · {{ lastExport.pages }} 页 · {{ formatSize(lastExport.size) }}<template
            v-if="lastExport.skippedEmpty"
          >
            · 已跳过 {{ lastExport.skippedEmpty }} 个空白页</template
          > · {{ lastExport.elapsedText }}
        </span>
        <el-button link type="primary" size="small" :disabled="exportStale" @click="downloadLast">再次下载</el-button>
      </div>
      <p v-if="lastExport && exportStale && !exporting" class="stale-tip">参数或排版已变更，请重新导出以应用新设置</p>

      <div class="actions">
        <el-button v-if="!exporting" type="primary" size="large" :disabled="!canExport" @click="handleExport">
          {{ lastExport ? '重新导出 PDF' : '导出 PDF' }}
        </el-button>
        <el-button
          v-else
          type="danger"
          plain
          size="large"
          :disabled="progress.stage === 'save'"
          @click="cancelExport"
        >
          取消导出
        </el-button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Loading, UploadFilled } from '@element-plus/icons-vue'
import ManualBoard from './ManualBoard.vue'
import { ACCEPT_ATTRIBUTE, isSupportedImage, readImageAsset } from './imageMeta'
import { ExportCancelledError, buildPdf } from './pdfExport'
import {
  FIT_DPI_OPTIONS,
  MAX_EDGE_OPTIONS,
  PAGE_PRESETS,
  autoPageToExport,
  clamp,
  createAutoSettings,
  detectPreset,
  getPreset,
  mmToPt,
  normalizeAngle,
  ptToMm,
  resolveAutoPage,
  round1,
  sanitizeBaseName,
} from './pdfLayout'
import { useManualDoc } from './useManualDoc'

const MAX_FILES = 500
const MAX_TOTAL_BYTES = 1024 * 1024 * 1024
const WARN_FILES = 100
const WARN_TOTAL_BYTES = 300 * 1024 * 1024
const BIG_FILE_BYTES = 50 * 1024 * 1024
const BIG_PDF_BYTES = 200 * 1024 * 1024

const nextTick0 = () => new Promise((resolve) => setTimeout(resolve, 0))
const collator = new Intl.Collator('zh-CN', { numeric: true, sensitivity: 'base' })

// ---------- 基础状态 ----------
const assets = ref([])
const mode = ref('auto')
const autoSettings = reactive(createAutoSettings())
const manualCtx = useManualDoc()
const manualState = manualCtx.state

const reading = ref(false)
const readProgress = reactive({ done: 0, total: 0 })

const compressMode = ref(false)
const quality = ref(0.82)
const maxEdge = ref(4096)

const filename = ref('')
const filenameTouched = ref(false)

const manualSizeMode = ref('a4')

// ---------- 导出状态 ----------
const exporting = ref(false)
const progress = reactive({ stage: '', current: 0, total: 0 })
const lastExport = ref(null)
const exportStale = ref(false)
let exportCancelled = false

// ---------- 通用工具 ----------
function formatSize(bytes) {
  if (!bytes) return '0 B'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function formatElapsed(ms) {
  if (!ms || ms < 100) return '<0.1 秒'
  return `${(ms / 1000).toFixed(1)} 秒`
}

function naturalCompare(a, b) {
  return collator.compare(a.name || '', b.name || '')
}

function confirmBox(message, title = '确认') {
  return ElMessageBox.confirm(message, title, {
    type: 'warning',
    confirmButtonText: '继续',
    cancelButtonText: '取消',
  })
    .then(() => true)
    .catch(() => false)
}

function downloadBlob(url, name) {
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
}

// ---------- 素材读取 ----------
let batchQueue = []
let batchTimer = null

function onFileChange(uploadFile) {
  const raw = uploadFile?.raw ?? uploadFile
  if (!raw) return
  batchQueue.push(raw)
  if (batchTimer) clearTimeout(batchTimer)
  batchTimer = setTimeout(() => {
    const files = batchQueue
    batchQueue = []
    batchTimer = null
    addFiles(files)
  }, 30)
}

async function addFiles(files) {
  if (reading.value) {
    ElMessage.warning('正在读取图片，请稍后再添加')
    return
  }
  if (exporting.value) return

  const supported = []
  const skipped = []
  for (const file of files) {
    if (isSupportedImage(file)) supported.push(file)
    else skipped.push(`${file.name}（不支持的格式）`)
  }
  if (!supported.length) {
    ElMessage.error(`没有可添加的图片${skipped.length ? '：' + skipped.slice(0, 3).join('、') : ''}`)
    return
  }
  supported.sort(naturalCompare)

  const totalCount = assets.value.length + supported.length
  const addedBytes = supported.reduce((sum, f) => sum + (f.size || 0), 0)
  const totalBytes = totalAssetSize.value + addedBytes
  if (totalCount > MAX_FILES || totalBytes > MAX_TOTAL_BYTES) {
    ElMessage.error('图片总数超过 500 张或总大小超过 1GB，请分批处理')
    return
  }
  if (totalCount > WARN_FILES || totalBytes > WARN_TOTAL_BYTES) {
    const ok = await confirmBox(
      `添加后将共 ${totalCount} 张、约 ${formatSize(totalBytes)}，读取与导出耗时、内存占用会明显增加，是否继续？`,
      '图片较多',
    )
    if (!ok) return
  }
  const bigCount = supported.filter((f) => (f.size || 0) > BIG_FILE_BYTES).length
  if (bigCount) ElMessage.warning(`有 ${bigCount} 张图片超过 50MB，读取和导出可能较慢`)

  reading.value = true
  readProgress.done = 0
  readProgress.total = supported.length
  const accepted = []
  const failed = []
  try {
    for (const file of supported) {
      try {
        const asset = await readImageAsset(file)
        accepted.push(asset)
      } catch (err) {
        failed.push(`${file.name}（${err?.message || '读取失败'}）`)
      }
      readProgress.done += 1
      await nextTick0()
    }
  } finally {
    reading.value = false
  }

  if (accepted.length) {
    assets.value = [...assets.value, ...accepted]
    updateDefaultFilename()
  }
  const allSkipped = [...skipped, ...failed]
  if (allSkipped.length) {
    const names = allSkipped.slice(0, 3).join('、')
    ElMessage.warning(`已跳过 ${allSkipped.length} 个文件：${names}${allSkipped.length > 3 ? ' 等' : ''}`)
  }
  if (!assets.value.length) ElMessage.error('没有成功读取的图片，请检查文件后重试')
}

function updateDefaultFilename() {
  if (filenameTouched.value) return
  if (assets.value.length === 1) {
    const base = sanitizeBaseName(assets.value[0].name.replace(/\.[^.]+$/, ''))
    filename.value = base || '图片合集'
  } else if (assets.value.length > 1) {
    filename.value = '图片合集'
  } else {
    filename.value = ''
  }
}

function onFilenameUpdate(val) {
  filename.value = val
  filenameTouched.value = true
}

// ---------- 自动排版 ----------
const autoPages = computed(() =>
  assets.value.map((asset) => ({ asset, spec: resolveAutoPage(asset, autoSettings) })),
)

const autoClamped = computed(() => autoPages.value.some((p) => p.spec.clamped))
const autoFixed = computed(() => autoSettings.pageMode !== 'fit')
const showAutoDpi = computed(() => autoSettings.pageMode === 'fit' || autoSettings.fit === 'original')

const autoSizeChoice = computed({
  get() {
    if (autoSettings.pageMode === 'fit') return 'fit'
    if (autoSettings.pageMode === 'custom') return 'custom'
    return autoSettings.preset
  },
  set(val) {
    if (val === 'fit') autoSettings.pageMode = 'fit'
    else if (val === 'custom') autoSettings.pageMode = 'custom'
    else {
      autoSettings.pageMode = 'preset'
      autoSettings.preset = val
    }
  },
})

const totalAssetSize = computed(() => assets.value.reduce((sum, a) => sum + (a.size || 0), 0))

function pct(value, total) {
  return `${((value / total) * 100).toFixed(4)}%`
}

function fitBox(w, h, maxW, maxH) {
  const scale = Math.min(maxW / w, maxH / h)
  return { width: `${Math.max(1, Math.round(w * scale))}px`, height: `${Math.max(1, Math.round(h * scale))}px` }
}

function miniPageStyle(spec) {
  return fitBox(spec.pageW, spec.pageH, 108, 72)
}

function miniClipStyle(spec) {
  const clip = spec.clip
  return {
    left: pct(clip.x, spec.pageW),
    top: pct(clip.y, spec.pageH),
    width: pct(clip.w, spec.pageW),
    height: pct(clip.h, spec.pageH),
  }
}

function miniItemStyle(spec) {
  const clip = spec.clip
  const item = spec.item
  return {
    left: pct(item.cx - clip.x, clip.w),
    top: pct(item.cy - clip.y, clip.h),
    width: pct(item.w, clip.w),
    height: pct(item.h, clip.h),
    transform: 'translate(-50%, -50%)',
  }
}

const listEl = ref(null)
const autoDrag = ref(null)
let listGesture = null

function moveAssetTo(from, to) {
  const next = [...assets.value]
  const [moved] = next.splice(from, 1)
  next.splice(to, 0, moved)
  assets.value = next
}

function moveAsset(index, delta) {
  if (exporting.value || reading.value) return
  const target = clamp(index + delta, 0, assets.value.length - 1)
  if (target === index) return
  moveAssetTo(index, target)
}

function sortAssetsByName() {
  if (exporting.value || reading.value) return
  assets.value = [...assets.value].sort(naturalCompare)
}

function onAutoRowDragStart(e, index) {
  if (reading.value || exporting.value || listGesture) return
  if (e.pointerType === 'mouse' && e.button !== 0) return
  if (e.isPrimary === false) return
  e.preventDefault()
  const startY = e.clientY
  const fromIndex = index
  let dragging = false
  let done = false

  const computeTarget = (clientY) => {
    const rows = listEl.value ? Array.from(listEl.value.querySelectorAll('.page-row')) : []
    if (!rows.length) return fromIndex
    let insertion = rows.length
    for (let i = 0; i < rows.length; i++) {
      const rect = rows[i].getBoundingClientRect()
      if (clientY < rect.top + rect.height / 2) {
        insertion = i
        break
      }
    }
    const target = insertion > fromIndex ? insertion - 1 : insertion
    return clamp(target, 0, rows.length - 1)
  }

  const onMove = (ev) => {
    if (!dragging) {
      if (Math.abs(ev.clientY - startY) < 4) return
      dragging = true
      autoDrag.value = { fromIndex, overIndex: fromIndex }
    }
    autoDrag.value.overIndex = computeTarget(ev.clientY)
  }

  const finish = (cancelled) => {
    if (done) return
    done = true
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    listGesture = null
    const wasDragging = dragging
    const target = autoDrag.value ? autoDrag.value.overIndex : fromIndex
    autoDrag.value = null
    if (cancelled || !wasDragging) return
    if (target !== fromIndex) moveAssetTo(fromIndex, target)
  }
  const onUp = () => finish(false)
  const onCancel = () => finish(true)

  listGesture = { cancel: () => finish(true) }
  window.addEventListener('pointermove', onMove)
  window.addEventListener('pointerup', onUp)
  window.addEventListener('pointercancel', onCancel)
}

// ---------- 素材移除 / 重置 ----------
async function removeAsset(assetId) {
  if (exporting.value || reading.value) return
  const asset = assets.value.find((a) => a.id === assetId)
  if (!asset) return
  const used = manualCtx.countAsset(assetId)
  if (used > 0) {
    const ok = await confirmBox(`该图片在自由排版中已放置 ${used} 处，移除后会一并删除且不可恢复。`, '移除图片')
    if (!ok) return
  }
  manualCtx.removeAsset(assetId)
  URL.revokeObjectURL(asset.thumbUrl)
  assets.value = assets.value.filter((a) => a.id !== assetId)
  if (!assets.value.length) {
    resetAll()
    return
  }
  updateDefaultFilename()
}

async function handleReset() {
  if (exporting.value || reading.value) return
  const hasManualWork = manualState.initialized && manualState.pages.some((p) => p.items.length > 0)
  if (hasManualWork) {
    const ok = await confirmBox('将清空所有图片与自由排版内容，且不可恢复。是否继续？', '重置')
    if (!ok) return
  }
  resetAll()
}

function resetAll() {
  if (listGesture) listGesture.cancel()
  for (const asset of assets.value) URL.revokeObjectURL(asset.thumbUrl)
  assets.value = []
  if (lastExport.value?.url) URL.revokeObjectURL(lastExport.value.url)
  lastExport.value = null
  exportStale.value = false
  manualCtx.reset()
  Object.assign(autoSettings, createAutoSettings())
  mode.value = 'auto'
  compressMode.value = false
  quality.value = 0.82
  maxEdge.value = 4096
  filename.value = ''
  filenameTouched.value = false
  manualSizeMode.value = 'a4'
  progress.stage = ''
  progress.current = 0
  progress.total = 0
  exportCancelled = false
  exporting.value = false
}

// ---------- 模式切换 ----------
watch(mode, (next) => {
  if (next === 'manual' && !manualState.initialized && assets.value.length) {
    manualCtx.initFromAuto(assets.value, autoSettings)
    manualSizeMode.value = detectPreset(manualState.pageW, manualState.pageH)
    ElMessage.info(`已生成 ${manualState.pages.length} 个页面，可拖拽图片调整位置，或在右侧修改页面尺寸`)
  }
})

// ---------- 手动属性面板 ----------
const activeManualPage = computed(
  () => manualState.pages.find((p) => p.id === manualState.activePageId) || manualState.pages[0] || null,
)

const activeManualIndex = computed(() => {
  const idx = manualState.pages.findIndex((p) => p.id === manualState.activePageId)
  return idx >= 0 ? idx : 0
})

const selectedManualItem = computed(() => {
  const page = activeManualPage.value
  if (!page || !manualState.selectedItemId) return null
  return page.items.find((it) => it.id === manualState.selectedItemId) || null
})

const selectedAssetName = computed(() => {
  const item = selectedManualItem.value
  if (!item) return ''
  const asset = assets.value.find((a) => a.id === item.assetId)
  return asset ? asset.name : ''
})

const selGeom = computed(() => {
  const it = selectedManualItem.value
  if (!it) return null
  return {
    x: round1(ptToMm(it.cx - it.w / 2)),
    y: round1(ptToMm(it.cy - it.h / 2)),
    w: round1(ptToMm(it.w)),
    h: round1(ptToMm(it.h)),
    rot: round1(it.rotation || 0),
  }
})

const canZ = computed(() => {
  const page = activeManualPage.value
  const it = selectedManualItem.value
  if (!page || !it) return { top: false, up: false, down: false, bottom: false }
  const index = page.items.findIndex((x) => x.id === it.id)
  const last = page.items.length - 1
  return {
    top: index >= 0 && index < last,
    up: index >= 0 && index < last,
    down: index > 0,
    bottom: index > 0,
  }
})

function setSelX(v) {
  if (v == null) return
  const it = selectedManualItem.value
  if (!it) return
  manualCtx.updateItem(it.id, { cx: mmToPt(v) + it.w / 2 })
}

function setSelY(v) {
  if (v == null) return
  const it = selectedManualItem.value
  if (!it) return
  manualCtx.updateItem(it.id, { cy: mmToPt(v) + it.h / 2 })
}

function setSelW(v) {
  if (v == null) return
  const it = selectedManualItem.value
  if (!it) return
  const newW = mmToPt(clamp(v, 8, 5000))
  const ratio = it.w / it.h
  manualCtx.updateItem(it.id, { w: newW, h: newW / ratio })
}

function setSelH(v) {
  if (v == null) return
  const it = selectedManualItem.value
  if (!it) return
  const newH = mmToPt(clamp(v, 8, 5000))
  const ratio = it.w / it.h
  manualCtx.updateItem(it.id, { w: newH * ratio, h: newH })
}

function rotateSelected(delta) {
  const it = selectedManualItem.value
  if (!it) return
  manualCtx.updateItem(it.id, { rotation: normalizeAngle((it.rotation || 0) + delta) })
}

function setSelectedAngle(v) {
  if (v == null) return
  const it = selectedManualItem.value
  if (!it) return
  manualCtx.updateItem(it.id, { rotation: normalizeAngle(v) })
}

function changeSelectedZ(action) {
  const it = selectedManualItem.value
  if (!it) return
  manualCtx.changeZ(it.id, action)
}

function onMoveToPage(index) {
  const it = selectedManualItem.value
  if (!it) return
  const target = manualState.pages[index]
  if (!target || target.id === manualState.activePageId) return
  manualCtx.moveItemToPage(it.id, target.id)
}

function removeSelectedPlacement() {
  manualCtx.removeSelected()
}

// 页面设置（手动文档级）
watch(
  () => [manualState.pageW, manualState.pageH, manualState.initialized],
  () => {
    if (!manualState.initialized) return
    manualSizeMode.value = detectPreset(manualState.pageW, manualState.pageH)
  },
  { immediate: true },
)

const manualOrientation = computed(() => (manualState.pageW > manualState.pageH + 0.01 ? 'landscape' : 'portrait'))

function onManualSizeModeChange(val) {
  if (val === 'custom') {
    manualSizeMode.value = 'custom'
    return
  }
  const preset = getPreset(val)
  const landscape = manualState.pageW > manualState.pageH + 0.01
  const shortSide = mmToPt(Math.min(preset.width, preset.height))
  const longSide = mmToPt(Math.max(preset.width, preset.height))
  manualSizeMode.value = val
  manualCtx.applyPageSize(landscape ? longSide : shortSide, landscape ? shortSide : longSide)
}

function onManualOrientationChange(val) {
  if (val === manualOrientation.value) return
  manualCtx.applyPageSize(manualState.pageH, manualState.pageW)
}

function onManualCustomW(v) {
  if (v == null) return
  const w = clamp(Number(v) || 0, 10, 5000)
  if (Math.abs(w - ptToMm(manualState.pageW)) < 0.01) return
  manualSizeMode.value = 'custom'
  manualCtx.applyPageSize(mmToPt(w), manualState.pageH)
}

function onManualCustomH(v) {
  if (v == null) return
  const h = clamp(Number(v) || 0, 10, 5000)
  if (Math.abs(h - ptToMm(manualState.pageH)) < 0.01) return
  manualSizeMode.value = 'custom'
  manualCtx.applyPageSize(manualState.pageW, mmToPt(h))
}

function onManualBgChange(color) {
  if (!color) return
  manualCtx.setBackground(color)
}

async function regenerateManual() {
  if (exporting.value) return
  const ok = await confirmBox('将按当前自动排版的设置重新生成页面，当前自由排版的布局与撤销历史会被清空。是否继续？', '重新生成')
  if (!ok) return
  manualCtx.regenerate(assets.value, autoSettings)
  manualSizeMode.value = detectPreset(manualState.pageW, manualState.pageH)
  ElMessage.success(`已重新生成 ${manualState.pages.length} 个页面`)
}

// ---------- 导出 ----------
const canExport = computed(() => {
  if (reading.value || exporting.value || !assets.value.length) return false
  if (mode.value === 'manual') return manualCtx.countItems() > 0
  return true
})

const exportPercent = computed(() => {
  const { stage, current, total } = progress
  if (stage === 'save') return 96
  if (stage === 'images') return total ? Math.round((current / total) * 60) : 2
  if (stage === 'pages') return total ? 60 + Math.round((current / total) * 35) : 60
  if (stage === 'load') return 2
  return 0
})

const progressText = computed(() => {
  const { stage, current, total } = progress
  if (stage === 'load') return '正在加载 PDF 组件…'
  if (stage === 'images') return `正在处理图片 ${Math.min(Math.max(1, current), total)}/${total}`
  if (stage === 'pages') return `正在生成页面 ${Math.min(Math.max(1, current), total)}/${total}`
  if (stage === 'save') return '正在写入 PDF…'
  return '准备导出…'
})

function markStale() {
  if (lastExport.value) exportStale.value = true
}

watch(autoSettings, markStale, { deep: true })
watch([compressMode, quality, maxEdge, filename, mode], markStale)
watch(
  () => assets.value.map((a) => a.id).join('|'),
  markStale,
)
watch(
  () =>
    JSON.stringify({
      w: manualState.pageW,
      h: manualState.pageH,
      bg: manualState.background,
      pages: manualState.pages,
    }),
  markStale,
)

async function handleExport() {
  if (!canExport.value || exporting.value) return

  const exportPages = []
  let skippedEmpty = 0
  if (mode.value === 'auto') {
    for (const asset of assets.value) exportPages.push(autoPageToExport(asset, autoSettings))
  } else {
    for (const page of manualState.pages) {
      if (!page.items.length) {
        skippedEmpty += 1
        continue
      }
      exportPages.push({
        pageW: manualState.pageW,
        pageH: manualState.pageH,
        background: manualState.background,
        clip: { x: 0, y: 0, w: manualState.pageW, h: manualState.pageH },
        items: page.items.map((it) => ({ ...it })),
      })
    }
    if (!exportPages.length) {
      ElMessage.warning('没有可导出的页面，请先向页面添加图片')
      return
    }
  }

  const baseName =
    sanitizeBaseName(filename.value) ||
    (assets.value.length === 1 ? sanitizeBaseName(assets.value[0].name.replace(/\.[^.]+$/, '')) : '图片合集') ||
    '图片合集'
  const outputName = `${baseName}.pdf`
  const assetMap = new Map(assets.value.map((a) => [a.id, a]))
  const options = {
    compress: compressMode.value,
    quality: quality.value,
    maxEdge: maxEdge.value,
    background: mode.value === 'manual' ? manualState.background : autoSettings.background,
  }

  exporting.value = true
  exportCancelled = false
  exportStale.value = false
  progress.stage = ''
  progress.current = 0
  progress.total = 0
  const startedAt = performance.now()

  try {
    const blob = await buildPdf({
      pages: exportPages,
      assetMap,
      options,
      baseName,
      onProgress: (p) => {
        progress.stage = p.stage
        progress.current = p.current
        progress.total = p.total
      },
      isCancelled: () => exportCancelled,
    })
    if (exportCancelled) throw new ExportCancelledError()
    if (blob.size > BIG_PDF_BYTES) {
      ElMessage.warning('PDF 超过 200MB，在 VSCode 中下载可能较慢，建议开启「压缩体积」或分批导出')
    }
    const url = URL.createObjectURL(blob)
    if (lastExport.value?.url) URL.revokeObjectURL(lastExport.value.url)
    lastExport.value = {
      url,
      name: outputName,
      size: blob.size,
      pages: exportPages.length,
      skippedEmpty,
      elapsedText: formatElapsed(performance.now() - startedAt),
    }
    downloadBlob(url, outputName)
    ElMessage.success(`已导出 ${outputName}（${exportPages.length} 页，${formatSize(blob.size)}）`)
  } catch (err) {
    if (err?.name === 'ExportCancelledError') ElMessage.info('已取消导出')
    else ElMessage.error(`导出失败：${err?.message || '未知错误'}`)
  } finally {
    exporting.value = false
    progress.stage = ''
    exportCancelled = false
  }
}

function cancelExport() {
  if (!exporting.value) return
  exportCancelled = true
}

function downloadLast() {
  if (!lastExport.value || exportStale.value) return
  downloadBlob(lastExport.value.url, lastExport.value.name)
}

onBeforeUnmount(() => {
  if (batchTimer) clearTimeout(batchTimer)
  batchQueue = []
  if (listGesture) listGesture.cancel()
  exportCancelled = true
  for (const asset of assets.value) URL.revokeObjectURL(asset.thumbUrl)
  if (lastExport.value?.url) URL.revokeObjectURL(lastExport.value.url)
})
</script>

<style scoped>
.image-to-pdf {
  max-width: 1200px;
  margin: 0 auto;
}

.card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-weight: 600;
}

.uploader {
  width: 100%;
}

.work-area {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 20px;
  align-items: start;
}

.work-area.is-locked .stage,
.work-area.is-locked .controls {
  pointer-events: none;
}

.stage {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.mode-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.meta-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}

.meta-text {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.state-box {
  min-height: 280px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  color: var(--el-text-color-regular);
  background: var(--stage-bg);
  border-radius: 6px;
}

.state-box p {
  margin: 0;
}

.list-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.page-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.page-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px;
  background: var(--panel-bg);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  transition: border-color 0.15s ease, opacity 0.15s ease;
}

.page-row.is-dragging {
  opacity: 0.45;
}

.page-row.is-drop-target {
  border-color: var(--el-color-primary);
  box-shadow: 0 0 0 1px var(--el-color-primary);
}

.row-no {
  flex-shrink: 0;
  width: 20px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  text-align: center;
}

.drag-handle {
  flex-shrink: 0;
  padding: 6px 2px;
  font-size: 13px;
  letter-spacing: -2px;
  color: var(--el-text-color-placeholder);
  cursor: grab;
  user-select: none;
  touch-action: none;
}

.drag-handle:active {
  cursor: grabbing;
}

.mini-slot {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 112px;
  height: 76px;
  overflow: hidden;
  background: var(--stage-bg);
  border-radius: 4px;
}

.mini-page {
  position: relative;
  flex-shrink: 0;
  overflow: hidden;
  box-shadow: 0 0 0 1px var(--el-border-color-lighter);
}

.mini-clip {
  position: absolute;
  overflow: hidden;
}

.mini-clip img {
  position: absolute;
  display: block;
  max-width: none;
  pointer-events: none;
}

.row-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.row-name {
  overflow: hidden;
  font-size: 13px;
  color: var(--el-text-color-primary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.row-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.row-ops {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  gap: 2px;
}

.row-ops .el-button {
  margin-left: 0;
}

.controls {
  min-width: 0;
}

.panel-divider {
  height: 1px;
  margin: 16px 0;
  background: var(--el-border-color-lighter);
}

.panel-title {
  margin-bottom: 8px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
}

.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}

.panel-head .panel-title {
  margin-bottom: 0;
}

.panel-sub {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.panel-tip {
  margin: 0 0 10px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.selected-name {
  margin: 0 0 8px;
  overflow: hidden;
  font-size: 12px;
  color: var(--el-text-color-secondary);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.hint {
  width: 100%;
  margin-top: 4px;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.full {
  width: 100%;
}

.size-row {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.size-row .flex-num {
  flex: 1;
  width: 0;
  min-width: 0;
}

.unit {
  flex-shrink: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.num-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.num-row :deep(.el-input-number) {
  width: 140px;
}

.color-text {
  margin-left: 8px;
  font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.compact-form .el-form-item {
  margin-bottom: 12px;
}

.rot-row,
.z-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  width: 100%;
}

.rot-row .el-button,
.z-row .el-button {
  margin-left: 0;
}

.rot-row :deep(.el-input-number) {
  width: 96px;
}

.inspector-actions {
  margin-top: 4px;
}

.regen-btn {
  width: 100%;
}

.footer-area {
  display: flex;
  flex-direction: column;
  gap: 8px;
  max-width: 1200px;
  margin: 16px auto 0;
}

.actions {
  display: flex;
  justify-content: center;
  gap: 12px;
}

.export-progress {
  padding: 10px 14px;
  background: var(--panel-bg);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}

.progress-head {
  display: flex;
  justify-content: space-between;
  margin-bottom: 6px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.export-result {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 4px 10px;
  padding: 8px 12px;
  font-size: 12px;
  color: var(--el-text-color-regular);
  background: var(--panel-bg);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}

.export-result.is-stale {
  color: var(--el-text-color-secondary);
}

.result-text {
  line-height: 1.6;
  word-break: break-all;
}

.stale-tip {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-warning);
  text-align: center;
}

@media (max-width: 860px) {
  .work-area {
    grid-template-columns: 1fr;
  }
}
</style>
