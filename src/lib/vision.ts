import type { ClothCategory, Season, SizeParsed } from '../types/models'
import {
  ruleRecognize,
  CATEGORY_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  SEASON_OPTIONS,
} from './tagging'
import { parseSizeLabel } from './size'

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

const VISION_API_URL = 'https://api.deepseek.com/chat/completions'
const VISION_MODEL = 'deepseek-flash'
/** 识别请求超时：15 秒（多件分析更慢） */
const VISION_TIMEOUT_MS = 15000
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
  /** 归一化包围盒；缺失 / 非法为 null，保存时回退整图 */
  bbox: Bbox | null
}

export type VisionStatus = 'ok' | 'error' | 'no-key'

export interface VisionRecognizeOutcome {
  status: VisionStatus
  /** ok 时识别出的衣物列表（单件长度为 1，多件每件一项） */
  result?: VisionTagResult[]
}

/** 系统提示词：枚举取值来自现有表单选项，要求模型原样返回 value */
export const VISION_SYSTEM_PROMPT = [
  '你是衣物标签识别助手。根据用户提供的衣物照片，识别其中的衣物，给出每件的品类、主色、风格、适合季节与中文名称。',
  '只能从下列枚举中选择取值，并原样返回枚举英文 value，不要自创类别；颜色、风格判断不准填 OTHER；季节不要轻易填 ALL，按下面的季节先例判断。',
  '画面含多件可区分的衣物（上衣与裤子同框、多套并排等）时，每件输出一个对象，按视觉显著性从高到低排列；单件时数组长度为 1；衣物重叠严重实在无法区分时，只输出最显眼的一件；整图无衣物返回 {"garments":[]}。',
  '分层穿搭也算多件：外套敞开、露出内搭（衬衫/T 恤/针织/马甲等）时，内搭与外层外套分别作为独立一件输出，不要只认外层；下装（裤子/裙子）同样独立成一件。',
  '成对穿戴物品（鞋、袜子、手套等）按「双」计数，按外观判同、与摆放位置无关：颜色与款式相同的两只即为同一双，无论左右、上下、斜对角还是交错摆放；同款 4 只 = 2 双，按颜色/款式两两合并输出 2 个对象，bbox 框住同色两只的并集区域；颜色或款式不同则分别成双；只有确实是单只（如样鞋单独拍摄）才输出一件。上衣、裤子、外套等单件衣物不适用本规则，仍逐件拆分。',
  '单张图最多输出 8 件；超过 8 件时按视觉显著性从低到高截断，只保留最显眼的 8 件。',
  '每件给出归一化包围盒 bbox [x, y, w, h]：x/y 为左上角、w/h 为宽高，均为 0~1 相对整张图片的比例；多件并排时各自标注；内搭即使被外套部分遮挡也要尽量给出 bbox。',
  '季节 season 先例：外套/夹克/卫衣/毛衣必须落到具体季节（春 SPRING、夏 SUMMER、秋 AUTUMN、冬 WINTER 选一）；衬衫/牛仔裤/长裤优先春或秋；只有真正四季皆可的基础款（白 T、背心、薄内搭）才允许填 ALL。',
  `品类 category：${CATEGORY_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `颜色 color：${COLOR_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `风格 style：${STYLE_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `季节 season：${SEASON_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  '名称 name：用中文给出，含品类 + 颜色特征，10 字以内，例如「藏青西装外套」「白色短袖 Polo 衫」；判断不出可留空字符串。',
  '只输出一个 JSON 对象，不要多余文字、不要 markdown、不要代码块：',
  '{"garments":[{"category":"...","color":"...","style":"...","season":"...","name":"...","bbox":[0,0,0,0]}]}',
].join('\n')

/** 是否已配置 API Key（与造型师复用同一 VITE_AI_API_KEY） */
export function hasVisionApiKey(): boolean {
  return Boolean(import.meta.env.VITE_AI_API_KEY)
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

/** 同一张图识别结果缓存（衣物数组），避免重复调用 */
const visionCache = new Map<string, VisionTagResult[]>()

function cacheKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`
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

function pickEnum<T extends string>(allowed: readonly T[], raw: unknown, fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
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

/** 校验单条衣物字段；非法值回退到枚举默认项；条目本身非对象返回 null（丢弃） */
function normalizeItem(raw: unknown): VisionTagResult | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const rawName = typeof r.name === 'string' ? r.name.trim() : ''
  const bbox = isValidBbox(r.bbox) ? r.bbox : null
  return {
    category: pickEnum(CATEGORY_VALUES, r.category, 'OTHER'),
    color: pickEnum(COLOR_VALUES, r.color, 'OTHER'),
    style: pickEnum(STYLE_VALUES, r.style, 'OTHER'),
    season: pickEnum(SEASON_VALUES, r.season, 'ALL'),
    name: rawName.slice(0, 20),
    bbox,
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
function mergeDuplicates(items: VisionTagResult[]): VisionTagResult[] {
  const out: VisionTagResult[] = []
  const indexByKey = new Map<string, number>()
  for (const item of items) {
    const key = [item.category, item.color, item.style, normalizeNameKey(item.name)].join('|')
    const prev = indexByKey.get(key)
    if (prev === undefined) {
      indexByKey.set(key, out.length)
      out.push(item)
    } else {
      out[prev] = { ...out[prev], bbox: unionBbox(out[prev].bbox, item.bbox) }
    }
  }
  return out
}

/** 校验并归一化模型返回的 garments 数组；非法条目丢弃；结构不符返回 null（按 error 处理） */
function normalizeResults(raw: unknown): VisionTagResult[] | null {
  if (!raw || typeof raw !== 'object') return null
  const list = (raw as Record<string, unknown>).garments
  if (!Array.isArray(list)) return null
  const normalized = list.map(normalizeItem).filter((g): g is VisionTagResult => g !== null)
  return mergeDuplicates(normalized).slice(0, 8)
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

/**
 * 调用 AI 识别衣物标签。
 * - 无 Key：返回 no-key；超时 / 网络 / 解析异常：返回 error；本函数不抛错。
 * - 失败由调用方静默回退手动填表，不阻塞上传流程。
 */
export async function requestVisionRecognize(file: File): Promise<VisionRecognizeOutcome> {
  if (!hasVisionApiKey()) return { status: 'no-key' }

  const key = cacheKey(file)
  const cached = visionCache.get(key)
  if (cached) return { status: 'ok', result: cached }

  const dataUrl = await compressToDataUrl(file)
  if (!dataUrl) return { status: 'error' }

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), VISION_TIMEOUT_MS)

  try {
    const response = await fetch(VISION_API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${import.meta.env.VITE_AI_API_KEY}`,
      },
      signal: controller.signal,
      body: JSON.stringify({
        model: VISION_MODEL,
        messages: [
          { role: 'system', content: VISION_SYSTEM_PROMPT },
          {
            role: 'user',
            content: [
              { type: 'text', text: '请识别这张衣物照片，按要求只返回 JSON。' },
              { type: 'image_url', image_url: { url: dataUrl } },
            ],
          },
        ] satisfies VisionMessage[],
        temperature: 0.2,
        max_tokens: 800,
        // 识衣是枚举分类任务，关闭思考模式：避免 reasoning 链吃光额度、最终 content 为空被判 error
        thinking: { type: 'disabled' },
      }),
    })

    if (!response.ok) return { status: 'error' }
    const data: unknown = await response.json()
    const content = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message?.content?.trim()
    if (!content) return { status: 'error' }

    const parsed = normalizeResults(extractJsonObject(content))
    if (parsed === null) return { status: 'error' }

    visionCache.set(key, parsed)
    return { status: 'ok', result: parsed }
  } catch {
    return { status: 'error' }
  } finally {
    window.clearTimeout(timer)
  }
}
