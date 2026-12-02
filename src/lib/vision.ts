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

export interface VisionTagResult {
  category: ClothCategory
  color: string
  style: string
  season: Season
  /** AI 起的中文名称（品类 + 颜色特征），取值不可用时为空串 */
  name: string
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
  '只能从下列枚举中选择取值，并原样返回枚举英文 value，不要自创类别；判断不准的字段填 OTHER（季节填 ALL）。',
  '画面含多件可区分的衣物（上衣与裤子同框、多套并排等）时，每件输出一个对象，按视觉显著性从高到低排列；单件时数组长度为 1；衣物重叠严重实在无法区分时，只输出最显眼的一件；整图无衣物返回 {"garments":[]}。',
  '分层穿搭也算多件：外套敞开、露出内搭（衬衫/T 恤/针织/马甲等）时，内搭与外层外套分别作为独立一件输出，不要只认外层；下装（裤子/裙子）同样独立成一件。',
  '单张图最多输出 8 件；超过 8 件时按视觉显著性从低到高截断，只保留最显眼的 8 件。',
  `品类 category：${CATEGORY_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `颜色 color：${COLOR_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `风格 style：${STYLE_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  `季节 season：${SEASON_OPTIONS.map((o) => `${o.value} ${o.label}`).join(' / ')}`,
  '名称 name：用中文给出，含品类 + 颜色特征，10 字以内，例如「藏青西装外套」「白色短袖 Polo 衫」；判断不出可留空字符串。',
  '只输出一个 JSON 对象，不要多余文字、不要 markdown、不要代码块：',
  '{"garments":[{"category":"...","color":"...","style":"...","season":"...","name":"..."}]}',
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

function pickEnum<T extends string>(allowed: readonly T[], raw: unknown, fallback: T): T {
  return typeof raw === 'string' && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback
}

/** 校验单条衣物字段；非法值回退到枚举默认项；条目本身非对象返回 null（丢弃） */
function normalizeItem(raw: unknown): VisionTagResult | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const rawName = typeof r.name === 'string' ? r.name.trim() : ''
  return {
    category: pickEnum(CATEGORY_VALUES, r.category, 'OTHER'),
    color: pickEnum(COLOR_VALUES, r.color, 'OTHER'),
    style: pickEnum(STYLE_VALUES, r.style, 'OTHER'),
    season: pickEnum(SEASON_VALUES, r.season, 'ALL'),
    name: rawName.slice(0, 20),
  }
}

/** 校验并归一化模型返回的 garments 数组；非法条目丢弃；结构不符返回 null（按 error 处理） */
function normalizeResults(raw: unknown): VisionTagResult[] | null {
  if (!raw || typeof raw !== 'object') return null
  const list = (raw as Record<string, unknown>).garments
  if (!Array.isArray(list)) return null
  return list.map(normalizeItem).filter((g): g is VisionTagResult => g !== null).slice(0, 8)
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
