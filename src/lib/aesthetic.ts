import { SCENE_REQUIRE } from '../../scripts/outfit-selection.mjs'
import type { ClothCategory, Pattern } from '../types/models'
import type { SceneKey } from './recommend'

const HOME_WEAR = /睡衣|家居|睡裤|居家|loungewear/i

export function isHomeWear(name: string, flagged?: boolean): boolean {
  return flagged === true || HOME_WEAR.test(name)
}

/** 运行时场景硬过滤：家居服全禁；面试禁拖凉/运动感/破洞/印花；运动鞋必须运动鞋；鞋履专属禁忌只作用于鞋槽 */
export function sceneAllows(
  name: string,
  category: ClothCategory,
  scene: SceneKey | null | undefined,
  homeWear?: boolean,
  color?: string,
): boolean {
  if (!scene) return true
  if (isHomeWear(name, homeWear)) return false
  const rule = (SCENE_REQUIRE as Record<string, { denyKeywords?: string[]; shoeDenylist?: string[]; requireShoeKeywords?: string[] }>)[scene]
  if (!rule) return true
  const lower = name.toLowerCase()
  const hit = (words?: string[]) => words?.some((word) => lower.includes(word.toLowerCase()))
  if (hit(rule.denyKeywords)) return false
  // 鞋履专属禁忌：皮鞋/高跟/拖鞋类只拦鞋槽，不误伤上衣
  if (category === 'SHOES' && hit(rule.shoeDenylist)) return false
  // 面试：大面积印花（PRINT）整体排除
  if (scene === 'INTERVIEW' && color === 'PRINT') return false
  if (scene === 'SPORT' && category === 'SHOES') {
    return Boolean(hit(rule.requireShoeKeywords))
  }
  return true
}

/** 颜色族：中性 / 大地 / 冷 / 暖；PRINT/OTHER 属信息不足，不主动按中性放过，见 coordination */
export type ColorFamily = 'NEUTRAL' | 'EARTH' | 'COOL' | 'WARM'

const FAMILY: Record<string, ColorFamily> = {
  WHITE: 'NEUTRAL', BLACK: 'NEUTRAL', GRAY: 'NEUTRAL', BEIGE: 'NEUTRAL',
  BROWN: 'EARTH', KHAKI: 'EARTH',
  BLUE: 'COOL', GREEN: 'COOL', PURPLE: 'COOL',
  RED: 'WARM', ORANGE: 'WARM', YELLOW: 'WARM', PINK: 'WARM',
}

/** 中性色集合（全中性/同色系判定口径：黑/白/灰/米）；深棕仅在撞色白名单配对中按中性对待，不全局放过 */
const NEUTRAL_COLORS = new Set(['BLACK', 'WHITE', 'GRAY', 'BEIGE'])
/** 无法解析出明确主色的色值：老记录/识别缺底色时兜底，不参与跨族判定 */
const PRINT_LIKE = new Set(['PRINT', 'OTHER'])

export function colorFamily(color: string, _pattern?: Pattern): ColorFamily {
  if (PRINT_LIKE.has(color)) return 'NEUTRAL'
  return FAMILY[color] ?? 'NEUTRAL'
}

export interface CoordItem {
  color: string
  pattern?: Pattern
}

export interface CoordinationResult {
  valid: boolean
  bonus: number
  families: ColorFamily[]
}

/** 经典撞色白名单（无序色值对）：黑+白、黑+灰、白+灰、牛仔蓝+中性(黑/白/灰/米/深棕)、卡其+米白、军绿+黑 */
const WHITELIST_PAIRS: Array<[string, string]> = [
  ['BLACK', 'WHITE'],
  ['BLACK', 'GRAY'],
  ['WHITE', 'GRAY'],
  ['BLUE', 'BLACK'],
  ['BLUE', 'WHITE'],
  ['BLUE', 'GRAY'],
  ['BLUE', 'BEIGE'],
  ['BLUE', 'BROWN'],
  ['KHAKI', 'BEIGE'],
  ['KHAKI', 'WHITE'],
  ['GREEN', 'BLACK'],
]

function inWhitelist(a: string, b: string): boolean {
  return WHITELIST_PAIRS.some(([x, y]) => (x === a && y === b) || (x === b && y === a))
}

/**
 * 配色校验：放行需满足 同色系 / 全中性 / 白名单 三者之一，否则 valid===false 直接剔除（不降分）。
 * 满印/条纹/格纹按 color 字段的底色主色进色族；PRINT/OTHER 缺主色时信息不足，不参与跨族判定。
 */
export function coordination(input: Array<string | CoordItem>): CoordinationResult {
  const items = input.map((it) => (typeof it === 'string' ? { color: it } : it))
  const mains = items
    .filter((i) => !PRINT_LIKE.has(i.color))
    .map((i) => ({ color: i.color, family: colorFamily(i.color, i.pattern) }))
  const nonNeutral = mains.filter((m) => !NEUTRAL_COLORS.has(m.color))
  const families = [...new Set(nonNeutral.map((m) => m.family))]

  // 全中性 / 无有效主色：安全放行
  if (nonNeutral.length === 0) return { valid: true, bonus: 0, families: [] }
  // 同色系：非中性全同族，monochrome 加分
  if (families.length === 1) {
    const distinct = new Set(nonNeutral.map((m) => m.color))
    return { valid: true, bonus: distinct.size > 1 ? 3 : 2, families }
  }
  // 跨族：逐对必须命中白名单，任一非白名单对即判死
  const colors = nonNeutral.map((m) => m.color)
  for (let i = 0; i < colors.length; i += 1) {
    for (let j = i + 1; j < colors.length; j += 1) {
      if (!inWhitelist(colors[i], colors[j])) return { valid: false, bonus: 0, families }
    }
  }
  return { valid: true, bonus: 1, families }
}

const LOOSE = /oversize|oversized|阔|宽松|直筒|廓形/i
const TIGHT = /修身|紧身|短款|紧/i
const LONG_OUTER = /长款|长风衣|长大衣|长外套|maxi|long/i
const LONG_SKIRT = /长裙|伞裙|及踝|拖地|maxi/i

export function isLoose(name: string): boolean {
  return LOOSE.test(name)
}
export function isTight(name: string): boolean {
  return TIGHT.test(name)
}

/** 廓形平衡：上松下松 -1；紧+松/松+紧 +1；长外套+长裙 -1；无关键词 0 */
export function silhouetteScore(names: { top?: string; bottom?: string; outer?: string }): number {
  let score = 0
  const top = names.top ?? ''
  const bottom = names.bottom ?? ''
  const outer = names.outer ?? ''
  if (top && bottom) {
    if (isLoose(top) && isLoose(bottom)) score -= 1
    if ((isTight(top) && isLoose(bottom)) || (isLoose(top) && isTight(bottom))) score += 1
  }
  if (outer && bottom && LONG_OUTER.test(outer) && LONG_SKIRT.test(bottom)) score -= 1
  return score
}
