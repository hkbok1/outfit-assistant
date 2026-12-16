// 穿搭推荐规则引擎：基于气温区间 + 天气状况 + 风格标签，结合衣橱已有衣物生成搭配方案。
// 当前输出为规则 + mock 商品，不接真实 AI 接口；天气与衣橱数据均由调用方传入，不重复请求。
import type { BodyProfile, ClothCategory, Pattern, Season } from '../types/models'
import type { WeatherInfo } from './weather'
import type { WardrobeRecord } from './wardrobe-store'
import { judgeFit } from './fit'
import { coordination, silhouetteScore, sceneAllows } from './aesthetic'
import { colorLabel } from './tagging'
import { resolveCardOutfit } from '../../scripts/outfit-selection.mjs'
import type { StyleAdjustment } from './style-prefs'
import {
  hardPreferenceTopics,
  isComboRejected,
  normalizeOutfitKey,
  softPreferenceTopics,
} from './preference-store'

/** 规则口径版本：配置指纹的一部分，出问题可定位是哪一版规则生成的搭配 */
export const RULE_VERSION = 'prefs-v1'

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
export const SLOTS_BY_BAND: Record<TempBand, Slot[]> = {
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
    /** 占位色块（内联 backgroundColor） */
  color: string
  season: Season
}

/** 选品 / 补缺性别口径；与档案 BodyProfile.gender 对齐 */
export type Gender = 'MALE' | 'FEMALE' | 'UNSPECIFIED'

type MockPoolItem = Omit<MockProduct, 'id' | 'category'> & {
  themes: ThemeKey[]
  /** 专属性别：缺省为中性通用；标记后只在对应性别口径下补缺 */
  gender?: 'MALE' | 'FEMALE'
}

const MOCK_POOL: Record<ClothCategory, MockPoolItem[]> = {
  TOP: [
    { title: '基础款短袖 T 恤', color: '#f3f4f6', season: 'SUMMER', themes: ['CASUAL', 'SPORT'] },
    { title: '长袖休闲衬衫', color: '#dbeafe', season: 'SPRING', themes: ['CASUAL', 'FORMAL'] },
    { title: '针织毛衣', color: '#e5e7eb', season: 'AUTUMN', themes: ['CASUAL'] },
    { title: '连帽卫衣', color: '#f5f5f4', season: 'AUTUMN', themes: ['CASUAL', 'SPORT'] },
  ],
  BOTTOM: [
    { title: '直筒牛仔裤', color: '#bfdbfe', season: 'ALL', themes: ['CASUAL'] },
    { title: '休闲长裤', color: '#e7d8c4', season: 'ALL', themes: ['CASUAL', 'FORMAL'] },
    { title: '棉质短裤', color: '#d1d5db', season: 'SUMMER', themes: ['SPORT', 'CASUAL'] },
    { title: '直筒西裤', color: '#d6d3d1', season: 'ALL', themes: ['FORMAL', 'CASUAL'], gender: 'MALE' },
    { title: '工装短裤', color: '#c7d2fe', season: 'SUMMER', themes: ['SPORT', 'CASUAL'], gender: 'MALE' },
    { title: 'A 字半身裙', color: '#fce7f3', season: 'SPRING', themes: ['CASUAL'], gender: 'FEMALE' },
  ],
  OUTER: [
    { title: '休闲风衣', color: '#e7d8c4', season: 'SPRING', themes: ['FORMAL', 'CASUAL'] },
    { title: '立领夹克', color: '#d1d5db', season: 'AUTUMN', themes: ['CASUAL', 'SPORT'] },
    { title: '夹棉外套', color: '#e5e7eb', season: 'WINTER', themes: ['CASUAL'] },
    { title: '轻薄羽绒服', color: '#93c5fd', season: 'WINTER', themes: ['SPORT', 'CASUAL'] },
  ],
  SHOES: [
    { title: '轻便运动鞋', color: '#f3f4f6', season: 'ALL', themes: ['SPORT'] },
    { title: '休闲板鞋', color: '#d1d5db', season: 'ALL', themes: ['CASUAL'] },
    { title: '短靴', color: '#8b5e3c', season: 'WINTER', themes: ['FORMAL', 'CASUAL'] },
    { title: '透气凉鞋', color: '#e7d8c4', season: 'SUMMER', themes: ['CASUAL'] },
    { title: '商务休闲皮鞋', color: '#78716c', season: 'ALL', themes: ['FORMAL', 'CASUAL'], gender: 'MALE' },
  ],
  ACCESSORY: [
    { title: '皮质腰带', color: '#8b5e3c', season: 'ALL', themes: ['FORMAL', 'CASUAL'] },
    { title: '针织围巾', color: '#e5e7eb', season: 'WINTER', themes: ['CASUAL'] },
    { title: '棒球帽', color: '#d1d5db', season: 'ALL', themes: ['SPORT', 'CASUAL'] },
    { title: '帆布腰带', color: '#8b5e3c', season: 'ALL', themes: ['FORMAL', 'CASUAL'], gender: 'MALE' },
    { title: '通勤托特包', color: '#e7d8c4', season: 'ALL', themes: ['FORMAL'], gender: 'FEMALE' },
  ],
  DRESS: [{ title: '连衣裙', color: '#fce7f3', season: 'SPRING', themes: ['CASUAL'], gender: 'FEMALE' }],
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
  profile?: BodyProfile | null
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

/** FNV-1a 配置指纹：规则口径 + 场景/偏好/采样参数摘要，便于回归定位 */
function configFingerprint(input: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return `fp-${(hash >>> 0).toString(16)}`
}

/** 季节是否适配当前温度档 */
function seasonFits(season: Season, band: TempBand): boolean {
  if (season === 'ALL') return true
  if (band === 'HOT' || band === 'WARM') return season === 'SUMMER' || season === 'SPRING'
  if (band === 'CHILLY' || band === 'FREEZING') return season === 'WINTER'
  return season === 'AUTUMN' || season === 'SPRING'
}

/** 选款外层信号：冷却（本周已穿，降权不剔除）、曝光（新入库，加权）、软偏好（只排序不剔除） */
export interface ScoreExtra {
  recentPicks?: Set<string>
  recentAdditions?: Set<string>
  softTopics?: Set<string>
}

/** 给衣橱候选打分：风格命中优先，季节适配次之，少穿的优先；有档案时合身度参与降权；微调倾向叠加加权 */
function scoreCloth(
  cloth: WardrobeRecord,
  theme: Theme,
  band: TempBand,
  profile?: BodyProfile | null,
  preference?: StyleAdjustment | null,
  extra?: ScoreExtra,
): number {
  let score = 0
  if (cloth.style === theme.style) score += 2
  if (seasonFits(cloth.season, band)) score += 1
  score -= Math.min(cloth.wornCount, 5) * 0.1
  score -= Math.min(cloth.skippedCount ?? 0, 5) * 0.2
  if (preference === 'CASUAL' && cloth.style === 'CASUAL') score += 2.5
  if (preference === 'FORMAL' && cloth.style === 'FORMAL') score += 2.5
  if (preference === 'YOUNG') {
    if (['CASUAL', 'STREET', 'SWEET', 'SPORT'].includes(cloth.style)) score += 2
    if (cloth.style === 'FORMAL') score -= 1.5
  }
  // 软偏好（AI 推断）：只影响排序，不剔除候选
  if (extra?.softTopics?.has(cloth.style)) score += 1.5
  // 近期冷却：7 天内推荐过的单品降权，不直接剔除
  if (extra?.recentPicks?.has(cloth.id)) score -= 0.5
  // 新入库曝光：调用方显式传入的新件优先；尚未穿过/跳过过的新件同样小幅加权
  if (extra?.recentAdditions?.has(cloth.id)) score += 0.8
  else if (cloth.wornCount === 0 && (cloth.skippedCount ?? 0) === 0) score += 0.5
  if (profile) {
    const fit = judgeFit({
      category: cloth.category,
      sizeParsed: cloth.sizeParsed,
      sizeLabel: cloth.sizeLabel,
      profile,
    })
    if (fit.verdict === 'TIGHT') score -= 3
    else if (fit.verdict === 'LOOSE') score -= 1
  }
  return score
}

function pickWardrobe(
  slot: Slot,
  clothes: WardrobeRecord[],
  theme: Theme,
  band: TempBand,
  used: Set<string>,
  rand: () => number,
  profile?: BodyProfile | null,
): WardrobeRecord | undefined {
  const eligible = clothes
    .filter((c) => SLOT_CATEGORY[slot].includes(c.category) && !used.has(c.id))
    .map((c) => ({ c, score: scoreCloth(c, theme, band, profile) }))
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
  gender: Gender = 'UNSPECIFIED',
): MockProduct {
  const all = MOCK_POOL[category] ?? []
  const matchesGender = (item: MockPoolItem) => {
    if (!item.gender || gender === 'UNSPECIFIED') return true
    return item.gender === gender
  }
  // 性别口径过滤；某槽过滤为空时回退全量，避免男/女用户个别槽位无补缺可选
  let pool = all.filter(matchesGender)
  if (pool.length === 0) pool = all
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

// 场景场合禁忌（正装 / 居家 / 鞋履等硬剔除）集中在 `scripts/outfit-selection.mjs` 的 SCENE_REQUIRE；
// 风格微调只在场景允许的单品范围内加权，不会把被场景禁忌剔除的正装顶出来。

// ---------- 冷启动公式方案（空衣橱：纯本地规则，不调 AI、不含 mock 商品 / 价格 / 链接） ----------

export interface FormulaPiece {
  slot: Slot
  /** 具体单品文案；与右图同源于 resolveCardOutfit */
  label: string
  /** 单品资产名；缺口插画也取这一份 */
  asset?: string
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

/**
 * 各温度档的品类公式与一条穿衣规则；文案中性，不出现品牌、价格与商品图。
 * 【护栏】本表文案只可作为空衣橱冷启动的通用穿衣提示，禁止作为「针对这一套」的搭配理由输出；
 * 满衣橱 / 半衣橱路径的理由必须由实际选中的单品推导（见 outfit-reason.ts），不得复用本表句子。
 */
const FORMULA_RULES: Record<TempBand, string> = {
  HOT: '浅色透气为主，避免叠穿闷热',
  WARM: '全身不超过三色，同色系更利落',
  MILD: '上浅下深，整体压得住身形',
  COOL: '分层叠穿，内搭比外套浅一阶',
  CHILLY: '重点保暖，围巾帽子呼应外套颜色',
  FREEZING: '防寒为主，内紧外松留一层空气',
}

/**
 * 空衣橱冷启动：按天气温度档生成一套可照抄的品类公式，纯本地规则；可叠加场景约束。
 * 【护栏】本函数产出的 rule 仅供空衣橱 / 冷启动公式卡（FormulaOutfitCard）使用；
 * 满衣橱（FlatOutfitCard）与半衣橱（MixedOutfitCard）路径不得复用其 rule 作为搭配理由，
 * 理由须由实际单品推导（outfit-reason.ts）。
 */
export function buildFormulaOutfit(
  weather: WeatherInfo,
  sceneKey?: SceneKey,
  gender?: Gender,
): FormulaOutfit {
  const band = bandOf(weather.temperature)
  const card = resolveCardOutfit(band, sceneKey, gender)
  const scene = SCENES.find((s) => s.key === sceneKey)
  return {
    band,
    bandLabel: bandInfo(band).label,
    weatherLine: `${weather.city} · ${weather.temperature}℃ ${weather.conditionLabel}`,
    pieces: card.pieces,
    rule: scene ? SCENE_RULE[scene.key] : FORMULA_RULES[band],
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
export function generateOutfits({ weather, clothes, profile }: RecommendInput, seed = 0): RecommendedOutfit[] {
  const band = bandOf(weather.temperature)
  const slots = SLOTS_BY_BAND[band]
  const rand = mulberry32(seed + 1)
  const used = new Set<string>()
  const gender = (profile?.gender as Gender | undefined) ?? 'UNSPECIFIED'

  return THEMES.map((theme) => {
    const pieces: OutfitPiece[] = []
    const missing: MockProduct[] = []

    for (const slot of slots) {
      const cloth = pickWardrobe(slot, clothes, theme, band, used, rand, profile)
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
        const product = pickMock(SLOT_CATEGORY[slot][0], band, theme, rand, gender)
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
function bestForSlot(
  slot: Slot,
  clothes: WardrobeRecord[],
  band: TempBand,
  profile?: BodyProfile | null,
): WardrobeRecord | null {
  const eligible = clothes.filter((c) => SLOT_CATEGORY[slot].includes(c.category))
  if (eligible.length === 0) return null
  const neutral: Theme = { key: 'CASUAL', label: '日常休闲', style: 'CASUAL' }
  return eligible
    .map((c) => ({ c, score: scoreCloth(c, neutral, band, profile) }))
    .sort((a, b) => b.score - a.score)[0]?.c ?? null
}

export interface OutfitCandidate {
  slots: FitSlot[]
  plan: { slot: Slot; label: string; color?: string }[]
  itemIds: string[]
  score: number
  outfitKey: string
  /** 配置指纹：规则版本 + 场景/偏好/seed 的哈希，定位是哪一版规则生成的这套搭配 */
  fingerprint?: string
}

function topForSlot(
  slot: Slot,
  clothes: WardrobeRecord[],
  band: TempBand,
  profile?: BodyProfile | null,
  limit = 3,
  sceneKey?: SceneKey,
  preference?: StyleAdjustment | null,
  extra?: ScoreExtra,
  hardTopics?: Set<string>,
): WardrobeRecord[] {
  const neutral: Theme = { key: 'CASUAL', label: '日常休闲', style: 'CASUAL' }
  return clothes
    .filter(
      (c) =>
        SLOT_CATEGORY[slot].includes(c.category) &&
        sceneAllows(c.name, c.category, sceneKey, c.homeWear, c.color) &&
        // 硬约束：用户手写偏好必须满足；硬主题非空时，风格不在其中的单品直接剔除
        (!hardTopics || hardTopics.size === 0 || hardTopics.has(c.style)),
    )
    .map((c) => ({ c, score: scoreCloth(c, neutral, band, profile, preference, extra) }))
    .sort((a, b) => b.score - a.score || b.c.createdAt - a.c.createdAt)
    .slice(0, limit)
    .map((x) => x.c)
}

/** 响纹档位：满印/条纹/格纹；贴布小图案(DECAL)与纯色(SOLID)视同准纯色，不占花纹名额 */
const LOUD_PATTERNS = new Set<Pattern>(['ALLOVER', 'STRIPE', 'CHECK'])
/** 花纹名额只统计上装/下装/外套三槽；包/帽/围巾/鞋等配饰不计 */
const PATTERN_COUNT_CATEGORIES = new Set<ClothCategory>(['TOP', 'BOTTOM', 'OUTER'])

/** 花纹禁配：三槽内响纹任意两件同现（含同类叠加与条纹×格纹）即判冲突 */
function hasPatternClash(pieces: (WardrobeRecord | null)[]): boolean {
  const loud = pieces.filter(
    (c) => c && PATTERN_COUNT_CATEGORIES.has(c.category) && LOUD_PATTERNS.has(c.pattern ?? 'SOLID'),
  )
  return loud.length >= 2
}

/** 候选重排可选条件：排除已推组合、seed 扰动轮换、微调倾向加权、组合拉黑、冷却/曝光信号 */
export interface CandidateOptions {
  excludeKeys?: string[]
  seed?: number
  preference?: StyleAdjustment | null
  /** 组合级拉黑：被踩过的整套签名（否决整套，不连带否决单品） */
  blockedCombos?: string[]
  /** 本周已穿单品 id：冷却降权，不剔除 */
  recentPicks?: string[]
  /** 新入库单品 id：加权曝光 */
  recentAdditions?: string[]
}

/**
 * 联合选款：每主槽 top-3，组合 ≤81；Σ槽位分 + 配色 bonus + 廓形分；
 * 非中性族>1 的组合直接判死；确定性排序，seed 仅在同分间做小幅扰动轮换。
 */
export function outfitCandidates(
  weather: WeatherInfo,
  clothes: WardrobeRecord[],
  profile?: BodyProfile | null,
  sceneKey?: SceneKey,
  opts?: CandidateOptions,
): OutfitCandidate[] {
  const band = bandOf(weather.temperature)
  const allSlots = SLOTS_BY_BAND[band]
  if (clothes.length === 0) return []
  const mainSlots = allSlots.slice(0, 4)
  const accessorySlot = allSlots[4]
  const exclude = new Set(opts?.excludeKeys ?? [])
  const preference = opts?.preference ?? null

  // 组合级拉黑：调用方传入的被踩整套 + 偏好表里的墓碑组合，归一化后比对
  const blocked = new Set((opts?.blockedCombos ?? []).map((k) => normalizeOutfitKey(k)))
  // 软硬分层：user 手写 = 硬约束（剔除不满足的单品）；inferred 推断 = 软加权（只排序）
  const hardTopics = new Set(hardPreferenceTopics())
  const softTopics = new Set(softPreferenceTopics())
  const extra: ScoreExtra = {
    recentPicks: new Set(opts?.recentPicks ?? []),
    recentAdditions: new Set(opts?.recentAdditions ?? []),
    softTopics,
  }
  const fingerprint = configFingerprint(
    [
      RULE_VERSION,
      band,
      sceneKey ?? '',
      preference ?? '',
      [...hardTopics].sort().join(','),
      [...softTopics].sort().join(','),
      opts?.seed ?? 0,
    ].join('|'),
  )

  const choices = mainSlots.map((slot) =>
    topForSlot(slot, clothes, band, profile, 3, sceneKey, preference, extra, hardTopics),
  )
  if (choices.some((list) => list.length === 0)) {
    // 有主槽无候选时，仍返回已能凑出的部分，交给上层判 B1/B2
    for (let i = 0; i < choices.length; i += 1) if (choices[i].length === 0) choices[i] = [null as never]
  }
  const accessoryChoices = accessorySlot
    ? topForSlot(accessorySlot, clothes, band, profile, 1, sceneKey, preference, extra, hardTopics)
    : []
  const formula = buildFormulaOutfit(weather, sceneKey, profile?.gender)
  const results: OutfitCandidate[] = []
  const walk = (index: number, picked: (WardrobeRecord | null)[]) => {
    if (index === choices.length) {
      // 主槽全被场景过滤空：返回空，让上层走“暂无适合单品”的诚实回退
      if (picked.every((item) => !item) && !accessoryChoices[0]) return
      const withAcc = [...picked, accessoryChoices[0] ?? null]
      const coordItems = withAcc
        .filter((c): c is WardrobeRecord => Boolean(c))
        .map((c) => ({ color: c.color, pattern: c.pattern }))
      const coord = coordination(coordItems)
      if (!coord.valid) return
      // 花纹禁配：上装/下装/外套三槽里满印/条纹/格纹任意两件同现即剔除；贴布小图案与纯色不占名额，配饰不计
      if (hasPatternClash(withAcc)) return
      const names = new Map<Slot, string>()
      withAcc.forEach((c, i) => {
        if (c) names.set(allSlots[i], c.name)
      })
      const sil = silhouetteScore({
        top: names.get('TOP'),
        bottom: names.get('BOTTOM'),
        outer: names.get('OUTER'),
      })
      const itemScore = withAcc.reduce(
        (sum, c) =>
          sum +
          (c
            ? scoreCloth(c, { key: 'CASUAL', label: '日常休闲', style: 'CASUAL' }, band, profile, preference, extra)
            : 0),
        0,
      )
      const slots: FitSlot[] = allSlots.map((slot, i) => ({ slot, cloth: withAcc[i] ?? null }))
      const plan = allSlots.map((slot) => {
        const cloth = withAcc[allSlots.indexOf(slot)]
        const formulaPiece = formula.pieces.find((p) => p.slot === slot)
        return {
          slot,
          label: cloth?.name ?? formulaPiece?.label ?? '待补充',
          color: cloth ? colorLabel(cloth.color) : undefined,
        }
      })
      const outfitKey = plan.map((p) => `${p.slot}:${p.label}`).join('|')
      if (exclude.has(outfitKey)) return
      // 组合级硬黑名单：被踩整套与墓碑组合不再出现
      if (blocked.has(normalizeOutfitKey(outfitKey)) || isComboRejected(outfitKey)) return
      results.push({
        slots,
        plan,
        itemIds: withAcc.filter((c): c is WardrobeRecord => Boolean(c)).map((c) => c.id),
        score: itemScore + coord.bonus + sil,
        outfitKey,
        fingerprint,
      })
      return
    }
    for (const item of choices[index]) walk(index + 1, [...picked, item])
  }
  walk(0, [])
  const seen = new Set<string>()
  const rand = mulberry32((opts?.seed ?? 0) + 7)
  return results
    .map((c) => ({ ...c, score: c.score + (rand() - 0.5) * 0.3 }))
    .sort((a, b) => b.score - a.score || a.outfitKey.localeCompare(b.outfitKey))
    .filter((c) => {
      if (seen.has(c.outfitKey)) return false
      seen.add(c.outfitKey)
      return true
    })
    .slice(0, 6)
}

/** 按槽位给实拍件写一句作用；只点实拍件，缺口件不参与逐件理由 */
export function pieceRole(slot: Slot, name: string): string {
  const longOuter = /长款|大衣|风衣|长外套|maxi|long/i.test(name)
  switch (slot) {
    case 'TOP':
      return `${name} 打底，贴身这一层`
    case 'BOTTOM':
      return `${name} 压住下半身，比例更稳`
    case 'OUTER':
      return longOuter ? `${name} 留出内搭层次` : `${name} 分层挡风保暖`
    case 'SHOES':
      return `${name} 跟上这个场合`
    case 'ACCESSORY':
      return `${name} 做小面积颜色呼应`
    default:
      return name
  }
}

/**
 * 本地规则逐件理由：总起一句 + 逐件点名单品及其在这套里的作用。
 * 作为 AI 不可用 / 校验不通过时的降级文案；禁止无主语模板话。
 */
export function reasonForCandidate(candidate: OutfitCandidate, weather: WeatherInfo): string {
  const band = bandInfo(bandOf(weather.temperature))
  const pieces = candidate.slots
    .filter((s) => s.cloth)
    .map((s) => pieceRole(s.slot, s.cloth!.name))
  const lead = `今天 ${weather.temperature}℃ ${weather.conditionLabel}，${band.desc}。`
  return pieces.length > 0 ? `${lead}${pieces.join('；')}。` : lead
}

/** 当前档位每个槽位的实拍命中明细；优先联合选款的 combo[0] */
export function fitSlots(
  weather: WeatherInfo,
  clothes: WardrobeRecord[],
  profile?: BodyProfile | null,
  sceneKey?: SceneKey,
): FitSlot[] {
  const band = bandOf(weather.temperature)
  const candidates = outfitCandidates(weather, clothes, profile, sceneKey)
  if (candidates[0]) return candidates[0].slots
  return SLOTS_BY_BAND[band].map((slot) => ({
    slot,
    cloth: bestForSlot(slot, clothes, band, profile),
  }))
}

/** 衣橱三态：EMPTY 无实拍；FULL 全部必需槽位都有实拍候选；PARTIAL 介于两者之间 */
export function classifyWardrobe(
  weather: WeatherInfo,
  clothes: WardrobeRecord[],
  profile?: BodyProfile | null,
): WardrobeState {
  if (clothes.length === 0) return 'EMPTY'
  const slots = fitSlots(weather, clothes, profile)
  const matched = slots.filter((s) => s.cloth).length
  if (matched === slots.length) return 'FULL'
  return 'PARTIAL'
}

/** PARTIAL 内部分档：有命中件但缺槽 → B1 混合拼图；一件都凑不上 → B2 降级 A 线 */
export function partialKind(
  weather: WeatherInfo,
  clothes: WardrobeRecord[],
  profile?: BodyProfile | null,
): 'B1' | 'B2' {
  const slots = fitSlots(weather, clothes, profile)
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
  gender: Gender = 'UNSPECIFIED',
): MockProduct {
  const rand = mulberry32(seed + 1)
  return pickMock(SLOT_CATEGORY[slot][0], band, THEME_BY_KEY[themeKey], rand, gender)
}


