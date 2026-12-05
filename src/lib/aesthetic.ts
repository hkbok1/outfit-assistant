import { SCENE_REQUIRE } from '../../scripts/outfit-selection.mjs'
import type { ClothCategory } from '../types/models'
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

/** 颜色族：中性 / 大地 / 冷 / 暖；PRINT/OTHER 按中性处理，避免误杀 */
export type ColorFamily = 'NEUTRAL' | 'EARTH' | 'COOL' | 'WARM'

const FAMILY: Record<string, ColorFamily> = {
  WHITE: 'NEUTRAL', BLACK: 'NEUTRAL', GRAY: 'NEUTRAL', BEIGE: 'NEUTRAL',
  BROWN: 'EARTH', KHAKI: 'EARTH',
  BLUE: 'COOL', GREEN: 'COOL', PURPLE: 'COOL',
  RED: 'WARM', ORANGE: 'WARM', YELLOW: 'WARM', PINK: 'WARM',
  PRINT: 'NEUTRAL', OTHER: 'NEUTRAL',
}

export function colorFamily(color: string): ColorFamily {
  return FAMILY[color] ?? 'NEUTRAL'
}

export interface CoordinationResult {
  valid: boolean
  bonus: number
  families: ColorFamily[]
}

/** 一套内至多一个非中性族；同族多色 monochrome +1；全中性安全 */
export function coordination(colors: string[]): CoordinationResult {
  const families = colors.map(colorFamily).filter((f) => f !== 'NEUTRAL')
  const unique = [...new Set(families)]
  if (unique.length > 1) return { valid: false, bonus: 0, families: unique }
  if (unique.length === 0) return { valid: true, bonus: 0, families: unique }
  const distinctColors = new Set(colors.filter((c) => colorFamily(c) !== 'NEUTRAL'))
  return { valid: true, bonus: distinctColors.size > 1 ? 3 : 2, families: unique }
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
