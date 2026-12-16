// 分享穿搭卡片：把冷启动公式方案绘制成一张竖屏图片。
// 只画公式文案与规则，不出现 mock 商品、价格、购物链接；中文走系统字体栈，不引外部字体文件。
import { outfitImageSrc } from './illustrations'
import type { FormulaOutfit, Gender } from './recommend'
import { SLOT_LABEL } from './slots'

const CARD_WIDTH = 1080
const CARD_HEIGHT = 1440
/** 系统字体栈：按平台回退，避免缺字 / 乱码 */
const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif'

/** 人偶在分享图上的显示边长（px）；内部按 512 坐标系缩放 */
const FIGURE_SIZE = 180

/** 同源静态图加载；失败 reject，禁止保存色块图。成功结果按 src 缓存，同一会话二次分享不再重复解码 */
const imageCache = new Map<string, Promise<HTMLImageElement>>()

function loadLocalImage(src: string): Promise<HTMLImageElement> {
  const hit = imageCache.get(src)
  if (hit) return hit
  const pending = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`load ${src} failed`))
    img.src = src
  })
  imageCache.set(src, pending)
  // 失败不留在缓存里，下次点击还能重试
  pending.catch(() => imageCache.delete(src))
  return pending
}

/** 让出一帧：把一次长绘制拆成几段，生成过程中界面仍能响应 */
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve())
    else setTimeout(resolve, 0)
  })
}


/** 在卡片右侧画同一套选品对应的整套图；图片失败直接抛错，禁止色块落盘 */
async function drawMannequin(
  ctx: CanvasRenderingContext2D,
  outfit: FormulaOutfit,
  originX: number,
  originY: number,
  gender?: Gender,
) {
  ctx.save()
  ctx.translate(originX, originY)
  ctx.scale(FIGURE_SIZE / 512, FIGURE_SIZE / 512)

  try {
    const assembled = await loadLocalImage(outfitImageSrc(outfit.band, outfit.sceneKey, gender))
    ctx.drawImage(assembled, 0, 0, 512, 512)
  } finally {
    ctx.restore()
  }
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** 按最大宽度逐字折行（中文无空格），返回行数组 */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = []
  let current = ''
  for (const ch of text) {
    const test = current + ch
    if (current && ctx.measureText(test).width > maxWidth) {
      lines.push(current)
      current = ch
    } else {
      current = test
    }
  }
  if (current) lines.push(current)
  return lines
}

/** 截断到最大宽度（超出加省略号），用于分享卡底部真实数据一行 */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text
  let cut = text
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1)
  return `${cut}…`
}

async function drawCard(ctx: CanvasRenderingContext2D, outfit: FormulaOutfit, gender?: Gender, note?: string) {
  // 背景：与首页天气卡一致的靛蓝 → 天蓝渐变
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT)
  grad.addColorStop(0, '#6366f1')
  grad.addColorStop(1, '#38bdf8')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  // 底色先落地，再排最难光栅化的几行大字
  await yieldFrame()

  ctx.textBaseline = 'alphabetic'

  // 右上角小字应用名（角落）
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.font = `400 28px ${FONT_STACK}`
  ctx.fillText('穿搭助手 · hkb-outfit.surge.sh', CARD_WIDTH - 70, 96)

  // 天气一行（大标题）
  ctx.textAlign = 'left'
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 54px ${FONT_STACK}`
  ctx.fillText(outfit.weatherLine, 70, 216)
  await yieldFrame()

  // 温度档胶囊
  await yieldFrame()
  ctx.font = `500 30px ${FONT_STACK}`
  const tagText = outfit.bandLabel
  const tagW = ctx.measureText(tagText).width + 56
  roundRect(ctx, 70, 256, tagW, 64, 32)
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.fillText(tagText, 98, 299)

  // 中部白色面板
  const panelX = 70
  const panelY = 390
  const panelW = CARD_WIDTH - 140
  const panelH = 900
  roundRect(ctx, panelX, panelY, panelW, panelH, 36)
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  // 让出一帧再排文字：白面板先落地，长任务被拆开
  await yieldFrame()

  ctx.fillStyle = '#1f2937'
  ctx.font = `700 38px ${FONT_STACK}`
  ctx.fillText('今日照穿', panelX + 50, panelY + 84)

  // 品类公式条目
  let y = panelY + 176
  for (const [index, piece] of outfit.pieces.entries()) {
    // 逐条让帧：单条文字光栅化约 40ms，四条堆在一次任务里会明显卡一下
    await yieldFrame()
    const cx = panelX + 76
    // 序号圆
    ctx.beginPath()
    ctx.arc(cx, y - 10, 26, 0, Math.PI * 2)
    ctx.fillStyle = '#e0e7ff'
    ctx.fill()
    ctx.fillStyle = '#4f46e5'
    ctx.font = `600 28px ${FONT_STACK}`
    ctx.textAlign = 'center'
    ctx.fillText(String(index + 1), cx, y)
    ctx.textAlign = 'left'

    ctx.fillStyle = '#9ca3af'
    ctx.font = `400 26px ${FONT_STACK}`
    ctx.fillText(SLOT_LABEL[piece.slot], panelX + 120, y - 16)
    ctx.fillStyle = '#374151'
    ctx.font = `500 34px ${FONT_STACK}`
    ctx.fillText(piece.label, panelX + 120, y + 26)

    y += 132
  }

  // 右侧人偶叠穿（文字公式条目保留在左列）
  await yieldFrame()
  await drawMannequin(ctx, outfit, panelX + panelW - FIGURE_SIZE - 20, panelY + 120, gender)

  // 底部规则条（面板内）：先算行数再定起点，避免多行理由压穿面板
  await yieldFrame()
  ctx.font = `500 30px ${FONT_STACK}`
  let ruleLines = wrapText(ctx, outfit.rule, panelW - 150)
  const MAX_RULE_LINES = 4
  if (ruleLines.length > MAX_RULE_LINES) {
    ruleLines = ruleLines.slice(0, MAX_RULE_LINES)
    const last = ruleLines[MAX_RULE_LINES - 1]
    ruleLines[MAX_RULE_LINES - 1] = last.length > 1 ? `${last.slice(0, -1)}…` : last
  }
  const ruleY = panelY + panelH - 60 - (ruleLines.length - 1) * 40
  ctx.fillStyle = '#4f46e5'
  ctx.fillRect(panelX + 50, ruleY - 34, 6, 40 * ruleLines.length - 8)
  ctx.fillStyle = '#4338ca'
  ruleLines.forEach((line, i) => {
    ctx.fillText(line, panelX + 76, ruleY + i * 40)
  })

  // 左下角：真实数据一行（来自衣橱的件数 / 近 7 天记录套数）；没有数据时退回应用名
  ctx.textAlign = 'left'
  ctx.fillStyle = note ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.7)'
  ctx.font = `${note ? 500 : 400} 26px ${FONT_STACK}`
  const footerText = note || '穿搭助手 · hkb-outfit.surge.sh'
  ctx.fillText(fitText(ctx, footerText, CARD_WIDTH - 140), 70, CARD_HEIGHT - 70)
}

export interface ShareCardStats {
  /** 这套里来自用户衣橱的单品数；0 或未传表示纯天气公式卡 */
  fromWardrobe?: number
  /** 近 7 天 lookbook 已记录的套数（真实计数，0 不显示） */
  weekCount?: number
}

/** 分享卡底部那行真实数据：只写能核对的事实，不写百分比和夸张话术 */
export function shareStatNote(stats: ShareCardStats = {}): string {
  const bits: string[] = []
  bits.push(stats.fromWardrobe && stats.fromWardrobe > 0 ? `含 ${stats.fromWardrobe} 件你的衣橱单品` : '按今天天气给的搭配公式')
  if (stats.weekCount && stats.weekCount > 0) bits.push(`近 7 天已记录 ${stats.weekCount} 套`)
  return bits.join(' · ')
}

/** 主线程编码兜底：worker 不可用或浏览器不支持 OffscreenCanvas 时用 */
function encodeOnMainThread(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'))
}

/** 优先交给 worker 编码：PNG 编码实测 150-180ms，留在主线程就是一次卡顿 */
async function encodeOffMainThread(canvas: HTMLCanvasElement): Promise<Blob | null> {
  if (
    typeof Worker === 'undefined' ||
    typeof OffscreenCanvas === 'undefined' ||
    typeof createImageBitmap !== 'function'
  ) {
    return null
  }
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(canvas)
  } catch {
    return null
  }
  let worker: Worker
  try {
    worker = new Worker(new URL('./share-encode.worker.ts', import.meta.url), { type: 'module' })
  } catch {
    bitmap.close()
    return null
  }
  const blob = await new Promise<Blob | null>((resolve) => {
    // 8 秒兜底：worker 无响应就交回主线程，不让用户一直停在「生成中」
    const timer = setTimeout(() => resolve(null), 8000)
    worker.onmessage = (event: MessageEvent<{ blob: Blob | null }>) => {
      clearTimeout(timer)
      resolve(event.data?.blob ?? null)
    }
    worker.onerror = () => {
      clearTimeout(timer)
      resolve(null)
    }
    worker.postMessage({ bitmap, width: canvas.width, height: canvas.height }, [bitmap])
  })
  worker.terminate()
  return blob && blob.size > 0 ? blob : null
}

/** 渲染公式卡片为 PNG Blob；画布不可用或编码失败时抛错 */
export async function renderShareCard(outfit: FormulaOutfit, gender?: Gender, note?: string): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas unavailable')
  await drawCard(ctx, outfit, gender, note)
  const blob = (await encodeOffMainThread(canvas)) ?? (await encodeOnMainThread(canvas))
  if (!blob) throw new Error('render failed')
  return blob
}

/**
 * 保存卡片：优先走系统分享（移动端可存相册 / 转发），不支持则回退浏览器下载。
 * - 返回 'shared' 表示已调起系统分享；'downloaded' 表示走了下载链接。
 * - 用户取消系统分享会 reject AbortError，由调用方捕获。
 */
export async function saveShareCard(blob: Blob, filename: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, { type: 'image/png' })
  if (typeof navigator !== 'undefined' && navigator.canShare && navigator.canShare({ files: [file] })) {
    await navigator.share({ files: [file], title: '今日照穿' })
    return 'shared'
  }
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
  return 'downloaded'
}
