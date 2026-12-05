import type { ClothCategory, Pattern, Season, SizeParsed } from '../types/models'
import {
  ruleRecognize,
  CATEGORY_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  SEASON_OPTIONS,
  CATEGORY_RULES,
  categoryLabel,
  colorLabel,
  PATTERN_OPTIONS,
} from './tagging'
import { parseSizeLabel } from './size'
import { proxyBaseUrl, hasProxy } from './proxy-config'
import { fetchVisionWith429Retry } from '../../scripts/vision-retry.mjs'

// ---------- 适配器接口 ----------

export interface GarmentRecognition {
  /** 是否判断为衣物；false 时界面提示重传 */
  isGarment: boolean
  category: ClothCategory
  color: string
  style: string
  season: Season
  name: string
  reason?: string
}

export interface SizeOcrResult {
  /** 原始尺码文本，如 175/92A、L；识别不到为空串 */
  sizeLabel: string
  parsed: SizeParsed | null
}

export interface VisionAdapter {
  /** 判断是否为衣物，并提取品类 / 颜色 / 风格 / 季节 / 名称 */
  recognizeGarment(file: File): Promise<GarmentRecognition>
  /** 读取水洗标 / 吊牌照片上的尺码 */
  readSizeLabel(file: File): Promise<SizeOcrResult>
}

// ---------- 本地规则实现（当前生效） ----------

/** 尺码文本候选：号型 175/92A、字母码、两位数字鞋码 */
const SIZE_PATTERN = /(\d{3}\/\d{2,3}[A-Z]?|XXXL|XXL|XL|\b[SML]\b|\d{2,3})/i

class LocalRuleVision implements VisionAdapter {
  async recognizeGarment(file: File): Promise<GarmentRecognition> {
    const rule = ruleRecognize(file)
    // isGarment 仅表示文件名是否命中规则品类，仅供软提示参考；不再据此清空图片或阻断上传
    const isGarment = rule.category !== 'OTHER'
    return {
      isGarment,
      category: rule.category,
      color: rule.color,
      style: rule.style,
      season: rule.season,
      name: rule.name,
      reason: isGarment ? '本地规则匹配' : '未命中文件名关键词',
    }
  }

  async readSizeLabel(file: File): Promise<SizeOcrResult> {
    const decoded = decodeURIComponent(file.name)
    const match = decoded.match(SIZE_PATTERN)
    const sizeLabel = match ? match[1].toUpperCase() : ''
    return {
      sizeLabel,
      parsed: sizeLabel ? parseSizeLabel(sizeLabel) : null,
    }
  }
}

/**
 * 统一出口。后续接入多模态模型时，在此返回 RemoteVisionAdapter 即可：
 * - POST /api/vision/recognize  → recognizeGarment
 * - POST /api/vision/ocr-size   → readSizeLabel
 * 页面与存储层不需要改动。
 */
export function getVisionAdapter(): VisionAdapter {
  return new LocalRuleVision()
}

// ---------- AI 多模态识别（deepseek-flash，与文字点评 stylist.ts 分开） ----------

const CATEGORY_VALUES = CATEGORY_OPTIONS.map((o) => o.value)
const COLOR_VALUES = COLOR_OPTIONS.map((o) => o.value)
const STYLE_VALUES = STYLE_OPTIONS.map((o) => o.value)
const SEASON_VALUES = SEASON_OPTIONS.map((o) => o.value)
const PATTERN_VALUES = PATTERN_OPTIONS.map((o) => o.value)

/** 代理识衣端点；Key 由代理服务侧持有，前端不带 Authorization */
const VISION_MODEL = 'deepseek-flash'
/** 识别请求超时：90 秒（含 429 Retry-After 等待） */
const VISION_TIMEOUT_MS = 90000
/** 压缩后图片长边上限（px） */
const MAX_EDGE = 1024
const JPEG_QUALITY = 0.85

/** 归一化包围盒 [x, y, w, h]，坐标与宽高均 0~1 相对整图 */
export type Bbox = [number, number, number, number]

export interface VisionTagResult {
  category: ClothCategory
  color: string
  style: string
  season: Season
  /** AI 起的中文名称（品类 + 颜色特征），取值不可用时为空串 */
  name: string
  /** 品牌参考：仅 logo 清晰可辨时填写；否则空串 */
  brand?: string
  /** 场合：home/commute/sport/formal/general */
  occasion?: 'home' | 'commute' | 'sport' | 'formal' | 'general'
  /** 归一化包围盒；缺失 / 非法为 null，保存时回退整图 */
  bbox: Bbox | null
  /** 0~1 置信度；模型未给时用启发式值，日志会注明来源 */
  confidence?: number
  confidenceSource?: 'model' | 'heuristic'
  /** 花纹五档；缺值由调用方按 SOLID 兜底 */
  pattern?: Pattern
}

export type VisionStatus = 'ok' | 'error' | 'no-key'

export type VisionFailureReason =
  | 'no-key'
  | 'decode'
  | 'timeout'
  | 'network'
  | 'http'
  | 'empty-content'
  | 'parse'
  | 'no-garment'
  | 'unmapped'
  | 'rate-limit'
  | 'unknown'

export type VisionShotType = 'single' | 'multi' | 'scene'

export interface VisionRecognizeOutcome {
  status: VisionStatus
  /** ok 时识别出的衣物列表（单件长度为 1，多件每件一项） */
  result?: VisionTagResult[]
  /** 可归因失败原因；ok 时为空 */
  reason?: VisionFailureReason
  latencyMs?: number
  httpStatus?: number
  rawCount?: number
  shotType?: VisionShotType
  lowConfidence?: boolean
  traceId?: string
  detail?: string
}

/** 系统提示词：枚举取值来自现有表单选项，要求模型原样返回 value */
export const VISION_SYSTEM_PROMPT = [
  '你是衣物标签识别助手。根据用户提供的衣物照片，识别其中的衣物，给出每件的品类、主色、风格、适合季节与中文名称。',
  '只能从下列枚举中选择取值；可返回枚举英文 value 或对应中文 label（如 TOP 或 上装、WHITE 或 白），不要自创类别；颜色、风格判断不准填 OTHER；季节不要轻易填 ALL，按下面的季节先例判断。',
  'shotType：SINGLE=单件商品/平铺；MULTI_ITEMS=多件单品同框；OUTFIT_SCENE=店铺陈列/人台/真人穿着整套或多套穿搭的场景照。',
  '忽略图片角落/边缘的水印、平台标识、文字与抠图羽化残留，不把水印当衣物或主体；白 T 与白 Polo 以领型、门襟、纽扣、袖型区分，Polo 名称写“白色短袖 Polo 衫”，不要一律叫 T 恤。',
  '画面含多件可区分的衣物（上衣与裤子同框、多套并排等）时，每件输出一个对象，按视觉显著性从高到低排列；单件时数组长度为 1；衣物重叠严重实在无法区分时，只输出最显眼的一件；整图无衣物返回 {"garments":[],"shotType":"SINGLE"}。',
  '分层穿搭也算多件：外套敞开、露出内搭（衬衫/T 恤/针织/马甲等）时，内搭与外层外套分别作为独立一件输出，不要只认外层；下装（裤子/裙子）同样独立成一件。',
  '连衣裙、连体裤、背带裙等一体衣计 1 件，禁止拆成上装+下装；分层拆分仅适用于可分离叠穿（外套+内搭、上装+裤子）。',
  '人台素体、假人、衣架、无衣物照片返回 {"garments":[],"shotType":"SINGLE"}，不要把人台当衣物。',
  '成对穿戴物品（鞋、袜子、手套等）按「双」计数，按外观判同、与摆放位置无关：颜色与款式相同的两只即为同一双，无论左右、上下、斜对角还是交错摆放；同款 4 只 = 2 双，按颜色/款式两两合并输出 2 个对象，bbox 框住同色两只的并集区域；颜色或款式不同则分别成双；只有确实是单只（如样鞋单独拍摄）才输出一件。上衣、裤子、外套等单件衣物不适用本规则，仍逐件拆分。',
  '单张图最多输出 8 件；超过 8 件时按视觉显著性从低到高截断，只保留最显眼的 8 件。',
  '每件给出归一化包围盒 bbox [x, y, w, h]：x/y 为左上角、w/h 为宽高，均为 0~1 相对整张图片的比例；多件并排时各自标注；内搭即使被外套部分遮挡也要尽量给出 bbox。',
  '季节 season 先例：外套/夹克/卫衣/毛衣必须落到具体季节（春 SPRING、夏 SUMMER、秋 AUTUMN、冬 WINTER 选一）；衬衫/牛仔裤/长裤优先春或秋；只有真正四季皆可的基础款（白 T、背心、薄内搭）才允许填 ALL。',
  '花纹 pattern 五选一：SOLID 纯色 / DECAL 贴布或小面积图案（局部 logo、徽章、贴章）/ ALLOVER 整件覆盖的满印碎花 / STRIPE 条纹 / CHECK 格纹；仅局部小图案按 DECAL，不要把满印也归成 DECAL。T 恤底色按主色报，不要因为带图案就把颜色全报成印花。',
  `品类 category：${CATEGORY_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `颜色 color：${COLOR_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `风格 style：${STYLE_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `季节 season：${SEASON_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  '名称 name：用中文给出，含品类 + 颜色特征，10 字以内，例如「藏青西装外套」「白色短袖 Polo 衫」；判断不出可留空字符串。',
  '品牌 brand：仅当衣物上的 logo 清晰可辨时填写；看不清、无 logo 或不确定时留空字符串，禁止猜品牌。',
  '场合 occasion：从 home（睡衣/家居服）、commute（通勤）、sport（运动）、formal（正式）、general（日常）五选一；睡衣/家居服必须选 home。',
  'confidence：每件给 0~1 的自我评估置信度；看不清、遮挡、颜色/品类不确定就给低值，不要一律 0.99。',
  '只输出一个 JSON 对象，不要多余文字、不要 markdown、不要代码块：',
  '{"shotType":"SINGLE|MULTI_ITEMS|OUTFIT_SCENE","garments":[{"category":"...","color":"...","style":"...","season":"...","name":"...","brand":"...","occasion":"general","pattern":"SOLID","bbox":[0,0,0,0],"confidence":0.0}]}',
].join('\n')

/** 代理是否可用；未配置代理时识衣按无服务静默降级 */
export function hasVisionApiKey(): boolean {
  return hasProxy()
}

/** iPhone HEIC 无法解码时的定向提示；普通坏图仍用原文案 */
export const HEIC_HINT = 'iPhone 照片请在相册设置改拍「兼容性最好」，或截图后上传'
const NORMAL_DECODE_HINT = '图片无法读取，请换一张'

export function isHeicFile(file: File): boolean {
  return /\.heic$/i.test(file.name)
}

export function decodeFailureMessage(file: File): string {
  return isHeicFile(file) ? HEIC_HINT : NORMAL_DECODE_HINT
}

/** 校验图片能否被浏览器解码；不能解码返回 false（用于上传前拦截损坏文件） */
export async function decodeImageFile(file: File): Promise<boolean> {
  try {
    const bitmap = await createImageBitmap(file)
    bitmap.close()
    return true
  } catch {
    return false
  }
}

/** 低质图前置：短边过小直接引导重拍，不送 AI 落默认标签 */
export async function imageQualityIssue(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file)
    const minEdge = Math.min(bitmap.width, bitmap.height)
    bitmap.close()
    if (minEdge < 200) return '图片分辨率过低（短边小于 200px），请重拍或换一张清晰图'
    return null
  } catch {
    return '图片无法读取，请换一张'
  }
}

/** 同一张图识别结果缓存（衣物数组 + 拍摄类型），避免重复调用；key 含重识别指令 */
const visionCache = new Map<string, { items: VisionTagResult[]; shotType: VisionShotType }>()

function cacheKey(file: File, instruction?: string): string {
  return `${file.name}:${file.size}:${file.lastModified}#${instruction?.trim() ?? ''}`
}

/** 压缩到长边 ≤1024px，转 JPEG base64 dataURL；失败返回 null */
async function compressToDataUrl(file: File): Promise<string | null> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return null
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    return canvas.toDataURL('image/jpeg', JPEG_QUALITY)
  } catch {
    return null
  }
}

/** 按归一化 bbox 从原图裁出一件专属图；bbox 缺失 / 非法 / 裁剪异常静默回退原图 */
export async function cropBlob(file: Blob, bbox: Bbox | null): Promise<Blob> {
  if (!bbox) return file
  try {
    const bitmap = await createImageBitmap(file)
    const { width, height } = bitmap
    const sx = Math.min(Math.max(bbox[0] * width, 0), width)
    const sy = Math.min(Math.max(bbox[1] * height, 0), height)
    const sw = Math.min(bbox[2] * width, width - sx)
    const sh = Math.min(bbox[3] * height, height - sy)
    // 防御：裁剪面积过小回退整图
    if (sw < width * 0.05 || sh < height * 0.05) {
      bitmap.close()
      return file
    }
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(sw))
    canvas.height = Math.max(1, Math.round(sh))
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return file
    }
    ctx.drawImage(bitmap, sx, sy, sw, sh, 0, 0, sw, sh)
    bitmap.close()
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', JPEG_QUALITY))
    return blob ?? file
  } catch {
    return file
  }
}

function rawString(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim() : ''
}

const COLOR_ALIASES: Array<[string, string[]]> = [
  ['BLACK', ['黑']],
  ['GRAY', ['灰']],
  ['BEIGE', ['米', '杏']],
  ['WHITE', ['白']],
  ['BROWN', ['棕', '咖']],
  ['RED', ['红']],
  ['PINK', ['粉']],
  ['ORANGE', ['橙']],
  ['YELLOW', ['黄']],
  ['GREEN', ['绿']],
  ['BLUE', ['蓝', '藏青']],
  ['PURPLE', ['紫']],
  ['KHAKI', ['卡其']],
  ['PRINT', ['印花', '碎花', '格子', '条纹', '杂色']],
]

const STYLE_ALIASES: Array<[string, string[]]> = [
  ['FORMAL', ['正式', '商务', '正装']],
  ['SPORT', ['运动', '健身', '跑步', '速干', '瑜伽']],
  ['VINTAGE', ['复古', '古着']],
  ['STREET', ['街头', '嘻哈', '滑板', '工装']],
  ['SWEET', ['甜美', '蕾丝', '蝴蝶结']],
  ['MINIMAL', ['简约', '极简', '基础']],
  ['TECH', ['机能', '冲锋衣', '户外', '徒步']],
  ['CASUAL', ['休闲', '日常']],
]

function mapCategory(raw: unknown): ClothCategory {
  const text = rawString(raw)
  if (!text) return 'OTHER'
  const upper = text.toUpperCase()
  if ((CATEGORY_VALUES as readonly string[]).includes(upper)) return upper as ClothCategory
  const byLabel = CATEGORY_OPTIONS.find((o) => o.label === text)
  if (byLabel) return byLabel.value
  for (const [value, keywords] of CATEGORY_RULES) {
    if (keywords.some((k) => text.toLowerCase().includes(k))) return value
  }
  console.warn('[vision] unmapped category', text)
  return 'OTHER'
}

function mapColor(raw: unknown): string {
  const text = rawString(raw)
  if (!text) return 'OTHER'
  const upper = text.toUpperCase()
  if ((COLOR_VALUES as readonly string[]).includes(upper)) return upper
  const byLabel = COLOR_OPTIONS.find((o) => o.label === text)
  if (byLabel) return byLabel.value
  for (const [value, keywords] of COLOR_ALIASES) {
    if (keywords.some((k) => text.includes(k))) return value
  }
  console.warn('[vision] unmapped color', text)
  return 'OTHER'
}

function mapStyle(raw: unknown): string {
  const text = rawString(raw)
  if (!text) return 'OTHER'
  const upper = text.toUpperCase()
  if ((STYLE_VALUES as readonly string[]).includes(upper)) return upper
  const byLabel = STYLE_OPTIONS.find((o) => o.label === text)
  if (byLabel) return byLabel.value
  for (const [value, keywords] of STYLE_ALIASES) {
    if (keywords.some((k) => text.includes(k))) return value
  }
  return 'OTHER'
}

function mapSeason(raw: unknown): Season {
  const text = rawString(raw)
  if (!text) return 'ALL'
  const upper = text.toUpperCase()
  if ((SEASON_VALUES as readonly string[]).includes(upper)) return upper as Season
  const byLabel = SEASON_OPTIONS.find((o) => o.label === text)
  if (byLabel) return byLabel.value
  if (/通用|四季|全年/.test(text)) return 'ALL'
  if (/夏/.test(text)) return 'SUMMER'
  if (/冬/.test(text)) return 'WINTER'
  if (/春/.test(text)) return 'SPRING'
  if (/秋/.test(text)) return 'AUTUMN'
  return 'ALL'
}

const PATTERN_ALIASES: Array<[Pattern, string[]]> = [
  ['SOLID', ['纯色', '素色', 'plain', 'solid']],
  ['DECAL', ['贴布', '小图案', '徽章', '贴章', 'decal']],
  ['ALLOVER', ['满印', '碎花', '印花', '花满印', 'allover', 'print']],
  ['STRIPE', ['条纹', '横条', '竖条', 'stripe']],
  ['CHECK', ['格纹', '格子', '棋盘', '格纹', 'check', 'plaid']],
]

/** 花纹五档归一：枚举值/中文 label/同义词映射；无法识别按纯色兜底 */
function mapPattern(raw: unknown): Pattern {
  const text = rawString(raw)
  if (!text) return 'SOLID'
  const upper = text.toUpperCase()
  if ((PATTERN_VALUES as readonly string[]).includes(upper)) return upper as Pattern
  const byLabel = PATTERN_OPTIONS.find((o) => o.label === text)
  if (byLabel) return byLabel.value
  for (const [value, keywords] of PATTERN_ALIASES) {
    if (keywords.some((k) => text.toLowerCase().includes(k))) return value
  }
  return 'SOLID'
}

function mapShotType(raw: unknown, count: number): VisionShotType {
  const text = rawString(raw).toUpperCase()
  if (text.includes('SCENE') || text.includes('OUTFIT') || rawString(raw).includes('场景') || rawString(raw).includes('多套')) return 'scene'
  if (text.includes('MULTI') || text.includes('多件')) return 'multi'
  if (text.includes('SINGLE') || text.includes('单件')) return 'single'
  return count >= 2 ? 'multi' : 'single'
}

function clampConfidence(raw: unknown): number | undefined {
  const value = typeof raw === 'number' ? raw : Number(raw)
  if (!Number.isFinite(value)) return undefined
  return Math.min(1, Math.max(0, value))
}

function heuristicConfidence(
  category: ClothCategory,
  color: string,
  name: string,
  bbox: Bbox | null,
): number {
  let score = 0.45
  if (category !== 'OTHER') score += 0.2
  if (color !== 'OTHER') score += 0.1
  if (name) score += 0.1
  if (bbox) score += 0.1
  return Math.min(0.95, score)
}

/** 校验归一化包围盒：4 个有限数、0~1、宽高不小于 0.05 */
export function isValidBbox(value: unknown): value is Bbox {
  return (
    Array.isArray(value) &&
    value.length === 4 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1) &&
    value[2] >= 0.05 &&
    value[3] >= 0.05
  )
}

/** 校验单条衣物字段；中文 label/同义词也映射到枚举；条目本身非对象返回 null（丢弃） */
function normalizeItem(raw: unknown): VisionTagResult | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const rawName = typeof r.name === 'string' ? r.name.trim() : ''
  const bbox = isValidBbox(r.bbox) ? r.bbox : null
  const category = mapCategory(r.category)
  const color = mapColor(r.color)
  const style = mapStyle(r.style)
  const season = mapSeason(r.season)
  const name =
    rawName.slice(0, 20) ||
    (category !== 'OTHER' && color !== 'OTHER'
      ? `${colorLabel(color)}${categoryLabel(category)}`.slice(0, 20)
      : '')
  const modelConfidence = clampConfidence(r.confidence)
  const brand = typeof r.brand === 'string' ? r.brand.trim().slice(0, 20) : ''
  const rawOccasion = typeof r.occasion === 'string' ? r.occasion.trim().toLowerCase() : ''
  const occasion = ['home', 'commute', 'sport', 'formal', 'general'].includes(rawOccasion)
    ? (rawOccasion as 'home' | 'commute' | 'sport' | 'formal' | 'general')
    : 'general'
  const pattern = mapPattern(r.pattern)
  return {
    category,
    color,
    style,
    season,
    name,
    brand,
    occasion,
    bbox,
    pattern,
    confidence: modelConfidence ?? heuristicConfidence(category, color, name, bbox),
    confidenceSource: modelConfidence === undefined ? 'heuristic' : 'model',
  }
}

/** 名称归一用于去重比对：trim 并剥离尾部纯数字 / 圈号序号（如「粉色印花板鞋 2」「…板鞋②」） */
function normalizeNameKey(name: string): string {
  return name
    .trim()
    .replace(/\s*\d+$/, '')
    .replace(/[①-⑳]$/, '')
    .trim()
}

/** 两个 bbox 取并集：左上 min、右下 max 后回推宽高；任一为 null 则取非空的那个 */
function unionBbox(a: Bbox | null, b: Bbox | null): Bbox | null {
  if (!a) return b
  if (!b) return a
  const x1 = Math.min(a[0], b[0])
  const y1 = Math.min(a[1], b[1])
  const x2 = Math.max(a[0] + a[2], b[0] + b[2])
  const y2 = Math.max(a[1] + a[3], b[1] + b[3])
  const w = Math.min(Math.max(x2 - x1, 0), 1)
  const h = Math.min(Math.max(y2 - y1, 0), 1)
  if (w < 0.05 || h < 0.05) return null
  return [x1, y1, w, h]
}

/**
 * 同一次识别批次内合并重复件：category+color+style+name 完全一致的多件并为 1 件，
 * bbox 取并集，保留首件顺序与其余字段。仅作用于本次识别结果，已存衣橱数据不改动。
 */
function bboxIoU(a: Bbox | null, b: Bbox | null): number {
  if (!a || !b) return 0
  const [ax, ay, aw, ah] = a
  const [bx, by, bw, bh] = b
  const x1 = Math.max(ax, bx)
  const y1 = Math.max(ay, by)
  const x2 = Math.min(ax + aw, bx + bw)
  const y2 = Math.min(ay + ah, by + bh)
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1)
  if (inter <= 0) return 0
  return inter / (aw * ah + bw * bh - inter)
}

function mergeDuplicates(items: VisionTagResult[]): VisionTagResult[] {
  const out: VisionTagResult[] = []
  const indexByKey = new Map<string, number[]>()
  for (const item of items) {
    const key = [item.category, item.color, item.style, normalizeNameKey(item.name)].join('|')
    const candidates = indexByKey.get(key) ?? []
    const prev = candidates.find((index) => bboxIoU(out[index].bbox, item.bbox) >= 0.5)
    if (prev === undefined) {
      candidates.push(out.length)
      indexByKey.set(key, candidates)
      out.push(item)
    } else {
      out[prev] = { ...out[prev], bbox: unionBbox(out[prev].bbox, item.bbox) }
    }
  }
  return out
}

/** 校验并归一化模型返回；非法条目丢弃；结构不符返回 null（按 parse error 处理） */
function normalizeResults(
  raw: unknown,
): { items: VisionTagResult[]; shotType: VisionShotType; rawCount: number } | null {
  if (!raw || typeof raw !== 'object') return null
  const obj = raw as Record<string, unknown>
  const list = obj.garments
  if (!Array.isArray(list)) return null
  const normalized = list
    .map(normalizeItem)
    .filter((g): g is VisionTagResult => g !== null)
    .slice(0, 8)
  return {
    items: mergeDuplicates(normalized),
    shotType: mapShotType(obj.shotType ?? obj.scene, normalized.length),
    rawCount: list.length,
  }
}

function extractJsonObject(text: string): unknown {
  const start = text.indexOf('{')
  const end = text.lastIndexOf('}')
  if (start < 0 || end <= start) return null
  try {
    return JSON.parse(text.slice(start, end + 1))
  } catch {
    return null
  }
}

interface VisionMessage {
  role: 'system' | 'user'
  content:
    | string
    | Array<{ type: 'text' | 'image_url'; text?: string; image_url?: { url: string } }>
}

/** 失败分级文案：可引导的（多件/未识别）与真故障（超时/服务）分开 */
export function visionFailureMessage(outcome: VisionRecognizeOutcome): string {
  switch (outcome.reason) {
    case 'timeout':
      return 'AI 识别超时，可重试或手动选择'
    case 'network':
      return 'AI 服务暂不可用，可重试或手动选择'
    case 'http':
      return `AI 服务暂不可用${outcome.httpStatus ? `（HTTP ${outcome.httpStatus}）` : ''}，可重试或手动选择`
    case 'empty-content':
      return 'AI 返回为空，可重试或手动选择'
    case 'parse':
      return 'AI 返回无法解析，可重试或手动选择'
    case 'no-garment':
      return '未识别到衣物，请单件拍摄或手动选择要收录的单品'
    case 'rate-limit':
      return '识别请求排队中（限流），可重试'
    case 'decode':
      return '图片无法读取，请换一张'
    case 'unmapped':
      return 'AI 标签未能映射，请手动选择品类/颜色'
    default:
      return 'AI 识别失败，可重试或手动选择'
  }
}

/** 多件/多套场景的可引导文案，不混同“识别失败” */
export function visionMultiMessage(shotType: VisionShotType, count: number): string {
  if (shotType === 'scene') {
    return `检测到多套穿搭/陈列照（${count} 件）：请单件拍摄，或逐件拆分/手动选择要收录的单品`
  }
  return `检测到多件衣物（${count} 件）：请逐件核对，或单件拍摄/手动选择要收录的单品`
}

export interface VisionInterpretation {
  kind: 'ok' | 'error'
  items: VisionTagResult[]
  message?: string
  multi?: boolean
  multiMessage?: string
  lowConfidence?: boolean
}

/** 单件/批量共用同一套结果解释：错误、多件、低置信不再各写一份 */
export function interpretVisionOutcome(outcome: VisionRecognizeOutcome): VisionInterpretation {
  if (outcome.status === 'error') {
    return { kind: 'error', items: [], message: visionFailureMessage(outcome) }
  }
  const items = outcome.result ?? []
  if (items.length === 0) {
    return {
      kind: 'error',
      items: [],
      message: '未识别到衣物，请单件拍摄或手动选择要收录的单品',
    }
  }
  const multi = items.length >= 2
  return {
    kind: 'ok',
    items,
    multi,
    multiMessage: multi ? visionMultiMessage(outcome.shotType ?? 'multi', items.length) : '',
    lowConfidence: outcome.lowConfidence,
  }
}

/**
 * 调用 AI 识别衣物标签。
 * - 无 Key：返回 no-key；超时 / 网络 / 解析异常：返回 error 并带可归因 reason；本函数不抛错。
 * - instruction：重识别时用户给的修改指令（如“这是卫衣不是毛衣”），拼进 user 文本引导纠偏。
 * - 每次请求带 traceId，前端 console 与 FC 代理日志可按 traceId 对账。
 */
export async function requestVisionRecognize(
  file: File,
  instruction?: string,
): Promise<VisionRecognizeOutcome> {
  const started = Date.now()
  const traceId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  let httpStatus = 0
  let rawCount = 0

  function finish(outcome: VisionRecognizeOutcome): VisionRecognizeOutcome {
    const items = outcome.result ?? []
    const latencyMs = Date.now() - started
    const confidences = items.map((item) => item.confidence ?? 0)
    const log = {
      tag: 'vision',
      traceId,
      file: file.name,
      size: file.size,
      status: outcome.status,
      reason: outcome.reason,
      latencyMs,
      httpStatus: outcome.httpStatus ?? httpStatus,
      rawCount: outcome.rawCount ?? rawCount,
      normalizedCount: items.length,
      shotType: outcome.shotType,
      lowConfidence: outcome.lowConfidence,
      categories: items.map((item) => item.category),
      colors: items.map((item) => item.color),
      seasons: items.map((item) => item.season),
      confidenceMin: confidences.length ? Math.min(...confidences) : undefined,
      confidenceAvg: confidences.length
        ? confidences.reduce((a, b) => a + b, 0) / confidences.length
        : undefined,
      bboxMissing: items.filter((item) => !item.bbox).length,
    }
    console.info('[vision]', JSON.stringify(log))
    return { ...outcome, traceId, latencyMs }
  }

  if (!hasVisionApiKey()) return finish({ status: 'no-key', reason: 'no-key' })

  const key = cacheKey(file, instruction)
  const cached = visionCache.get(key)
  if (cached) {
    const lowConfidence = cached.items.some(
      (item) =>
        item.category === 'OTHER' ||
        item.color === 'OTHER' ||
        (item.confidence !== undefined && item.confidence < 0.55),
    )
    return finish({
      status: 'ok',
      result: cached.items,
      shotType: cached.shotType,
      lowConfidence,
      rawCount: cached.items.length,
    })
  }

  const dataUrl = await compressToDataUrl(file)
  if (!dataUrl) return finish({ status: 'error', reason: 'decode' })

  const controller = new AbortController()
  let timedOut = false
  const timer = window.setTimeout(() => {
    timedOut = true
    controller.abort()
  }, VISION_TIMEOUT_MS)

  try {
    const requestInit: RequestInit = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-vision-trace': traceId },
      signal: controller.signal,
      body: JSON.stringify({
        model: VISION_MODEL,
        messages: [
          { role: 'system', content: VISION_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              {
                type: 'text',
                text: instruction?.trim()
                  ? `请识别这张衣物照片，按要求只返回 JSON。用户补充说明（请优先据此纠偏）：${instruction.trim()}`
                  : '请识别这张衣物照片，按要求只返回 JSON。',
              },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ] satisfies VisionMessage[],
        temperature: 0.2,
        max_tokens: 1200,
        // 识衣是枚举分类任务，关闭思考模式：避免 reasoning 链吃光额度、最终 content 为空被判 error
        thinking: { type: 'disabled' },
      }),
    }

    const retryResult = await fetchVisionWith429Retry(
      (url, init) => fetch(url, init),
      `${proxyBaseUrl()}/vision`,
      requestInit,
      {
        sleep: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
        onBackoff: (attempt, waitMs) => {
          console.info('[vision] rate-limit backoff', { traceId, attempt, waitMs })
        },
      },
    )
    const response = retryResult.response
    httpStatus = response.status
    if (retryResult.rateLimited) {
      return finish({ status: 'error', reason: 'rate-limit', httpStatus: 429 })
    }
    if (!response.ok) return finish({ status: 'error', reason: 'http', httpStatus })

    let data: unknown
    try {
      data = await response.json()
    } catch {
      return finish({ status: 'error', reason: 'parse', httpStatus })
    }
    const content = (data as { choices?: Array<{ message?: { content?: string } }> })
      ?.choices?.[0]?.message?.content?.trim()
    if (!content) return finish({ status: 'error', reason: 'empty-content', httpStatus })

    const parsed = normalizeResults(extractJsonObject(content))
    if (parsed === null) return finish({ status: 'error', reason: 'parse', httpStatus })
    rawCount = parsed.rawCount
    if (parsed.items.length === 0) {
      return finish({
        status: 'error',
        reason: 'no-garment',
        httpStatus,
        rawCount,
        shotType: parsed.shotType,
      })
    }

    const lowConfidence = parsed.items.some(
      (item) =>
        item.category === 'OTHER' ||
        item.color === 'OTHER' ||
        (item.confidence !== undefined && item.confidence < 0.55),
    )
    visionCache.set(key, { items: parsed.items, shotType: parsed.shotType })
    return finish({
      status: 'ok',
      result: parsed.items,
      shotType: parsed.shotType,
      lowConfidence,
      rawCount,
      httpStatus,
    })
  } catch (error) {
    const reason: VisionFailureReason =
      timedOut || (error instanceof DOMException && error.name === 'AbortError')
        ? 'timeout'
        : 'network'
    return finish({ status: 'error', reason, httpStatus })
  } finally {
    window.clearTimeout(timer)
  }
}
