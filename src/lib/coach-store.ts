import type { WardrobeRecord } from './wardrobe-store'

export type CoachMode = 'daily' | 'feedback' | 'color' | 'shopping' | 'seasonal'

/** 五类调用 max_tokens 预算（与 docs 表一致） */
export const COACH_MAX_TOKENS: Record<CoachMode, number> = {
  daily: 420,
  seasonal: 360,
  feedback: 160,
  color: 120,
  shopping: 120,
}

const DAILY_KEY = 'outfit-daily-report-v1'
const FEEDBACK_KEY = 'outfit-feedback-profile-v1'
const FEEDBACK_AT_KEY = 'outfit-feedback-last-at-v1'

export function localDateKey(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** 条数 + 最近录入时间；衣橱任何新增/更新都会改变指纹 */
export function wardrobeFingerprint(clothes: WardrobeRecord[]): string {
  const latest = clothes.reduce((max, c) => Math.max(max, c.createdAt), 0)
  return `${clothes.length}:${latest}`
}

export interface DailyEntry {
  date: string
  key: string
  fingerprint: string
  text: string
  outfitKey: string
  sceneKey?: string | null
  band: string
  /** AI 选中的候选序号 0~2；无 AI 为 0 */
  selectedIndex?: number
  createdAt: number
}

interface DailyState {
  date: string
  called: boolean
  entry?: DailyEntry
  /** 最近两天已推组合签名，用于 prompt 去重 */
  recentOutfitKeys?: string[]
}

function readState(): DailyState {
  try {
    const raw = localStorage.getItem(DAILY_KEY)
    if (!raw) return { date: '', called: false, recentOutfitKeys: [] }
    const parsed = JSON.parse(raw) as DailyState
    return {
      date: parsed.date ?? '',
      called: Boolean(parsed.called),
      entry: parsed.entry,
      recentOutfitKeys: Array.isArray(parsed.recentOutfitKeys) ? parsed.recentOutfitKeys : [],
    }
  } catch {
    return { date: '', called: false, recentOutfitKeys: [] }
  }
}

export function readDailyState(): DailyState {
  return readState()
}

export function saveDailyEntry(entry: DailyEntry): void {
  const recent = [entry.outfitKey, ...(readState().recentOutfitKeys ?? [])].slice(0, 2)
  try {
    localStorage.setItem(DAILY_KEY, JSON.stringify({ date: entry.date, called: true, entry, recentOutfitKeys: recent }))
  } catch {
    // 存储不可用时本次展示仍保留
  }
}

export function recentOutfitKeys(): string[] {
  return readState().recentOutfitKeys ?? []
}

export interface FeedbackProfile {
  text: string
  updatedAt: number
}

export function getFeedbackProfile(): FeedbackProfile | null {
  try {
    const raw = localStorage.getItem(FEEDBACK_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as FeedbackProfile
    return typeof parsed.text === 'string' && parsed.text.trim() ? parsed : null
  } catch {
    return null
  }
}

export function saveFeedbackProfile(text: string): void {
  try {
    localStorage.setItem(FEEDBACK_KEY, JSON.stringify({ text, updatedAt: Date.now() }))
  } catch {
    // 不可用则不持久化
  }
}

export function lastFeedbackAt(): number {
  try {
    const raw = localStorage.getItem(FEEDBACK_AT_KEY)
    return raw ? Number(raw) || 0 : 0
  } catch {
    return 0
  }
}

export function markFeedbackAt(ts = Date.now()): void {
  try {
    localStorage.setItem(FEEDBACK_AT_KEY, String(ts))
  } catch {
    // ignore
  }
}
