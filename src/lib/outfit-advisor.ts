// 穿搭推荐规则：温度分档 + 天气状况修正 + 身体档案尺码提示
import type { BodyProfile } from '../types/models'
import type { WeatherInfo } from './weather'

export interface OutfitAdvice {
  /** 一句话总结，如「偏凉多云，长袖加薄外套」 */
  summary: string
  top: string
  bottom: string
  outer: string
  tips: string[]
  /** 尺码提示（有档案读常穿尺码，无档案给通用提示） */
  sizeHint: string
  season: string
}

type TempBand = 'HOT' | 'WARM' | 'MILD' | 'COOL' | 'CHILLY' | 'FREEZING'

function bandOf(temperature: number): TempBand {
  if (temperature >= 28) return 'HOT'
  if (temperature >= 22) return 'WARM'
  if (temperature >= 15) return 'MILD'
  if (temperature >= 8) return 'COOL'
  if (temperature >= 0) return 'CHILLY'
  return 'FREEZING'
}

const BAND_ADVICE: Record<TempBand, { top: string; bottom: string; outer: string; summary: string }> = {
  HOT: {
    top: '短袖 T 恤或薄衬衫，选透气面料',
    bottom: '短裤或薄长裤',
    outer: '一般不需要外套，室内空调可备一件薄披肩',
    summary: '炎热天气，轻薄透气为主',
  },
  WARM: {
    top: '短袖或薄长袖',
    bottom: '长裤或半身裙',
    outer: '薄外套，早晚温差大时备用',
    summary: '暖和舒适，单层穿搭即可',
  },
  MILD: {
    top: '长袖衬衫或薄毛衣',
    bottom: '长裤',
    outer: '风衣或薄夹克',
    summary: '凉爽宜人，长袖加外套',
  },
  COOL: {
    top: '毛衣或厚长袖',
    bottom: '长裤',
    outer: '夹克或厚风衣',
    summary: '偏凉，注意分层保暖',
  },
  CHILLY: {
    top: '保暖内衣加毛衣',
    bottom: '厚长裤',
    outer: '棉服或大衣',
    summary: '天气较冷，注意保暖',
  },
  FREEZING: {
    top: '保暖内衣加厚毛衣',
    bottom: '加绒长裤',
    outer: '羽绒服或厚大衣，配围巾手套',
    summary: '严寒天气，重点防寒',
  },
}

/**
 * 季节标签：以气温体感优先，落在中间带（8~15℃）再用月份辅助。
 * ≥22℃ 夏季；15~22℃ 秋季；<8℃ 冬季；8~15℃ 按月份判春 / 夏 / 秋 / 冬。
 */
function seasonOf(temperature: number, month: number): string {
  if (temperature >= 22) return '夏季'
  if (temperature >= 15) return '秋季'
  if (temperature < 8) return '冬季'
  if (month >= 3 && month <= 5) return '春季'
  if (month >= 6 && month <= 8) return '夏季'
  if (month >= 9 && month <= 11) return '秋季'
  return '冬季'
}

function sizeHintOf(profile: BodyProfile | null): string {
  if (!profile) return '尚未填写身体档案，按自己常穿尺码选择即可'
  const top = profile.sizes.TOP
  const bottom = profile.sizes.BOTTOM
  const outer = profile.sizes.OUTER
  const parts: string[] = []
  if (top) parts.push(`上装建议 ${top}`)
  if (bottom) parts.push(`下装建议 ${bottom}`)
  if (outer) parts.push(`外套建议 ${outer}`)
  if (parts.length === 0) return '尚未记录常穿尺码，按自己平时合身的码数选择即可'
  return parts.join('，')
}

export function adviseOutfit(weather: WeatherInfo, profile: BodyProfile | null): OutfitAdvice {
  const band = bandOf(weather.temperature)
  const base = BAND_ADVICE[band]
  const tips: string[] = []

  switch (weather.condition) {
    case 'RAIN':
      tips.push('有雨：外套选防水面料，出门记得带伞')
      break
    case 'SNOW':
      tips.push('有雪：穿防滑鞋，注意分层保暖')
      break
    case 'STORM':
      tips.push('雷暴天气：尽量减少外出，穿防风防水外套')
      break
    case 'FOG':
      tips.push('雾天能见度低，出门注意交通安全')
      break
    default:
      break
  }
  if (weather.windSpeed >= 20) tips.push('风较大：外套选防风款')
  if (weather.condition === 'CLEAR' && weather.temperature >= 28) tips.push('紫外线强，注意防晒')
  if (weather.humidity >= 70) tips.push('湿度偏高，选速干透气面料')

  const season = seasonOf(weather.temperature, new Date().getMonth() + 1)
  const summary = `${weather.conditionLabel} ${weather.temperature}℃，${base.summary}`

  return {
    summary,
    top: base.top,
    bottom: base.bottom,
    outer: base.outer,
    tips,
    sizeHint: sizeHintOf(profile),
    season,
  }
}
