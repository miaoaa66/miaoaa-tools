<template>
  <div class="pdf-to-image">
    <el-card>
      <template #header>
        <div class="card-header">
          <span>PDF 转图片</span>
          <el-button v-if="fileName" link type="primary" @click="reset">
            重置
          </el-button>
        </div>
      </template>

      <el-upload v-if="!fileName" drag accept=".pdf,application/pdf" :auto-upload="false" :show-file-list="false"
        :on-change="onFileChange" class="uploader">
        <el-icon class="el-icon--upload">
          <UploadFilled />
        </el-icon>
        <div class="el-upload__text">
          拖拽 PDF 到此处，或 <em>点击上传</em>
        </div>
        <template #tip>
          <div class="el-upload__tip">仅支持 .pdf；纯本地渲染，文件不会上传</div>
        </template>
      </el-upload>

      <div v-else class="work-area" :class="{ 'is-plain': needPassword }">
        <section class="stage">
          <div class="file-bar">
            <span class="file-name" :title="fileName">{{ fileName }}</span>
            <span class="file-meta">
              {{ formatSize(fileSize) }}
              <template v-if="numPages"> · {{ numPages }} 页 · {{ pageWidth }}×{{ pageHeight }} pt</template>
            </span>
          </div>

          <el-form v-if="needPassword" class="pwd-form" @submit.prevent="submitPassword">
            <p class="pwd-tip">该 PDF 已加密，请输入打开密码</p>
            <el-form-item :error="passwordError">
              <el-input v-model="passwordInput" type="password" show-password placeholder="PDF 打开密码" :disabled="loading"
                @keyup.enter="submitPassword" />
            </el-form-item>
            <el-button type="primary" :loading="loading" @click="submitPassword">解锁</el-button>
          </el-form>

          <template v-else>
            <div v-if="loading" class="state-box">
              <el-icon class="is-loading" :size="28">
                <Loading />
              </el-icon>
              <p>正在解析 PDF{{ parsePercent ? ` ${parsePercent}%` : '...' }}</p>
            </div>

            <div v-else-if="converting" class="state-box">
              <el-progress type="circle" :percentage="percent" :width="96" />
              <p>{{ progressText }}</p>
              <el-button size="small" @click="cancel">取消</el-button>
            </div>

            <div v-else-if="!results.length" class="thumb-box">
              <el-image v-if="thumbUrl" :src="thumbUrl" fit="contain" class="thumb" />
              <el-empty v-else description="暂无预览" :image-size="80" />
              <p class="thumb-tip">首页预览，实际输出按右侧清晰度渲染</p>
            </div>

            <template v-else>
              <p v-if="stale" class="stale-tip">参数已修改，当前结果为旧参数生成</p>
              <div ref="gridRef" class="result-grid">
                <div v-for="(item, i) in previewResults" :key="item.page" class="result-card">
                  <el-image :src="item.url" fit="contain" class="result-img" lazy :preview-src-list="previewUrls"
                    :initial-index="i" preview-teleported hide-on-click-modal />
                  <div class="result-info">
                    <span>第 {{ item.page }} 页</span>
                    <span>{{ formatSize(item.size) }}</span>
                    <el-button link type="primary" size="small" @click="downloadOne(item)">下载</el-button>
                  </div>
                </div>
              </div>
              <div v-if="results.length > MAX_PREVIEW" class="more-bar">
                <span class="more-tip">{{ moreTipText }}</span>
                <el-button v-if="!showAll" type="primary" plain size="small" @click="toggleShowAll">
                  查看全部 {{ results.length }} 页
                </el-button>
                <el-button v-else size="small" @click="toggleShowAll">收起</el-button>
              </div>
              <p class="elapsed-tip">
                耗时 {{ elapsedText }} · 合计 {{ formatSize(totalSize) }}
              </p>
            </template>
          </template>
        </section>

        <aside v-if="!needPassword" class="controls">
          <el-form label-position="top" :disabled="converting">
            <el-form-item label="页码范围">
              <el-radio-group v-model="rangeMode">
                <el-radio-button value="all">全部</el-radio-button>
                <el-radio-button value="custom">自定义</el-radio-button>
              </el-radio-group>
              <el-input v-if="rangeMode === 'custom'" v-model="rangeText" class="range-input" placeholder="例如 1-5,8"
                clearable />
              <div class="hint" :class="{ 'is-error': rangeError }">{{ rangeError || rangeHint }}</div>
            </el-form-item>

            <el-form-item label="清晰度">
              <el-select v-model="dpiPreset" class="full">
                <el-option label="96 DPI · 快速预览" :value="96" />
                <el-option label="150 DPI · 推荐" :value="150" />
                <el-option label="300 DPI · 印刷级" :value="300" />
                <el-option label="自定义倍率" value="custom" />
              </el-select>
              <el-slider v-if="dpiPreset === 'custom'" v-model="customScale" :min="0.2" :max="8" :step="0.1" show-input
                :show-input-controls="false" />
              <div class="hint">{{ outputSizeText }}</div>
            </el-form-item>

            <el-form-item label="输出格式">
              <el-radio-group v-model="format">
                <el-radio-button value="png">PNG</el-radio-button>
                <el-radio-button value="jpeg">JPG</el-radio-button>
                <el-radio-button value="webp">WebP</el-radio-button>
              </el-radio-group>
            </el-form-item>

            <el-form-item v-if="format !== 'png'" label="质量">
              <el-slider v-model="quality" :min="0.3" :max="1" :step="0.01" show-input :show-input-controls="false" />
            </el-form-item>

            <el-form-item label="背景">
              <el-radio-group v-model="backgroundModel" :disabled="format === 'jpeg'">
                <el-radio-button :value="false">白底</el-radio-button>
                <el-radio-button :value="true">透明</el-radio-button>
              </el-radio-group>
              <div v-if="format === 'jpeg'" class="hint">JPG 不支持透明通道，已按白底输出</div>
            </el-form-item>

            <el-form-item label="下载方式">
              <el-radio-group v-model="downloadModeModel" :disabled="selectedPages.length === 1">
                <el-radio-button :value="true">打包 ZIP</el-radio-button>
                <el-radio-button :value="false">逐张下载</el-radio-button>
              </el-radio-group>
              <div v-if="selectedPages.length === 1" class="hint">只有 1 页，直接下载图片</div>
            </el-form-item>

            <p class="note">
              PNG 无损、体积大，适合文字与截图；JPG / WebP 体积小，适合照片类扫描件。透明背景仅在 PDF 未绘制底色时生效。
            </p>
          </el-form>
        </aside>
      </div>
    </el-card>

    <div v-if="fileName && !needPassword" class="actions">
      <el-button v-if="!converting" type="primary" :disabled="!pdfDoc || loading" @click="convert">
        {{ results.length ? '重新转换' : '开始转换' }}
      </el-button>
      <el-button v-else type="danger" plain @click="cancel">取消转换</el-button>
      <el-button v-if="results.length && !converting" type="success" @click="handleDownload">
        {{ downloadLabel }}
      </el-button>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Zip, ZipPassThrough } from 'fflate'
import {
  MIME,
  EXT,
  formatSize,
  dpiToScale,
  parsePageRange,
  formatPageList,
  sanitizeBaseName,
  buildPageName,
} from './pdfUtils'

// 单页像素上限：Chromium 画布面积约 2.68 亿像素，40M 留足渲染中间缓冲余量
const MAX_PIXELS_PER_PAGE = 40e6
// 单次任务的总像素预算，超过需二次确认
const WARN_TOTAL_PIXELS = 3e8
// 结果网格最多渲染的缩略图数量
const MAX_PREVIEW = 12
// 超过该体积的 ZIP 在 VSCode 内走 base64 桥接会出现明显内存压力
const BIG_ZIP_BYTES = 200 * 1024 * 1024

/**
 * pdf.js 的 worker 与字体/CMap/wasm 资源都由 public/pdfjs/ 提供。
 * base 为 './' 时构建产物使用相对路径，四个宿主协议（http / chrome-extension /
 * file / vscode-cdn）下 document.baseURI 都能解析到 index.html 所在目录。
 *
 * 关于「两份 PDF 产物」：assets/pdf.min-*.js（约 460KB）是主线程 API 模块，
 * public/pdfjs/pdf.worker.min.js（约 1.25MB）是解析 worker，pdf.js 的架构要求两者
 * 同时存在——解析与渲染在 worker 中执行，主线程只保留 API 与 canvas 绘制，二者代码
 * 互不重复。两者均为按需加载：只有进入本页面才会请求，不计入首屏体积。
 */
let assetBase = ''
function pdfjsBase() {
  if (!assetBase) assetBase = new URL(import.meta.env.BASE_URL, document.baseURI).href
  return assetBase + 'pdfjs/'
}

let pdfjsPromise = null
function loadPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist/legacy/build/pdf.min.mjs')
      .then((mod) => {
        mod.GlobalWorkerOptions.workerSrc = pdfjsBase() + 'pdf.worker.min.js'
        return mod
      })
      .catch((err) => {
        pdfjsPromise = null
        throw err
      })
  }
  return pdfjsPromise
}

// ---------- 文件与文档 ----------
const fileName = ref('')
const fileSize = ref(0)
const pdfBytes = shallowRef(null)
const pdfDoc = shallowRef(null)
const loadingTask = shallowRef(null)
const numPages = ref(0)
const pageWidth = ref(0)
const pageHeight = ref(0)
const thumbUrl = ref('')
const loading = ref(false)
const parsePercent = ref(0)
const needPassword = ref(false)
const passwordInput = ref('')
const passwordError = ref('')

// ---------- 参数 ----------
const rangeMode = ref('all')
const rangeText = ref('')
const dpiPreset = ref(150)
const customScale = ref(2)
const format = ref('png')
const quality = ref(0.92)
const transparent = ref(false)
const zipOutput = ref(true)

// ---------- 结果与进度 ----------
const results = shallowRef([])
const converting = ref(false)
const cancelled = ref(false)
const stale = ref(false)
// 多页结果默认只渲染前 MAX_PREVIEW 张缩略图，展开后显示全部
const showAll = ref(false)
const gridRef = ref(null)
const progress = ref({ current: 0, total: 0, stage: '' })
const currentRenderTask = shallowRef(null)
const zipUrl = ref('')
const zipSize = ref(0)
const elapsedMs = ref(0)

// ---------- 派生状态 ----------
const allPages = computed(() => Array.from({ length: numPages.value }, (_, i) => i + 1))

const selectedPages = computed(() => {
  if (rangeMode.value === 'all') return allPages.value
  try {
    return parsePageRange(rangeText.value, numPages.value)
  } catch {
    return []
  }
})

const rangeError = computed(() => {
  if (rangeMode.value !== 'custom' || !numPages.value) return ''
  try {
    parsePageRange(rangeText.value, numPages.value)
    return ''
  } catch (err) {
    return err.message
  }
})

const rangeHint = computed(() => {
  if (!numPages.value) return ''
  if (rangeMode.value === 'all') return `共 ${numPages.value} 页，全部导出`
  if (rangeError.value) return ''
  return `将导出 ${selectedPages.value.length} 页：${formatPageList(selectedPages.value)}`
})

const scaleValue = computed(() => dpiToScale(dpiPreset.value, customScale.value))

const outputSizeText = computed(() => {
  if (!pageWidth.value || !pageHeight.value) return ''
  const w = Math.round(pageWidth.value * scaleValue.value)
  const h = Math.round(pageHeight.value * scaleValue.value)
  return `单页约 ${w}×${h} px`
})

const useTransparent = computed(() => transparent.value && format.value !== 'jpeg')

/**
 * 单选按钮在禁用态下展示「实际生效」的值：JPG 强制白底、单页直接下载图片。
 * 只影响展示，用户原本的偏好仍保存在 transparent / zipOutput 里，
 * 条件恢复（切回 PNG、页码变多）后自动回到原选择。
 */
const backgroundModel = computed({
  get: () => (format.value === 'jpeg' ? false : transparent.value),
  set: (val) => {
    transparent.value = val
  },
})

const downloadModeModel = computed({
  get: () => (selectedPages.value.length === 1 ? false : zipOutput.value),
  set: (val) => {
    zipOutput.value = val
  },
})

const percent = computed(() => {
  if (progress.value.stage === 'zip') return 100
  const { current, total } = progress.value
  if (!total) return 0
  return Math.min(100, Math.round((current / total) * 100))
})

const progressText = computed(() => {
  if (progress.value.stage === 'zip') return `正在打包 ZIP（${results.value.length} 页）`
  return `正在渲染 ${progress.value.current}/${progress.value.total} 页`
})

const previewResults = computed(() => (showAll.value ? results.value : results.value.slice(0, MAX_PREVIEW)))
// 大图预览始终使用完整结果，展开前点击缩略图也能左右翻完全部页面
const previewUrls = computed(() => results.value.map((r) => r.url))

const moreTipText = computed(() => {
  const total = results.value.length
  return showAll.value
    ? `共 ${total} 页，已全部显示`
    : `共 ${total} 页，仅预览前 ${MAX_PREVIEW} 页`
})

function toggleShowAll() {
  const collapsing = showAll.value
  showAll.value = !showAll.value
  // 收起后页面高度骤降，回到网格顶部避免视口停在空白处
  if (collapsing) {
    requestAnimationFrame(() => gridRef.value?.scrollIntoView({ block: 'start' }))
  }
}

const totalSize = computed(() => results.value.reduce((sum, r) => sum + r.size, 0))

const elapsedText = computed(() => {
  if (!elapsedMs.value) return '—'
  return elapsedMs.value < 100 ? '<0.1 秒' : `${(elapsedMs.value / 1000).toFixed(1)} 秒`
})

const downloadLabel = computed(() => {
  const n = results.value.length
  if (!n) return ''
  if (n === 1) return '下载图片'
  return zipOutput.value ? `下载 ZIP（${n} 页）` : `下载全部（${n} 张）`
})

// 参数变动后标记结果过期，避免误以为旧结果对应当前设置
watch([format, quality, dpiPreset, customScale, transparent, rangeMode, rangeText], () => {
  if (results.value.length && !converting.value) stale.value = true
})

// ---------- 通用工具 ----------
const nextTick0 = () => new Promise((resolve) => setTimeout(resolve, 0))

function explainError(err) {
  const msg = err?.message || '未知错误'
  if (err?.name === 'PasswordException') return 'PDF 已加密，请输入密码'
  if (err?.name === 'InvalidPDFException') return '文件不是有效的 PDF'
  if (err?.name === 'MissingPDFException') return 'PDF 内容为空或已损坏'
  if (/fake worker|worker/i.test(msg)) {
    return '渲染线程加载失败，当前运行环境可能限制本地 Worker，请改用浏览器或 VSCode 打开'
  }
  return msg
}

function canvasToBlob(canvas, type, q) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) return reject(new Error('导出图片失败（toBlob 返回空）'))
        // 防御不支持的编码类型被静默回退为 PNG，产出挂错扩展名的假文件
        // （例如部分浏览器请求 WebP 会拿到 PNG）
        if (blob.type && type && blob.type !== type) {
          return reject(new Error(`当前环境不支持 ${type} 编码（实际返回 ${blob.type}），请更换输出格式`))
        }
        resolve(blob)
      },
      type,
      type === 'image/png' ? undefined : q,
    )
  })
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

function revokeThumb() {
  if (thumbUrl.value) URL.revokeObjectURL(thumbUrl.value)
  thumbUrl.value = ''
}

function revokeZip() {
  if (zipUrl.value) URL.revokeObjectURL(zipUrl.value)
  zipUrl.value = ''
  zipSize.value = 0
}

function clearResults() {
  results.value.forEach((r) => URL.revokeObjectURL(r.url))
  results.value = []
  elapsedMs.value = 0
  revokeZip()
}

// ---------- 文档生命周期 ----------
async function destroyDoc() {
  currentRenderTask.value?.cancel()
  currentRenderTask.value = null
  const task = loadingTask.value
  loadingTask.value = null
  pdfDoc.value = null
  if (task) {
    try {
      await task.destroy()
    } catch {
      // 已销毁或尚未就绪，忽略
    }
  }
}

async function reset() {
  cancelled.value = true
  await destroyDoc()
  clearResults()
  revokeThumb()
  fileName.value = ''
  fileSize.value = 0
  pdfBytes.value = null
  numPages.value = 0
  pageWidth.value = 0
  pageHeight.value = 0
  loading.value = false
  parsePercent.value = 0
  needPassword.value = false
  passwordInput.value = ''
  passwordError.value = ''
  rangeMode.value = 'all'
  rangeText.value = ''
  dpiPreset.value = 150
  customScale.value = 2
  format.value = 'png'
  quality.value = 0.92
  transparent.value = false
  zipOutput.value = true
  converting.value = false
  stale.value = false
  // 换文件/重置时回到默认折叠态；重新转换则沿用用户上次的展开选择
  showAll.value = false
  progress.value = { current: 0, total: 0, stage: '' }
  cancelled.value = false
}

async function renderThumbnail(doc) {
  const page = await doc.getPage(1)
  try {
    const base = page.getViewport({ scale: 1 })
    const scale = base.width > 0 ? Math.min(2, 480 / base.width) : 1
    const viewport = page.getViewport({ scale })
    const canvas = document.createElement('canvas')
    canvas.width = Math.ceil(viewport.width)
    canvas.height = Math.ceil(viewport.height)
    await page.render({
      canvasContext: canvas.getContext('2d'),
      viewport,
      background: '#ffffff',
    }).promise
    const blob = await canvasToBlob(canvas, 'image/png')
    canvas.width = 0
    canvas.height = 0
    revokeThumb()
    thumbUrl.value = URL.createObjectURL(blob)
  } finally {
    page.cleanup()
  }
}

async function openDocument(password = '') {
  if (!pdfBytes.value) return
  loading.value = true
  parsePercent.value = 0
  passwordError.value = ''
  try {
    await destroyDoc()
    const pdfjsLib = await loadPdfjs()
    const base = pdfjsBase()
    const task = pdfjsLib.getDocument({
      // pdf.js 会把传入的 buffer transfer 给 worker 并 detach，必须每次传新副本
      data: pdfBytes.value.slice(),
      cMapUrl: base + 'cmaps/',
      cMapPacked: true,
      standardFontDataUrl: base + 'standard_fonts/',
      wasmUrl: base + 'wasm/',
      iccUrl: base + 'iccs/',
      // 渲染为位图时不需要 FontFace，且 VSCode Webview 的 font-src 不含 blob:
      disableFontFace: true,
      // VSCode Webview 的 script-src 不含 unsafe-eval
      isEvalSupported: false,
      useSystemFonts: false,
      password: password || undefined,
    })
    loadingTask.value = task
    task.onProgress = ({ loaded, total }) => {
      if (total) parsePercent.value = Math.min(99, Math.round((loaded / total) * 100))
    }
    const doc = await task.promise
    pdfDoc.value = doc
    numPages.value = doc.numPages

    const page = await doc.getPage(1)
    const viewport = page.getViewport({ scale: 1 })
    pageWidth.value = Math.round(viewport.width)
    pageHeight.value = Math.round(viewport.height)
    page.cleanup()

    needPassword.value = false
    passwordInput.value = ''
    await renderThumbnail(doc)
  } catch (err) {
    if (err?.name === 'PasswordException') {
      needPassword.value = true
      passwordError.value = err.code === 2 ? '密码不正确，请重试' : ''
      return
    }
    ElMessage.error('解析失败：' + explainError(err))
    await reset()
  } finally {
    loading.value = false
  }
}

async function pickFile(file) {
  if (!file) return
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
  if (!isPdf) {
    ElMessage.error('仅支持 PDF 文件')
    return
  }
  if (!file.size) {
    ElMessage.error('文件内容为空')
    return
  }
  if (file.size > 100 * 1024 * 1024) {
    ElMessage.warning('文件超过 100MB，解析与转换可能较慢')
  }

  await reset()
  fileName.value = file.name
  fileSize.value = file.size
  try {
    pdfBytes.value = new Uint8Array(await file.arrayBuffer())
  } catch (err) {
    ElMessage.error('读取文件失败：' + (err?.message || '未知错误'))
    await reset()
    return
  }
  await openDocument()
}

function onFileChange(uploadFile) {
  pickFile(uploadFile?.raw ?? uploadFile)
}

function submitPassword() {
  if (!passwordInput.value) {
    passwordError.value = '请输入密码'
    return
  }
  openDocument(passwordInput.value)
}

// ---------- 转换 ----------
async function convert() {
  if (!pdfDoc.value || converting.value) return

  let pages
  try {
    pages = rangeMode.value === 'all'
      ? allPages.value
      : parsePageRange(rangeText.value, numPages.value)
  } catch (err) {
    ElMessage.error(err.message)
    return
  }
  if (!pages.length) {
    ElMessage.warning('没有可导出的页面')
    return
  }

  const scale = scaleValue.value
  const w = Math.round(pageWidth.value * scale)
  const h = Math.round(pageHeight.value * scale)
  const pagePixels = w * h
  if (pagePixels > MAX_PIXELS_PER_PAGE) {
    ElMessage.error(`当前清晰度下单页约 ${(pagePixels / 1e6).toFixed(1)}M 像素，超出上限，请降低清晰度`)
    return
  }

  const totalPixels = pagePixels * pages.length
  if (totalPixels > WARN_TOTAL_PIXELS) {
    const ok = await confirmBox(
      `共 ${pages.length} 页，预计总像素 ${(totalPixels / 1e8).toFixed(1)} 亿，转换耗时与内存占用较高。是否继续？`,
    )
    if (!ok) return
  } else if (pages.length > 50) {
    const ok = await confirmBox(`共 ${pages.length} 页，逐页渲染需要较长时间。是否继续？`)
    if (!ok) return
  }

  clearResults()
  stale.value = false
  converting.value = true
  cancelled.value = false
  progress.value = { current: 0, total: pages.length, stage: 'render' }
  const startedAt = performance.now()
  let failedPage = 0

  try {
    const mime = MIME[format.value]
    const ext = EXT[format.value]
    const background = useTransparent.value ? 'rgba(0,0,0,0)' : '#ffffff'
    const base = sanitizeBaseName(fileName.value)
    const pad = String(numPages.value).length

    for (let i = 0; i < pages.length; i++) {
      if (cancelled.value) break
      const pageNum = pages[i]
      failedPage = pageNum
      const page = await pdfDoc.value.getPage(pageNum)
      try {
        const viewport = page.getViewport({ scale })
        const cw = Math.ceil(viewport.width)
        const ch = Math.ceil(viewport.height)
        if (cw * ch > MAX_PIXELS_PER_PAGE) {
          throw new Error(`第 ${pageNum} 页渲染尺寸 ${cw}×${ch} 过大，请降低清晰度`)
        }
        const canvas = document.createElement('canvas')
        canvas.width = cw
        canvas.height = ch
        const ctx = canvas.getContext('2d')
        if (!ctx) throw new Error('无法创建画布上下文')

        const task = page.render({ canvasContext: ctx, viewport, background })
        currentRenderTask.value = task
        try {
          await task.promise
        } catch (err) {
          if (err?.name === 'RenderingCancelledException') {
            cancelled.value = true
            break
          }
          throw err
        } finally {
          currentRenderTask.value = null
        }

        const blob = await canvasToBlob(canvas, mime, quality.value)
        // 立即释放像素缓冲，避免多页叠加占用内存
        canvas.width = 0
        canvas.height = 0

        results.value = [
          ...results.value,
          {
            page: pageNum,
            name: buildPageName(base, pageNum, pad, ext),
            size: blob.size,
            blob,
            url: URL.createObjectURL(blob),
          },
        ]
        progress.value.current = i + 1
      } finally {
        page.cleanup()
      }
      await nextTick0()
    }

    if (cancelled.value) {
      ElMessage.info(`已取消，已完成的 ${results.value.length} 页保留`)
      return
    }

    if (results.value.length > 1 && zipOutput.value) {
      progress.value.stage = 'zip'
      await packZip()
    }
    elapsedMs.value = performance.now() - startedAt
    ElMessage.success(`转换完成，共 ${results.value.length} 页`)
  } catch (err) {
    ElMessage.error(`转换失败（第 ${failedPage} 页）：${explainError(err)}`)
  } finally {
    currentRenderTask.value = null
    converting.value = false
    progress.value.stage = ''
  }
}

function confirmBox(message) {
  return ElMessageBox.confirm(message, '确认转换', {
    type: 'warning',
    confirmButtonText: '继续',
    cancelButtonText: '取消',
  })
    .then(() => true)
    .catch(() => false)
}

function cancel() {
  cancelled.value = true
  currentRenderTask.value?.cancel()
}

async function packZip() {
  const chunks = []
  let zipError = null
  const zip = new Zip((err, dat) => {
    if (err) {
      zipError = err
      return
    }
    if (dat && dat.length) chunks.push(dat)
  })

  for (const item of results.value) {
    if (cancelled.value || zipError) break
    // 位图已是压缩格式，store 模式只做封装，避免无意义的 CPU 开销
    const entry = new ZipPassThrough(item.name)
    zip.add(entry)
    entry.push(new Uint8Array(await item.blob.arrayBuffer()), true)
    await nextTick0()
  }
  // 中途取消时直接丢弃半成品，避免产出缺页的压缩包
  if (cancelled.value) return
  zip.end()
  if (zipError) throw zipError

  const blob = new Blob(chunks, { type: 'application/zip' })
  revokeZip()
  zipUrl.value = URL.createObjectURL(blob)
  zipSize.value = blob.size
}

// ---------- 下载 ----------
function downloadOne(item) {
  if (!item) return
  downloadBlob(item.url, item.name)
}

async function downloadZip() {
  if (!results.value.length) return
  if (!zipUrl.value) {
    progress.value = { current: results.value.length, total: results.value.length, stage: 'zip' }
    try {
      await packZip()
    } catch (err) {
      ElMessage.error('打包失败：' + explainError(err))
      return
    } finally {
      progress.value.stage = ''
    }
  }
  if (zipSize.value > BIG_ZIP_BYTES) {
    ElMessage.warning('压缩包较大，在 VSCode 内下载可能较慢，建议降低清晰度或分批导出')
  }
  downloadBlob(zipUrl.value, `${sanitizeBaseName(fileName.value)}_images.zip`)
}

async function downloadAll() {
  if (results.value.length > 20) {
    const ok = await confirmBox(`将触发 ${results.value.length} 次下载，浏览器可能提示允许多文件下载。是否继续？`)
    if (!ok) return
  }
  for (let i = 0; i < results.value.length; i++) {
    downloadOne(results.value[i])
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
}

function handleDownload() {
  const n = results.value.length
  if (!n) return
  if (n === 1) {
    downloadOne(results.value[0])
    return
  }
  if (zipOutput.value) {
    downloadZip()
    return
  }
  downloadAll()
}

onBeforeUnmount(() => {
  cancelled.value = true
  destroyDoc()
  clearResults()
  revokeThumb()
})
</script>

<style scoped>
.pdf-to-image {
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

.work-area.is-plain {
  grid-template-columns: 1fr;
}

.stage {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.file-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 8px;
}

.file-name {
  font-weight: 600;
  color: var(--el-text-color-primary);
  word-break: break-all;
}

.file-meta {
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.state-box {
  min-height: 320px;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  background: var(--stage-bg);
  border-radius: 6px;
  color: var(--el-text-color-regular);
}

.thumb-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px;
  background: var(--stage-bg);
  border-radius: 6px;
}

.thumb {
  max-width: 100%;
  height: 360px;
}

.thumb-tip,
.more-tip,
.elapsed-tip {
  margin: 0;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.stale-tip {
  margin: 0;
  font-size: 12px;
  color: var(--el-color-warning);
}

.more-bar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.result-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: 12px;
}

.result-card {
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
  overflow: hidden;
  background: var(--panel-bg);
}

.result-img {
  display: block;
  width: 100%;
  height: 180px;
  background: var(--stage-bg);
}

.result-info {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  padding: 6px 8px;
  font-size: 12px;
  color: var(--el-text-color-secondary);
}

.pwd-form {
  max-width: 360px;
  margin: 24px auto 0;
  text-align: center;
}

.pwd-tip {
  margin-bottom: 12px;
  color: var(--el-text-color-regular);
}

.hint {
  width: 100%;
  font-size: 12px;
  line-height: 1.5;
  color: var(--el-text-color-secondary);
}

.hint.is-error {
  color: var(--el-color-danger);
}

.range-input {
  margin-top: 8px;
}

.full {
  width: 100%;
}

.note {
  margin: 8px 0 0;
  font-size: 12px;
  line-height: 1.6;
  color: var(--el-text-color-secondary);
}

.actions {
  margin-top: 16px;
  display: flex;
  justify-content: center;
  gap: 12px;
}

@media (max-width: 860px) {
  .work-area {
    grid-template-columns: 1fr;
  }
}
</style>
