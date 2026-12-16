import type { ClothCategory, Pattern, Season } from '../types/models'

// ---------- 选项字典（与 models.ts 联合类型对应） ----------

export interface CategoryOption {
  value: ClothCategory
  label: string
}

export interface SeasonOption {
  value: Season
  label: string
}

export interface ColorOption {
  value: string
  label: string
  dot: string
}

export const CATEGORY_OPTIONS: CategoryOption[] = [
  { value: 'TOP', label: '上装' },
  { value: 'BOTTOM', label: '下装' },
  { value: 'OUTER', label: '外套' },
  { value: 'DRESS', label: '连衣裙' },
  { value: 'SHOES', label: '鞋履' },
  { value: 'ACCESSORY', label: '配饰' },
  { value: 'OTHER', label: '其他' },
]

export const SEASON_OPTIONS: SeasonOption[] = [
  { value: 'ALL', label: '通用' },
  { value: 'SPRING', label: '春' },
  { value: 'SUMMER', label: '夏' },
  { value: 'AUTUMN', label: '秋' },
  { value: 'WINTER', label: '冬' },
]

export const COLOR_OPTIONS: ColorOption[] = [
  { value: 'BLACK', label: '黑', dot: '#1f2937' },
  { value: 'WHITE', label: '白', dot: '#ffffff' },
  { value: 'GRAY', label: '灰', dot: '#9ca3af' },
  { value: 'BEIGE', label: '米/杏', dot: '#e7d8c4' },
  { value: 'BROWN', label: '棕', dot: '#8b5e3c' },
  { value: 'RED', label: '红', dot: '#ef4444' },
  { value: 'PINK', label: '粉', dot: '#f9a8c4' },
  { value: 'ORANGE', label: '橙', dot: '#f97316' },
  { value: 'YELLOW', label: '黄', dot: '#facc15' },
  { value: 'GREEN', label: '绿', dot: '#22c55e' },
  { value: 'BLUE', label: '蓝', dot: '#3b82f6' },
  { value: 'PURPLE', label: '紫', dot: '#a855f7' },
  { value: 'KHAKI', label: '卡其', dot: '#b8a878' },
  { value: 'PRINT', label: '印花/杂色', dot: '#d9d9d9' },
  { value: 'OTHER', label: '其他', dot: '#cccccc' },
]

export interface StyleOption {
  value: string
  label: string
}

export const STYLE_OPTIONS: StyleOption[] = [
  { value: 'CASUAL', label: '休闲' },
  { value: 'FORMAL', label: '正式' },
  { value: 'SPORT', label: '运动' },
  { value: 'VINTAGE', label: '复古' },
  { value: 'STREET', label: '街头' },
  { value: 'SWEET', label: '甜美' },
  { value: 'MINIMAL', label: '简约' },
  { value: 'TECH', label: '机能' },
  { value: 'OTHER', label: '其他' },
]

export interface PatternOption {
  value: Pattern
  label: string
}

export const PATTERN_OPTIONS: PatternOption[] = [
  { value: 'SOLID', label: '纯色' },
  { value: 'DECAL', label: '贴布/小图案' },
  { value: 'ALLOVER', label: '满印/碎花' },
  { value: 'STRIPE', label: '条纹' },
  { value: 'CHECK', label: '格纹' },
]

export function categoryLabel(value: ClothCategory): string {
  return CATEGORY_OPTIONS.find((o) => o.value === value)?.label ?? value
}

export function styleLabel(value: string): string {
  return STYLE_OPTIONS.find((o) => o.value === value)?.label ?? value
}

export function seasonLabel(value: Season): string {
  return SEASON_OPTIONS.find((o) => o.value === value)?.label ?? value
}

export function colorLabel(value: string): string {
  return COLOR_OPTIONS.find((o) => o.value === value)?.label ?? value
}

export function colorDot(value: string): string {
  return COLOR_OPTIONS.find((o) => o.value === value)?.dot ?? '#cccccc'
}

export function patternLabel(value: Pattern): string {
  return PATTERN_OPTIONS.find((o) => o.value === value)?.label ?? value
}

// ---------- 识别结果 ----------

export interface RecognizeResult {
  name: string
  category: ClothCategory
  color: string
  style: string
  season: Season
  source: 'rule' | 'ai'
}

// ---------- 简单规则匹配（当前生效） ----------

export const CATEGORY_RULES: Array<[ClothCategory, string[]]> = [
  ['OUTER', ['外套', '大衣', '风衣', '夹克', '棉服', '羽绒', '皮衣']],
  ['SHOES', ['鞋', '靴', '拖鞋', '凉鞋', '帆布鞋']],
  ['ACCESSORY', ['包', '帽', '围巾', '丝巾', '项链', '腰带', '手套', '墨镜', '眼镜', '袜']],
  ['DRESS', ['连衣裙']],
  ['BOTTOM', ['半身裙', '短裙', '裙', '裤', '牛仔', '短裤', '长裤']],
  ['TOP', ['t恤', 'tee', '衬衫', '衬衣', '卫衣', '毛衣', '针织', '背心', '吊带', 'polo', '上衣', '长袖', '短袖', '开衫']],
]

const COLOR_RULES: Array<[string, string[]]> = [
  ['BLACK', ['黑', 'black']],
  ['WHITE', ['白', 'white']],
  ['GRAY', ['灰', 'gray', 'grey']],
  ['BEIGE', ['米', '杏', 'beige', 'cream']],
  ['BROWN', ['棕', '咖', 'brown']],
  ['RED', ['红', 'red']],
  ['PINK', ['粉', 'pink']],
  ['ORANGE', ['橙', 'orange']],
  ['YELLOW', ['黄', 'yellow']],
  ['GREEN', ['绿', 'green']],
  ['BLUE', ['蓝', 'blue']],
  ['PURPLE', ['紫', 'purple']],
  ['KHAKI', ['卡其', 'khaki']],
  ['PRINT', ['印花', '碎花', '格子', '条纹']],
]

const SEASON_RULES: Array<[Season, string[]]> = [
  ['SUMMER', ['夏', '短袖', '背心', '吊带', '凉鞋', '拖鞋', '短裙']],
  ['WINTER', ['冬', '羽绒', '棉服', '毛衣', '大衣', '靴', '围巾', '保暖']],
  ['SPRING', ['春', '风衣', '长袖']],
  ['AUTUMN', ['秋', '针织', '开衫', '卫衣']],
]

const STYLE_RULES: Array<[string, string[]]> = [
  ['FORMAL', ['正装', '商务', '衬衫', '西装', '领带', '正式']],
  ['SPORT', ['运动', '健身', '跑步', '篮球', '速干', '瑜伽']],
  ['VINTAGE', ['复古', '古着', '牛仔外套', '花衬衫']],
  ['STREET', ['街头', '嘻哈', '滑板', '工装']],
  ['SWEET', ['甜美', '连衣裙', '蕾丝', '蝴蝶结', '公主']],
  ['MINIMAL', ['简约', '纯色', '基础款', '白衬衫']],
  ['TECH', ['机能', '冲锋衣', '户外', '徒步']],
  ['CASUAL', ['休闲', '日常', 't恤', '卫衣', '针织']],
]

// 花纹关键词：条纹/格纹优先于满印判定，避免条纹被归成满印
const PATTERN_RULES: Array<[Pattern, string[]]> = [
  ['STRIPE', ['条纹', '横条', '竖条', '条杠', 'pinstripe']],
  ['CHECK', ['格纹', '格子', '棋盘', '格布', 'plaid', 'tartan']],
  ['ALLOVER', ['满印', '碎花', '印花', '花衬衫', '满身花', 'print']],
  ['DECAL', ['贴布', '徽章', '小图案', '图案贴', '贴章']],
]

function matchRule<T extends string>(rules: Array<[T, string[]]>, text: string, fallback: T): T {
  for (const [value, keywords] of rules) {
    if (keywords.some((k) => text.includes(k))) return value
  }
  return fallback
}

/** 按名称关键词归一花纹五档；识别不到按纯色兜底 */
export function matchPattern(name: string): Pattern {
  return matchRule(PATTERN_RULES, name.toLowerCase(), 'SOLID')
}

function baseName(file: File): string {
  const decoded = decodeURIComponent(file.name)
  return decoded.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || '未命名衣物'
}

/** 文件名兜底标题：纯数字/相机/截图编号不直接当衣物名，避免 10746 这类编号上屏 */
export function fallbackTitle(name: string): string {
  const trimmed = name.trim()
  if (!trimmed) return ''
  if (/^\d+$/.test(trimmed)) return ''
  if (/^(img|image|dsc|pxl|screenshot|微信图片|截屏)[-_\s]?\d+/i.test(trimmed)) return ''
  // 文件名（shirt2、pants-1、微信导出名）不是衣物名，别预填进名称框；有中文才认
  if (!/\p{Script=Han}/u.test(trimmed)) return ''
  return trimmed
}

/** 本地规则匹配：依据文件名关键词推断品类 / 颜色 / 风格 / 季节 */
export function ruleRecognize(file: File): RecognizeResult {
  const name = baseName(file)
  const text = name.toLowerCase()
  return {
    name,
    category: matchRule(CATEGORY_RULES, text, 'OTHER'),
    color: matchRule(COLOR_RULES, text, 'OTHER'),
    style: matchRule(STYLE_RULES, text, 'OTHER'),
    season: matchRule(SEASON_RULES, text, 'ALL'),
    source: 'rule',
  }
}

// ---------- AI 识别接口（预留，尚未接入） ----------

/**
 * 预留 AI 视觉识别接口。后续接入方式示例：
 * 1. 前端把图片 File 上传到后端；
 * 2. 后端调用视觉模型，返回品类 / 颜色 / 季节 / 名称；
 * 3. 这里把返回结果组装成 RecognizeResult。
 *
 * 目前直接抛出未接入提示，界面仍走规则匹配。
 */
export async function aiRecognize(_file: File): Promise<RecognizeResult> {
  throw new Error('AI 识别接口尚未接入，当前使用本地规则匹配')
}

/** 统一识别入口：规则匹配先行；AI 接口接入后可改为优先调用 aiRecognize。 */
export async function recognizeClothing(file: File): Promise<RecognizeResult> {
  return ruleRecognize(file)
}
