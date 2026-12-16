// AI 造型师：把当前天气、衣橱清单、身体档案、温度档位组装成 prompt，调用大模型给出一段穿搭点评。
// 经代理服务透传 DeepSeek（deepseek-flash）；Key 保存在代理侧，前端不读取、不携带密钥。
// 失败 / 超时 / 代理未配置 / 超出限次都在本层收敛为状态，卡片据此降级，绝不阻塞首页其他内容。
import type { BodyProfile } from '../types/models'
import type { WeatherInfo } from './weather'
import type { WardrobeRecord } from './wardrobe-store'
import { SCENES, bandInfo, bandOf, type SceneKey } from './recommend'
import { categoryLabel, colorLabel, seasonLabel, styleLabel } from './tagging'
import { proxyBaseUrl, hasProxy } from './proxy-config'

// ---------- 造型师人设与输出约束（系统提示词，独立成文件便于调整） ----------

export const STYLIST_SYSTEM_PROMPT = [
  '你是一位资深时尚造型师，熟悉主流穿搭风格，懂得结合身材扬长避短。',
  '请根据用户提供的天气、衣橱清单与身体档案，给出今天可落地的一条穿搭建议。',
  '输出要求：',
  '1. 总长 100~150 字，纯文本，不要 markdown、不要列表符号、不要小标题、不要加粗；',
  '2. 只讲一条搭配规则（为什么这么穿），再给一个可直接照抄的整套方案（上装 + 下装，需要时外套 + 鞋履）；不要展开第二条规则，也不要罗列多个备选；',
  '3. 不要编造具体品牌、店铺名称与价格；',
  '4. 优先利用用户衣橱里已有的衣物，确有缺项再点明需要补充的品类；',
  '5. 若提供【今日方案】，必须点名其中至少一件单品，围绕这套方案点评，不要另起一套；',
  '6. 若提供【身体档案】的围度/尺码，必须给一句扬长避短的个性化建议（如腰细就把上装束进裤腰突出腰线）；',
  '7. 语气简洁亲切，像朋友给穿搭建议，不要说教。',
].join('\n')

/** 日报专用 system：必须三段，覆盖默认的 100~150 字单段约束 */
export const DAILY_SYSTEM_PROMPT = `${STYLIST_SYSTEM_PROMPT}\n【日报格式】当【任务】要求分段时，以任务为准：必须先输出【选中】N（N 只写阿拉伯数字 1~3，不要写单品名）和【理由】一句，再恰好输出【方案】【原则】【小变化】三段，每段1~2句，不要合并成一段。只允许提及输入清单/候选组合中出现的衣物名称；提及清单外名称视为失败。带满印/条纹/格纹/贴布花纹的单品，理由要按其实际外观点评，不要用“沉稳/素净/纯色/低调”这类与花纹矛盾的套话。`

/** 反馈画像专用 system：只总结偏好，不推荐整套 */
export const FEEDBACK_SYSTEM_PROMPT =
  '你是衣橱偏好分析师。只根据用户最近 5 条“穿了/没穿”反馈，写一段 80 字以内的偏好画像：常穿/回避的颜色、品类或组合趋势。不要推荐穿搭、不要编造、不要提品牌价格。'

/** 换季复盘专用 system：三段固定标签 */
export const COLOR_SYSTEM_PROMPT =
  '你是衣橱色彩诊断师。只输出一句色板诊断（40字内）+一句激活建议（20字内），不要推荐具体单品、不要整套穿搭、不要提价格品牌。'

export const SHOPPING_SYSTEM_PROMPT =
  '你是购物顾问。只输出一句购买理由（40字内），说明补这件缺口单品为什么能增加搭配数；不要推荐整套、不要提价格品牌店铺。'

export const SEASONAL_SYSTEM_PROMPT =
  '你是换季衣橱复盘师。只能输出三段，分别以【高光组合】【沉睡处置】【当季缺口】开头，每段1~2句；只基于给出的统计，不编造，不提价格品牌。'

// ---------- 调用配置 ----------

const MODEL = 'deepseek-flash'
/** 请求超时：8 秒 */
const TIMEOUT_MS = 8000
/** 每会话最多调用次数（内测防刷） */
const MAX_CALLS = 10
/** 衣橱清单最多带入的件数，避免 prompt 过长 */
const MAX_CLOTHES_LISTED = 20

/** 会话内已调用次数；刷新页面后重置 */
let callCount = 0

export interface StylistPlanPiece {
  slot: string
  label: string
  color?: string
}

export interface StylistInput {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
  sceneKey?: SceneKey | null
  /** 当前展示的今日方案；组一第2条要求点评点名其中至少一件 */
  todayPlan?: StylistPlanPiece[]
  /** 反馈画像摘要；反馈 5 条后生成 */
  feedbackSummary?: string
  /** 本次任务段（日报/换季/色彩/购物） */
  task?: string
}

/** 四个可复用 prompt 段；批六可填写 wardrobe/feedback，批七只填今日方案/档案 */
export interface StylistPromptSections {
  todayPlan?: string
  wardrobeSummary?: string
  profileSummary?: string
  feedbackSummary?: string
  task?: string
}

export type StylistStatus = 'ok' | 'error' | 'no-key' | 'limit'

export interface StylistResult {
  status: StylistStatus
  /** ok 时返回的点评正文 */
  text?: string
}

/** 代理是否可用；未配置时入口显示「未配置」而不是报错 */
export function hasStylistApiKey(): boolean {
  return hasProxy()
}

/** 剩余可调用次数（内测防刷展示用） */
export function remainingCalls(): number {
  return Math.max(0, MAX_CALLS - callCount)
}

// ---------- prompt 组装 ----------

function describeClothes(clothes: WardrobeRecord[]): string {
  if (clothes.length === 0) return '衣橱为空，暂无可参考的已有衣物。'
  // 选取序：wornCount 降序、并列按录入时间新优先；不按存储顺序 slice
  const lines = [...clothes]
    .sort((a, b) => (b.wornCount ?? 0) - (a.wornCount ?? 0) || b.createdAt - a.createdAt)
    .slice(0, MAX_CLOTHES_LISTED)
    .map((c, i) => {
      const parts = [
        categoryLabel(c.category),
        colorLabel(c.color),
        styleLabel(c.style),
        seasonLabel(c.season),
      ].filter(Boolean)
      return `${i + 1}. ${c.name}（${parts.join('·')}；穿过${c.wornCount ?? 0}次）`
    })
  return lines.join('\n')
}

function describeProfile(profile: BodyProfile | null): string {
  if (!profile) return '尚未填写身体档案。'
  const parts: string[] = []
  if (profile.heightCm) parts.push(`身高 ${profile.heightCm}cm`)
  if (profile.weightKg) parts.push(`体重 ${profile.weightKg}kg`)
  if (profile.shoulderCm) parts.push(`肩宽 ${profile.shoulderCm}cm`)
  if (profile.chestCm) parts.push(`胸围 ${profile.chestCm}cm`)
  if (profile.waistCm) parts.push(`腰围 ${profile.waistCm}cm`)
  const sizes = Object.entries(profile.sizes)
    .map(([category, size]) => `${categoryLabel(category as WardrobeRecord['category'])}${size}`)
    .filter(Boolean)
  if (sizes.length > 0) parts.push(`常穿尺码 ${sizes.join('、')}`)
  return parts.length > 0 ? parts.join('，') : '身体档案已填写，无具体围度数据。'
}

/** 今日方案段：槽位 + 名称 + 颜色；没有方案时输出空串（批六可替换为结构化方案） */
function formatTodayPlan(plan?: StylistPlanPiece[]): string {
  if (!plan || plan.length === 0) return ''
  const lines = plan.map((piece) => `${piece.slot}：${piece.label}${piece.color ? `（${piece.color}）` : ''}`)
  return `【今日方案】\n${lines.join('\n')}\n点评必须点名以上方案中至少一件单品，不要另起一套。`
}

/**
 * 共享 prompt builder：todayPlan / wardrobeSummary / profileSummary / feedbackSummary 四个段。
 * 批七只显式填 todayPlan 与 profileSummary；wardrobe/feedback 保留 no-op 扩展点。
 */
export function buildStylistPrompt(
  { weather, clothes, profile, sceneKey, todayPlan, feedbackSummary }: StylistInput,
  sections: StylistPromptSections = {},
): string {
  const band = bandInfo(bandOf(weather.temperature))
  const scene = SCENES.find((s) => s.key === sceneKey)
  const weatherLine = [
    `${weather.city}，${weather.temperature}℃，${weather.conditionLabel}`,
    `风速 ${weather.windSpeed}km/h`,
    `湿度 ${weather.humidity}%`,
    weather.precipitation ? `降水 ${weather.precipitation}mm` : '无明显降水',
  ].join('，')
  const todaySection = sections.todayPlan ?? formatTodayPlan(todayPlan)
  const wardrobeSection = sections.wardrobeSummary ?? `【衣橱清单】\n${describeClothes(clothes)}。`
  const profileSection = sections.profileSummary ?? `【身体档案】${describeProfile(profile)}。`
  return [
    `【天气】${weatherLine}。`,
    `【温度档位】${band.label}（${weather.temperature}℃），穿衣要点：${band.desc}。`,
    scene ? `【场景】${scene.label}（${scene.tagline}），请按这个场合约束搭配。` : '',
    todaySection,
    wardrobeSection,
    profileSection,
    sections.feedbackSummary ?? feedbackSummary ?? '',
    sections.task ?? '',
    '请结合以上信息，按任务要求输出；没有任务时先讲一条搭配规则，再给一个可直接照抄的整套方案。',
  ].filter(Boolean).join('\n')
}

// ---------- 大模型调用 ----------

interface DeepSeekMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

/**
 * 请求一段 AI 造型师点评。
 * - 无 Key：返回 no-key；超出限次：返回 limit；超时 / 网络 / 接口异常：返回 error。
 * - 本函数不抛错，调用方按状态渲染对应卡片。
 */
export interface StylistRequestOptions {
  maxTokens?: number
  sections?: StylistPromptSections
  systemPrompt?: string
}

/** AI 偶尔把内部槽位枚举（【方案】TOP…SHOES…）当正文吐出来：把英文槽位换成中文，正文保留 */
const SLOT_EN_TO_CN: Array<[RegExp, string]> = [
  [/\bACCESSORY\b/g, '配饰'],
  [/\bBOTTOM\b/g, '下装'],
  [/\bOUTER\b/g, '外套'],
  [/\bSHOES\b/g, '鞋履'],
  [/\bDRESS\b/g, '连衣裙'],
  [/\bTOP\b/g, '上装'],
]

export function sanitizeStylistText(raw: string): string {
  let text = raw
  for (const [re, cn] of SLOT_EN_TO_CN) text = text.replace(re, cn)
  // 控制标记「选中 N」不展示，其余【理由】【方案】等分段保留给上层解析
  text = text.replace(/【选中】\s*[1-3]?\s*/g, '')
  return text.trim()
}

export async function requestStylistAdvice(
  input: StylistInput,
  options: StylistRequestOptions = {},
): Promise<StylistResult> {
  const started = Date.now()
  const traceId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`
  const finish = (result: StylistResult): StylistResult => {
    console.info('[stylist]', JSON.stringify({
      tag: 'stylist',
      traceId,
      status: result.status,
      latencyMs: Date.now() - started,
      hasScene: Boolean(input.sceneKey),
    }))
    return result
  }

  if (!hasStylistApiKey()) return finish({ status: 'no-key' })
  if (callCount >= MAX_CALLS) return finish({ status: 'limit' })

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS)

  try {
    const response = await fetch(`${proxyBaseUrl()}/stylist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        model: MODEL,
        messages: [
          { role: 'system', content: options.systemPrompt ?? STYLIST_SYSTEM_PROMPT },
          { role: 'user', content: buildStylistPrompt(input, options.sections) },
        ] satisfies DeepSeekMessage[],
        temperature: 0.8,
        max_tokens: options.maxTokens ?? 320,
        // 点评是短文案生成，关闭思考模式：避免 reasoning 链吃光 320 token 或拖到 8 秒超时，导致 content 为空判 error
        thinking: { type: 'disabled' },
      }),
    })

    if (response.status === 429) return finish({ status: 'limit' })
    if (!response.ok) return finish({ status: 'error' })
    const data: unknown = await response.json()
    const rawText = (data as { choices?: Array<{ message?: { content?: string } }> })?.choices?.[0]?.message?.content ?? ''
    const text = sanitizeStylistText(rawText)
    if (!text) return finish({ status: 'error' })
    callCount += 1
    return finish({ status: 'ok', text })
  } catch {
    return finish({ status: 'error' })
  } finally {
    window.clearTimeout(timer)
  }
}
