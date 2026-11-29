import type { ClothCategory, Season, SizeParsed } from '../types/models'
import { ruleRecognize } from './tagging'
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
    // 规则能匹配到具体品类才认为是衣物；落在 OTHER 视为非衣物，提示重传
    const isGarment = rule.category !== 'OTHER'
    return {
      isGarment,
      category: rule.category,
      color: rule.color,
      style: rule.style,
      season: rule.season,
      name: rule.name,
      reason: isGarment ? '本地规则匹配' : '未识别到衣物特征',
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
