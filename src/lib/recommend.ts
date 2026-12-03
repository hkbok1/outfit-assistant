// 穿搭推荐规则引擎：基于气温区间 + 天气状况 + 风格标签，结合衣橱已有衣物生成搭配方案。
// 当前输出为规则 + mock 商品，不接真实 AI 接口；天气与衣橱数据均由调用方传入，不重复请求。
import type { ClothCategory, Season } from '../types/models'
import type { WeatherInfo } from './weather'
import type { WardrobeRecord } from './wardrobe-store'

// ---------- 气温区间（六档，边界与 outfit-advisor 保持一致） ----------

export type TempBand = 'HOT' | 'WARM' | 'MILD' | 'COOL' | 'CHILLY' | 'FREEZING'

export interface TempBandInfo {
  band: TempBand
  /** 区间下限（含），FREEZING 为 -Infinity */
  min: number
  label: string
  /** 该档位穿衣要点 */
  desc: string
}

export const TEMP_BANDS: TempBandInfo[] = [
  { band: 'HOT', min: 28, label: '炎热', desc: '轻薄透气为主' },
  { band: 'WARM', min: 22, label: '暖和', desc: '单层穿搭即可' },
  { band: 'MILD', min: 15, label: '凉爽', desc: '长袖加薄外套' },
  { band: 'COOL', min: 8, label: '偏凉', desc: '注意分层保暖' },
  { band: 'CHILLY', min: 0, label: '寒冷', desc: '重点保暖' },
  { band: 'FREEZING', min: -Infinity, label: '严寒', desc: '防寒防冻' },
]

export function bandOf(temperature: number): TempBand {
  if (temperature >= 28) return 'HOT'
  if (temperature >= 22) return 'WARM'
  if (temperature >= 15) return 'MILD'
  if (temperature >= 8) return 'COOL'
  if (temperature >= 0) return 'CHILLY'
  return 'FREEZING'
}

export function bandInfo(band: TempBand): TempBandInfo {
  return TEMP_BANDS.find((b) => b.band === band) ?? TEMP_BANDS[TEMP_BANDS.length - 1]
}

// ---------- 搭配槽位与主题 ----------

export type Slot = 'TOP' | 'BOTTOM' | 'OUTER' | 'SHOES' | 'ACCESSORY'

const SLOT_CATEGORY: Record<Slot, ClothCategory[]> = {
  TOP: ['TOP'],
  BOTTOM: ['BOTTOM'],
  OUTER: ['OUTER'],
  SHOES: ['SHOES'],
  ACCESSORY: ['ACCESSORY'],
}

/** 各温度档需要的槽位；越冷外套与配饰越全 */
const SLOTS_BY_BAND: Record<TempBand, Slot[]> = {
  HOT: ['TOP', 'BOTTOM', 'SHOES'],
  WARM: ['TOP', 'BOTTOM', 'SHOES', 'ACCESSORY'],
  MILD: ['TOP', 'BOTTOM', 'OUTER', 'SHOES'],
  COOL: ['TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY'],
  CHILLY: ['TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY'],
  FREEZING: ['TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY'],
}

type ThemeKey = 'CASUAL' | 'FORMAL' | 'SPORT'

interface Theme {
  key: ThemeKey
  label: string
  /** 衣橱衣物 style 字段里倾向命中的标签 */
  style: string
}

const THEMES: Theme[] = [
  { key: 'CASUAL', label: '日常休闲', style: 'CASUAL' },
  { key: 'FORMAL', label: '通勤利落', style: 'FORMAL' },
  { key: 'SPORT', label: '运动户外', style: 'SPORT' },
]

// ---------- mock 商品（缺失单品推荐，图片用占位色块） ----------

export interface MockProduct {
  id: string
  title: string
  category: ClothCategory
  priceCents: number
  /** 占位色块（内联 backgroundColor） */
  color: string
  season: Season
}

type MockPoolItem = Omit<MockProduct, 'id' | 'category'> & { themes: ThemeKey[] }

const MOCK_POOL: Record<ClothCategory, MockPoolItem[]> = {
  TOP: [
    { title: '基础款短袖 T 恤', priceCents: 7900, color: '#f3f4f6', season: 'SUMMER', themes: ['CASUAL', 'SPORT'] },
    { title: '长袖休闲衬衫', priceCents: 12900, color: '#dbeafe', season: 'SPRING', themes: ['CASUAL', 'FORMAL'] },
    { title: '针织毛衣', priceCents: 19900, color: '#e5e7eb', season: 'AUTUMN', themes: ['CASUAL'] },
    { title: '连帽卫衣', priceCents: 15900, color: '#f5f5f4', season: 'AUTUMN', themes: ['CASUAL', 'SPORT'] },
  ],
  BOTTOM: [
    { title: '直筒牛仔裤', priceCents: 21900, color: '#bfdbfe', season: 'ALL', themes: ['CASUAL'] },
    { title: '休闲长裤', priceCents: 16900, color: '#e7d8c4', season: 'ALL', themes: ['CASUAL', 'FORMAL'] },
    { title: '棉质短裤', priceCents: 9900, color: '#d1d5db', season: 'SUMMER', themes: ['SPORT', 'CASUAL'] },
    { title: 'A 字半身裙', priceCents: 13900, color: '#fce7f3', season: 'SPRING', themes: ['CASUAL'] },
  ],
  OUTER: [
    { title: '休闲风衣', priceCents: 39900, color: '#e7d8c4', season: 'SPRING', themes: ['FORMAL', 'CASUAL'] },
    { title: '立领夹克', priceCents: 29900, color: '#d1d5db', season: 'AUTUMN', themes: ['CASUAL', 'SPORT'] },
    { title: '夹棉外套', priceCents: 49900, color: '#e5e7eb', season: 'WINTER', themes: ['CASUAL'] },
    { title: '轻薄羽绒服', priceCents: 69900, color: '#93c5fd', season: 'WINTER', themes: ['SPORT', 'CASUAL'] },
  ],
  SHOES: [
    { title: '轻便运动鞋', priceCents: 25900, color: '#f3f4f6', season: 'ALL', themes: ['SPORT'] },
    { title: '休闲板鞋', priceCents: 22900, color: '#d1d5db', season: 'ALL', themes: ['CASUAL'] },
    { title: '短靴', priceCents: 32900, color: '#8b5e3c', season: 'WINTER', themes: ['FORMAL', 'CASUAL'] },
    { title: '透气凉鞋', priceCents: 13900, color: '#e7d8c4', season: 'SUMMER', themes: ['CASUAL'] },
  ],
  ACCESSORY: [
    { title: '皮质腰带', priceCents: 8900, color: '#8b5e3c', season: 'ALL', themes: ['FORMAL', 'CASUAL'] },
    { title: '针织围巾', priceCents: 11900, color: '#e5e7eb', season: 'WINTER', themes: ['CASUAL'] },
    { title: '棒球帽', priceCents: 9900, color: '#d1d5db', season: 'ALL', themes: ['SPORT', 'CASUAL'] },
    { title: '通勤托特包', priceCents: 18900, color: '#e7d8c4', season: 'ALL', themes: ['FORMAL'] },
  ],
  DRESS: [{ title: '连衣裙', priceCents: 25900, color: '#fce7f3', season: 'SPRING', themes: ['CASUAL'] }],
  OTHER: [],
}

function mockId(category: ClothCategory, index: number): string {
  return `mock-${category}-${index}`
}

function makeMockProduct(category: ClothCategory, index: number, item: MockPoolItem): MockProduct {
  return { id: mockId(category, index), category, ...item }
}

// ---------- 方案数据结构 ----------

export interface OutfitPiece {
  slot: Slot
  label: string
  source: 'wardrobe' | 'mock'
  clothId?: string
  imageBlob?: Blob
  product?: MockProduct
}

export interface RecommendedOutfit {
  id: string
  title: string
  theme: ThemeKey
  reason: string
  pieces: OutfitPiece[]
  /** 这套方案里衣橱缺失、由 mock 商品补上的单品 */
  missing: MockProduct[]
}

export interface RecommendInput {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
}

// ---------- 随机数（seed 可控，换一批时换 seed 即可重排） ----------

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 季节是否适配当前温度档 */
function seasonFits(season: Season, band: TempBand): boolean {
  if (season === 'ALL') return true
  if (band === 'HOT' || band === 'WARM') return season === 'SUMMER' || season === 'SPRING'
  if (band === 'CHILLY' || band === 'FREEZING') return season === 'WINTER'
  return season === 'AUTUMN' || season === 'SPRING'
}

/** 给衣橱候选打分：风格命中优先，季节适配次之，少穿的优先 */
function scoreCloth(cloth: WardrobeRecord, theme: Theme, band: TempBand): number {
  let score = 0
  if (cloth.style === theme.style) score += 2
  if (seasonFits(cloth.season, band)) score += 1
  score -= Math.min(cloth.wornCount, 5) * 0.1
  return score
}

function pickWardrobe(
  slot: Slot,
  clothes: WardrobeRecord[],
  theme: Theme,
  band: TempBand,
  used: Set<string>,
  rand: () => number,
): WardrobeRecord | undefined {
  const eligible = clothes
    .filter((c) => SLOT_CATEGORY[slot].includes(c.category) && !used.has(c.id))
    .map((c) => ({ c, score: scoreCloth(c, theme, band) }))
    .sort((a, b) => b.score - a.score)
  if (eligible.length === 0) return undefined
  // 打分最高的前 2 名里随机，避免每次结果完全一样
  const top = eligible.slice(0, Math.min(2, eligible.length))
  const picked = top[Math.floor(rand() * top.length)].c
  return picked
}

function pickMock(
  category: ClothCategory,
  band: TempBand,
  theme: Theme,
  rand: () => number,
): MockProduct {
  const pool = MOCK_POOL[category] ?? []
  const scored = pool
    .map((item, index) => ({
      item,
      index,
      score: (item.themes.includes(theme.key) ? 2 : 0) + (seasonFits(item.season, band) ? 1 : 0),
    }))
    .sort((a, b) => b.score - a.score)
  const top = scored.slice(0, Math.min(2, scored.length))
  const picked = top[Math.floor(rand() * top.length)]
  return makeMockProduct(category, picked.index, picked.item)
}

// ---------- 场景选择器（纯本地规则；场景映射到既有主题，不调 AI） ----------

export type SceneKey = 'COMMUTE' | 'DATE' | 'INTERVIEW' | 'SPORT'

export interface Scene {
  key: SceneKey
  label: string
  /** 映射到既有主题，有衣橱时按该主题打分组合已有衣物 */
  theme: ThemeKey
  /** 场景一句话定位，展示在公式卡上 */
  tagline: string
}

export const SCENES: Scene[] = [
  { key: 'COMMUTE', label: '通勤', theme: 'FORMAL', tagline: '利落耐看，适合日常上班' },
  { key: 'DATE', label: '约会', theme: 'CASUAL', tagline: '干净精致，带一点松弛感' },
  { key: 'INTERVIEW', label: '面试', theme: 'FORMAL', tagline: '稳重得体，避开运动感' },
  { key: 'SPORT', label: '运动', theme: 'SPORT', tagline: '轻便透气，方便活动' },
]

/** 各场景的配色 / 场合约束；选中场景后覆盖温度档默认规则 */
const SCENE_RULE: Record<SceneKey, string> = {
  COMMUTE: '配色沉稳不张扬，全身不超过三色',
  DATE: '干净清爽，用一件小面积亮色点睛',
  INTERVIEW: '版型合身端庄，避免运动面料与大 logo',
  SPORT: '速干透气优先，鞋子选有支撑的运动鞋',
}

// ---------- 冷启动公式方案（空衣橱：纯本地规则，不调 AI、不含 mock 商品 / 价格 / 链接） ----------

export interface FormulaPiece {
  slot: Slot
  /** 品类公式文案，如「衬衫或薄毛衣」 */
  label: string
}

export interface FormulaOutfit {
  band: TempBand
  bandLabel: string
  /** 天气一行：城市 · 温度 · 状况 */
  weatherLine: string
  /** 按温度档给出的品类公式槽位 */
  pieces: FormulaPiece[]
  /** 一条配色 / 场合规则 */
  rule: string
  /** 选中的场景（未选场景时为空） */
  sceneKey?: SceneKey
  sceneLabel?: string
  tagline?: string
}

/** 各温度档的品类公式与一条穿衣规则；文案中性，不出现品牌、价格与商品图 */
const FORMULA_BY_BAND: Record<TempBand, { pieces: FormulaPiece[]; rule: string }> = {
  HOT: {
    pieces: [
      { slot: 'TOP', label: '透气短袖 T 恤或薄衬衫' },
      { slot: 'BOTTOM', label: '短裤或薄长裤' },
      { slot: 'SHOES', label: '透气凉鞋或轻便运动鞋' },
    ],
    rule: '浅色透气为主，避免叠穿闷热',
  },
  WARM: {
    pieces: [
      { slot: 'TOP', label: '短袖或薄长袖' },
      { slot: 'BOTTOM', label: '长裤或半身裙' },
      { slot: 'SHOES', label: '板鞋或休闲鞋' },
    ],
    rule: '全身不超过三色，同色系更利落',
  },
  MILD: {
    pieces: [
      { slot: 'TOP', label: '衬衫或薄毛衣' },
      { slot: 'BOTTOM', label: '直筒裤' },
      { slot: 'OUTER', label: '薄外套或风衣' },
      { slot: 'SHOES', label: '休闲鞋' },
    ],
    rule: '上浅下深，整体压得住身形',
  },
  COOL: {
    pieces: [
      { slot: 'TOP', label: '毛衣或厚长袖' },
      { slot: 'BOTTOM', label: '长裤' },
      { slot: 'OUTER', label: '夹克或厚风衣' },
      { slot: 'SHOES', label: '休闲鞋或短靴' },
    ],
    rule: '分层叠穿，内搭比外套浅一阶',
  },
  CHILLY: {
    pieces: [
      { slot: 'TOP', label: '保暖内衣加毛衣' },
      { slot: 'BOTTOM', label: '厚长裤' },
      { slot: 'OUTER', label: '棉服或大衣' },
      { slot: 'SHOES', label: '短靴' },
    ],
    rule: '重点保暖，围巾帽子呼应外套颜色',
  },
  FREEZING: {
    pieces: [
      { slot: 'TOP', label: '保暖内衣加厚毛衣' },
      { slot: 'BOTTOM', label: '加绒长裤' },
      { slot: 'OUTER', label: '羽绒服或厚大衣' },
      { slot: 'SHOES', label: '保暖短靴' },
    ],
    rule: '防寒为主，内紧外松留一层空气',
  },
}

/** 空衣橱冷启动：按天气温度档生成一套可照抄的品类公式，纯本地规则；可叠加场景约束 */
export function buildFormulaOutfit(weather: WeatherInfo, sceneKey?: SceneKey): FormulaOutfit {
  const band = bandOf(weather.temperature)
  const formula = FORMULA_BY_BAND[band]
  const scene = SCENES.find((s) => s.key === sceneKey)
  return {
    band,
    bandLabel: bandInfo(band).label,
    weatherLine: `${weather.city} · ${weather.temperature}℃ ${weather.conditionLabel}`,
    pieces: formula.pieces,
    rule: scene ? SCENE_RULE[scene.key] : formula.rule,
    sceneKey: scene?.key,
    sceneLabel: scene?.label,
    tagline: scene?.tagline,
  }
}

/** 生成推荐理由：天气 + 温度档要点 + 主题 */
function reasonOf(weather: WeatherInfo, band: TempBand, theme: Theme): string {
  const info = bandInfo(band)
  const parts: string[] = [`今天 ${weather.temperature}℃ ${weather.conditionLabel}，${info.desc}`]
  switch (weather.condition) {
    case 'RAIN':
      parts.push('有雨，外套选防水面料、出门带伞')
      break
    case 'SNOW':
      parts.push('有雪，穿防滑鞋并分层保暖')
      break
    case 'STORM':
      parts.push('雷暴天气，选防风防水外套')
      break
    default:
      break
  }
  if (weather.windSpeed >= 20) parts.push('风较大，优先防风款')
  if (weather.humidity >= 70) parts.push('湿度偏高，选透气速干面料')
  return `${theme.label}：${parts.join('，')}。`
}

/**
 * 生成 3 套搭配方案。
 * @param seed 换一批时传入新的 seed，用于重排候选与 mock 选取
 */
export function generateOutfits({ weather, clothes }: RecommendInput, seed = 0): RecommendedOutfit[] {
  const band = bandOf(weather.temperature)
  const slots = SLOTS_BY_BAND[band]
  const rand = mulberry32(seed + 1)
  const used = new Set<string>()

  return THEMES.map((theme) => {
    const pieces: OutfitPiece[] = []
    const missing: MockProduct[] = []

    for (const slot of slots) {
      const cloth = pickWardrobe(slot, clothes, theme, band, used, rand)
      if (cloth) {
        used.add(cloth.id)
        pieces.push({
          slot,
          label: cloth.name,
          source: 'wardrobe',
          clothId: cloth.id,
          imageBlob: cloth.imageBlob,
        })
      } else {
        const product = pickMock(SLOT_CATEGORY[slot][0], band, theme, rand)
        missing.push(product)
        pieces.push({ slot, label: product.title, source: 'mock', product })
      }
    }

    return {
      id: `outfit-${theme.key}-${seed}`,
      title: theme.label,
      theme: theme.key,
      reason: reasonOf(weather, band, theme),
      pieces,
      missing,
    }
  })
}

/** 按 id 查 mock 商品（商品详情占位页用）；未命中返回 null */
export function findMockProduct(id: string): MockProduct | null {
  for (const [category, list] of Object.entries(MOCK_POOL)) {
    for (let index = 0; index < list.length; index += 1) {
      const product = makeMockProduct(category as ClothCategory, index, list[index])
      if (product.id === id) return product
    }
  }
  return null
}

/** 价格（分）→ 展示文案，如 ¥79.00 */
export function formatPrice(priceCents: number): string {
  return `¥${(priceCents / 100).toFixed(2)}`
}

// ---------- 衣橱三态分流（批四） ----------
// 空衣橱 = 公式主导（A）；有实拍但凑不满一个完整公式 = 半衣橱（B）；实拍凑得满 = 满衣橱（C）。
// 判定只按当前温度档槽位的品类 + 季节适配数学匹配，不设人为件数阈值；pickWardrobe 满衣橱组合逻辑不动。

export type WardrobeState = 'EMPTY' | 'PARTIAL' | 'FULL'

export interface FitSlot {
  slot: Slot
  /** 该槽位命中的实拍件；null 表示衣橱无候选 */
  cloth: WardrobeRecord | null
}

/** 逐槽选最优实拍候选：品类命中 + 季节适配打分；判定用，不消费已选集合、不补 mock */
function bestForSlot(slot: Slot, clothes: WardrobeRecord[], band: TempBand): WardrobeRecord | null {
  const eligible = clothes.filter((c) => SLOT_CATEGORY[slot].includes(c.category))
  if (eligible.length === 0) return null
  const neutral: Theme = { key: 'CASUAL', label: '日常休闲', style: 'CASUAL' }
  return eligible
    .map((c) => ({ c, score: scoreCloth(c, neutral, band) }))
    .sort((a, b) => b.score - a.score)[0]?.c ?? null
}

/** 当前档位每个槽位的实拍命中明细（判定与混合卡平铺共用） */
export function fitSlots(weather: WeatherInfo, clothes: WardrobeRecord[]): FitSlot[] {
  const band = bandOf(weather.temperature)
  return SLOTS_BY_BAND[band].map((slot) => ({ slot, cloth: bestForSlot(slot, clothes, band) }))
}

/** 衣橱三态：EMPTY 无实拍；FULL 全部必需槽位都有实拍候选；PARTIAL 介于两者之间 */
export function classifyWardrobe(weather: WeatherInfo, clothes: WardrobeRecord[]): WardrobeState {
  if (clothes.length === 0) return 'EMPTY'
  const slots = fitSlots(weather, clothes)
  const matched = slots.filter((s) => s.cloth).length
  if (matched === slots.length) return 'FULL'
  return 'PARTIAL'
}

/** PARTIAL 内部分档：有命中件但缺槽 → B1 混合拼图；一件都凑不上 → B2 降级 A 线 */
export function partialKind(weather: WeatherInfo, clothes: WardrobeRecord[]): 'B1' | 'B2' {
  const slots = fitSlots(weather, clothes)
  return slots.some((s) => s.cloth) ? 'B1' : 'B2'
}

/** 缺口槽取一件 mock（仅挂缺口补充位，不主导推荐）；主题键由调用方按场景传入 */
export type ThemeKeyExport = 'CASUAL' | 'FORMAL' | 'SPORT'

const THEME_BY_KEY: Record<ThemeKeyExport, Theme> = {
  CASUAL: THEMES[0],
  FORMAL: THEMES[1],
  SPORT: THEMES[2],
}

export function mockForSlot(
  slot: Slot,
  band: TempBand,
  themeKey: ThemeKeyExport,
  seed = 0,
): MockProduct {
  const rand = mulberry32(seed + 1)
  return pickMock(SLOT_CATEGORY[slot][0], band, THEME_BY_KEY[themeKey], rand)
}


