// 分享穿搭卡片：把冷启动公式方案绘制成一张竖屏图片。
// 只画公式文案与规则，不出现 mock 商品、价格、购物链接；中文走系统字体栈，不引外部字体文件。
import type { FormulaOutfit, FormulaPiece, Slot } from './recommend'
import { illustrationFor } from './illustrations'

const CARD_WIDTH = 1080
const CARD_HEIGHT = 1440
/** 系统字体栈：按平台回退，避免缺字 / 乱码 */
const FONT_STACK =
  '"PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Noto Sans CJK SC", "Source Han Sans SC", sans-serif'

const SLOT_LABEL: Record<FormulaPiece['slot'], string> = {
  TOP: '上装',
  BOTTOM: '下装',
  OUTER: '外套',
  SHOES: '鞋履',
  ACCESSORY: '配饰',
}

/** 人偶槽位占位区域（viewBox 0 0 200 340，与 MannequinView 一致） */
const MANNEQUIN_AREA: Record<Slot, { x: number; y: number; w: number; h: number; fill: string }> = {
  TOP: { x: 70, y: 64, w: 60, h: 86, fill: 'rgba(219, 234, 254, 0.85)' },
  BOTTOM: { x: 76, y: 148, w: 48, h: 96, fill: 'rgba(231, 216, 196, 0.85)' },
  OUTER: { x: 66, y: 62, w: 68, h: 94, fill: 'rgba(229, 231, 235, 0.9)' },
  SHOES: { x: 72, y: 244, w: 56, h: 16, fill: 'rgba(156, 163, 175, 0.85)' },
  ACCESSORY: { x: 68, y: 60, w: 64, h: 88, fill: 'rgba(243, 244, 246, 0.6)' },
}

/** 同源插画加载缓存；加载失败记 null，回退色块 */
const imageCache = new Map<string, HTMLImageElement | null>()

function loadImage(src: string): Promise<HTMLImageElement | null> {
  const cached = imageCache.get(src)
  if (cached !== undefined) return Promise.resolve(cached)
  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
  void promise.then((img) => imageCache.set(src, img))
  return promise
}

/** 图片在槽位矩形内等比 contain 居中绘制 */
function drawImageContain(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const ratio = img.width / img.height
  const boxRatio = w / h
  let dw = w
  let dh = h
  if (ratio > boxRatio) {
    dh = w / ratio
  } else {
    dw = h * ratio
  }
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}

/** 在卡片右侧画中性人偶轮廓 + 公式槽位色块与插画图层；纯 canvas 本地绘制 */
async function drawMannequin(
  ctx: CanvasRenderingContext2D,
  outfit: FormulaOutfit,
  originX: number,
  originY: number,
  scale: number,
) {
  ctx.save()
  ctx.translate(originX, originY)
  ctx.scale(scale, scale)
  ctx.lineWidth = 1.5
  ctx.strokeStyle = '#9CA3AF'
  ctx.fillStyle = '#E5E7EB'

  // 中性轮廓
  ctx.beginPath()
  ctx.arc(100, 38, 19, 0, Math.PI * 2)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 94, 55, 12, 9, 2)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 72, 66, 56, 84, 10)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 56, 70, 16, 76, 8)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 128, 70, 16, 76, 8)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 80, 150, 18, 92, 8)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 102, 150, 18, 92, 8)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 76, 246, 22, 12, 4)
  ctx.fill()
  ctx.stroke()
  roundRect(ctx, 102, 246, 22, 12, 4)
  ctx.fill()
  ctx.stroke()

  // 衣物分层：下装 → 上装 → 外套 → 配饰 → 鞋；色块兜底，插画叠加
  const bySlot = new Map(outfit.pieces.map((p) => [p.slot, p]))
  const order: Slot[] = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']
  for (const slot of order) {
    if (!bySlot.has(slot)) continue
    const a = MANNEQUIN_AREA[slot]
    ctx.fillStyle = a.fill
    roundRect(ctx, a.x, a.y, a.w, a.h, 8)
    ctx.fill()
    const src = illustrationFor(outfit.band, slot)
    if (src) {
      const img = await loadImage(src)
      if (img) drawImageContain(ctx, img, a.x, a.y, a.w, a.h)
    }
  }
  ctx.restore()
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

async function drawCard(ctx: CanvasRenderingContext2D, outfit: FormulaOutfit) {
  // 背景：与首页天气卡一致的靛蓝 → 天蓝渐变
  const grad = ctx.createLinearGradient(0, 0, 0, CARD_HEIGHT)
  grad.addColorStop(0, '#6366f1')
  grad.addColorStop(1, '#38bdf8')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)

  ctx.textBaseline = 'alphabetic'

  // 右上角小字应用名（角落）
  ctx.textAlign = 'right'
  ctx.fillStyle = 'rgba(255,255,255,0.75)'
  ctx.font = `400 28px ${FONT_STACK}`
  ctx.fillText('穿搭助手', CARD_WIDTH - 70, 96)

  // 天气一行（大标题）
  ctx.textAlign = 'left'
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 54px ${FONT_STACK}`
  ctx.fillText(outfit.weatherLine, 70, 216)

  // 温度档胶囊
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
  const panelH = 780
  roundRect(ctx, panelX, panelY, panelW, panelH, 36)
  ctx.fillStyle = '#ffffff'
  ctx.fill()

  ctx.fillStyle = '#1f2937'
  ctx.font = `700 38px ${FONT_STACK}`
  ctx.fillText('今日照穿', panelX + 50, panelY + 84)

  // 品类公式条目
  let y = panelY + 176
  outfit.pieces.forEach((piece, index) => {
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
  })

  // 右侧人偶叠穿（文字公式条目保留在左列）
  await drawMannequin(ctx, outfit, panelX + panelW - 250, panelY + 120, 1.0)

  // 底部规则条（面板内）
  const ruleY = panelY + panelH - 96
  ctx.fillStyle = '#4f46e5'
  ctx.fillRect(panelX + 50, ruleY - 34, 6, 56)
  ctx.fillStyle = '#4338ca'
  ctx.font = `500 30px ${FONT_STACK}`
  const ruleLines = wrapText(ctx, outfit.rule, panelW - 150)
  ruleLines.forEach((line, i) => {
    ctx.fillText(line, panelX + 76, ruleY + i * 40)
  })

  // 左下角角落小字应用名
  ctx.textAlign = 'left'
  ctx.fillStyle = 'rgba(255,255,255,0.7)'
  ctx.font = `400 26px ${FONT_STACK}`
  ctx.fillText('穿搭助手', 70, CARD_HEIGHT - 70)
}

/** 渲染公式卡片为 PNG Blob；画布不可用或编码失败时抛错 */
export async function renderShareCard(outfit: FormulaOutfit): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = CARD_WIDTH
  canvas.height = CARD_HEIGHT
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('canvas unavailable')
  await drawCard(ctx, outfit)
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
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
