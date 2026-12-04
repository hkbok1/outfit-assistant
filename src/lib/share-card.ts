// 分享穿搭卡片：把冷启动公式方案绘制成一张竖屏图片。
// 只画公式文案与规则，不出现 mock 商品、价格、购物链接；中文走系统字体栈，不引外部字体文件。
import { bandImageSrc, ILLUS_BASE, outfitImageSrc } from './illustrations'
import type { FormulaOutfit, FormulaPiece, Slot } from './recommend'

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

/** 人偶在分享图上的显示边长（px）；内部按 512 坐标系缩放 */
const FIGURE_SIZE = 180

/** 分层色块兜底态自己的坐标：只用于 canvas 色块，不参与任何 PNG 叠穿/合成 */
const FALLBACK_SLOT_RECTS: Record<Slot, { x: number; y: number; w: number; h: number }> = {
  TOP: { x: 190, y: 127, w: 132, h: 110 },
  BOTTOM: { x: 206, y: 246, w: 100, h: 186 },
  OUTER: { x: 176, y: 128, w: 160, h: 162 },
  SHOES: { x: 198, y: 432, w: 116, h: 54 },
  ACCESSORY: { x: 216, y: 152, w: 80, h: 76 },
}

/** 分层色块兜底态填充色 */
const SLOT_FILL: Record<Slot, string> = {
  TOP: 'rgba(219, 234, 254, 0.85)',
  BOTTOM: 'rgba(231, 216, 196, 0.85)',
  OUTER: 'rgba(229, 231, 235, 0.9)',
  SHOES: 'rgba(156, 163, 175, 0.85)',
  ACCESSORY: 'rgba(243, 244, 246, 0.6)',
}

/** 同源静态图加载；失败 reject，调用方回退不画底图、保留色块 */
function loadLocalImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`load ${src} failed`))
    img.src = src
  })
}

/** 在卡片右侧画 5 头身素体底图 + 公式槽位色块；纯 canvas 本地绘制 */
async function drawMannequin(
  ctx: CanvasRenderingContext2D,
  outfit: FormulaOutfit,
  originX: number,
  originY: number,
) {
  ctx.save()
  ctx.translate(originX, originY)
  ctx.scale(FIGURE_SIZE / 512, FIGURE_SIZE / 512)

  // 优先场景整套图，缺失回落默认档整套图；再失败回退素体底图 + 槽位色块，不阻断出图
  let assembled: HTMLImageElement | null = null
  try {
    assembled = await loadLocalImage(outfitImageSrc(outfit.band, outfit.sceneKey))
  } catch {
    assembled = null
  }
  if (!assembled) {
    try {
      assembled = await loadLocalImage(bandImageSrc(outfit.band))
    } catch {
      assembled = null
    }
  }
  if (assembled) {
    ctx.drawImage(assembled, 0, 0, 512, 512)
    ctx.restore()
    return
  }

  try {
    const img = await loadLocalImage(`${ILLUS_BASE}/mannequin-base-female.png`)
    ctx.drawImage(img, 0, 0, 512, 512)
  } catch {
    // 底图缺失：保留槽位色块，不抛错
  }

  // 衣物分层：下装 → 上装 → 外套 → 配饰 → 鞋；色块占位兜底（插画整套图接入后覆盖此层）
  const bySlot = new Map(
    outfit.pieces.filter((p) => p.label !== '无').map((p) => [p.slot, p]),
  )
  const order: Slot[] = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']
  for (const slot of order) {
    if (!bySlot.has(slot)) continue
    const a = FALLBACK_SLOT_RECTS[slot]
    ctx.fillStyle = SLOT_FILL[slot]
    roundRect(ctx, a.x, a.y, a.w, a.h, 8)
    ctx.fill()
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
  await drawMannequin(ctx, outfit, panelX + panelW - FIGURE_SIZE - 20, panelY + 120)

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
