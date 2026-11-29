import type {
  BodyProfile,
  ClothCategory,
  FitResult,
  FitVerdict,
  SizeParsed,
} from '../types/models'
import { LETTER_RANK, extractLetter } from './size'

interface FitInput {
  category: ClothCategory
  sizeParsed: SizeParsed | null
  sizeLabel: string
  profile: BodyProfile | null
}

/** 围度差阈值：≥ +4cm 偏宽松，≤ -2cm 偏紧，之间合身 */
const LOOSE_GAP = 4
const TIGHT_GAP = -2

export function judgeFit({ category, sizeParsed, sizeLabel, profile }: FitInput): FitResult {
  const reasons: string[] = []

  if (!profile) {
    return { verdict: 'UNKNOWN', reasons: ['尚未填写身体档案'], category }
  }
  if (!sizeParsed && !sizeLabel.trim()) {
    return { verdict: 'UNKNOWN', reasons: ['缺少衣物尺码信息'], category }
  }
  if (category === 'ACCESSORY' || category === 'OTHER') {
    return { verdict: 'UNKNOWN', reasons: ['该品类不做合身判断'], category }
  }

  const isTop = category === 'TOP' || category === 'OUTER' || category === 'DRESS'
  const isBottom = category === 'BOTTOM'
  const isShoes = category === 'SHOES'

  // 鞋履：常穿鞋码文本比较
  if (isShoes) {
    const usual = profile.sizes?.SHOES?.trim()
    if (!usual) return { verdict: 'UNKNOWN', reasons: ['未记录常穿鞋码'], category }
    if (usual === sizeLabel.trim()) {
      reasons.push('与常穿鞋码一致')
      return { verdict: 'FIT', reasons, category }
    }
    reasons.push(`常穿鞋码 ${usual}，本鞋码 ${sizeLabel || '未知'}`)
    return { verdict: 'UNKNOWN', reasons, category }
  }

  let verdict: FitVerdict = 'UNKNOWN'

  // 围度比较：上装/外套/连衣裙对比胸围，下装对比腰围
  const bodyGirth = isTop ? profile.chestCm : isBottom ? profile.waistCm : null
  const garmentGirth = sizeParsed?.girthCm ?? null

  if (bodyGirth && garmentGirth) {
    const diff = garmentGirth - bodyGirth
    if (diff >= LOOSE_GAP) verdict = 'LOOSE'
    else if (diff <= TIGHT_GAP) verdict = 'TIGHT'
    else verdict = 'FIT'
    reasons.push(`${isTop ? '胸围' : '腰围'}差 ${diff >= 0 ? '+' : ''}${diff}cm`)
  } else {
    reasons.push(isTop ? '缺少胸围或衣服围度数据' : '缺少腰围或衣服围度数据')
  }

  // 字母码辅助比较
  const usualLetter = extractLetter(profile.sizes?.[category])
  const garmentLetter = sizeParsed?.letter ?? null
  if (usualLetter && garmentLetter) {
    const diff = LETTER_RANK[garmentLetter] - LETTER_RANK[usualLetter]
    reasons.push(`字母码差 ${diff >= 0 ? '+' : ''}${diff}`)
    if (verdict === 'UNKNOWN') {
      if (diff >= 1) verdict = 'LOOSE'
      else if (diff <= -1) verdict = 'TIGHT'
      else verdict = 'FIT'
    }
  }

  if (verdict === 'UNKNOWN' && reasons.every((r) => r.includes('缺少') || r.includes('数据'))) {
    reasons.push('数据不足，无法判断')
  }

  return { verdict, reasons, category }
}
