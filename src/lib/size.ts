import type { SizeLetter, SizeParsed } from '../types/models'

/** 字母码序：越大数值越大，用于合身比较 */
export const LETTER_RANK: Record<SizeLetter, number> = {
  S: 1,
  M: 2,
  L: 3,
  XL: 4,
  XXL: 5,
  XXXL: 6,
}

/** 按长度从长到短匹配，避免 XL 被 L 截胡 */
const LETTER_DETECT_ORDER: SizeLetter[] = ['XXXL', 'XXL', 'XL', 'L', 'M', 'S']

/**
 * 解析尺码文本。
 * 支持：175/92A（号型/围度/体型）、L/XL 等字母码、纯数字鞋码（保留原文）。
 */
export function parseSizeLabel(text: string): SizeParsed {
  const parsed: SizeParsed = {}
  const source = text.trim().toUpperCase()
  if (!source) return parsed

  const sizeMatch = source.match(/(\d{3})\s*\/\s*(\d{2,3})\s*([A-Z])?/)
  if (sizeMatch) {
    parsed.heightCm = Number(sizeMatch[1])
    parsed.girthCm = Number(sizeMatch[2])
    if (sizeMatch[3]) parsed.bodyType = sizeMatch[3]
  }

  const letter = LETTER_DETECT_ORDER.find((l) => source.includes(l))
  if (letter) parsed.letter = letter

  return parsed
}

/** 从常穿尺码文本里提取字母码 */
export function extractLetter(text?: string | null): SizeLetter | null {
  if (!text) return null
  const upper = text.toUpperCase()
  return LETTER_DETECT_ORDER.find((l) => upper.includes(l)) ?? null
}
