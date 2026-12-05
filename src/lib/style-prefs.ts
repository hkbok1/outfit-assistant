// 风格微调偏好：用户在推荐页点「更年轻 / 更休闲 / 更正式」、连续换套后落本地，供下次选款加权。
// 纯 localStorage，不依赖 AI；记录可在本地数据中直接查到（验收 d）。

export type StyleAdjustment = 'YOUNG' | 'CASUAL' | 'FORMAL'

export const ADJUSTMENT_LABEL: Record<StyleAdjustment, string> = {
  YOUNG: '更年轻',
  CASUAL: '更休闲',
  FORMAL: '更正式',
}

/** 连续换套多少次后提示「偏好记下了」并落库 */
export const REROLL_THRESHOLD = 3

const PREF_KEY = 'outfit-style-prefs-v1'
const ROLL_KEY = 'outfit-reroll-count-v1'

export interface StylePrefRecord {
  /** 各倾向累计点击次数 */
  adjustments: Record<StyleAdjustment, number>
  /** 偏好摘要（本地可查） */
  note: string
  updatedAt: number
}

type RollState = Record<string, number>

const EMPTY_ADJ: Record<StyleAdjustment, number> = { YOUNG: 0, CASUAL: 0, FORMAL: 0 }

function readPrefs(): StylePrefRecord {
  try {
    const raw = localStorage.getItem(PREF_KEY)
    if (!raw) return { adjustments: { ...EMPTY_ADJ }, note: '', updatedAt: 0 }
    const parsed = JSON.parse(raw) as Partial<StylePrefRecord>
    return {
      adjustments: { ...EMPTY_ADJ, ...(parsed.adjustments ?? {}) },
      note: typeof parsed.note === 'string' ? parsed.note : '',
      updatedAt: parsed.updatedAt ?? 0,
    }
  } catch {
    return { adjustments: { ...EMPTY_ADJ }, note: '', updatedAt: 0 }
  }
}

function writePrefs(record: StylePrefRecord): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(record))
  } catch {
    // 存储不可用时本次展示仍保留
  }
}

export function getStylePrefs(): StylePrefRecord {
  return readPrefs()
}

/** 累计最多的倾向；无记录返回 null */
export function dominantAdjustment(prefs: StylePrefRecord = readPrefs()): StyleAdjustment | null {
  const entries = (Object.entries(prefs.adjustments) as [StyleAdjustment, number][])
  const top = entries.sort((a, b) => b[1] - a[1])[0]
  return top && top[1] > 0 ? top[0] : null
}

function summarize(prefs: StylePrefRecord): string {
  const adj = dominantAdjustment(prefs)
  if (!adj) return ''
  return `偏好${ADJUSTMENT_LABEL[adj]}的搭配`
}

/** 记录一次微调倾向，累计后刷新摘要 */
export function recordAdjustment(adj: StyleAdjustment): StylePrefRecord {
  const prefs = readPrefs()
  prefs.adjustments[adj] += 1
  prefs.note = summarize(prefs)
  prefs.updatedAt = Date.now()
  writePrefs(prefs)
  return prefs
}

function readRolls(): RollState {
  try {
    const raw = localStorage.getItem(ROLL_KEY)
    return raw ? (JSON.parse(raw) as RollState) : {}
  } catch {
    return {}
  }
}

function writeRolls(state: RollState): void {
  try {
    localStorage.setItem(ROLL_KEY, JSON.stringify(state))
  } catch {
    // ignore
  }
}

/** 场景键归一：未选场景记为 none */
function rollKey(sceneKey: string | null | undefined): string {
  return sceneKey ?? 'none'
}

/** 本场景连续换套计数 +1，返回当前累计次数 */
export function bumpRerollCount(sceneKey: string | null | undefined): number {
  const state = readRolls()
  const key = rollKey(sceneKey)
  state[key] = (state[key] ?? 0) + 1
  writeRolls(state)
  return state[key]
}

/** 场景切换或已记偏好后重置计数 */
export function resetRerollCount(sceneKey: string | null | undefined): void {
  const state = readRolls()
  delete state[rollKey(sceneKey)]
  writeRolls(state)
}

/** 达到阈值后调用：把当前倾向并入偏好摘要落库 */
export function rememberPreference(sceneKey: string | null | undefined, adj: StyleAdjustment | null): StylePrefRecord {
  if (adj) recordAdjustment(adj)
  const prefs = readPrefs()
  prefs.note = summarize(prefs) || '已记录本次搭配偏好'
  prefs.updatedAt = Date.now()
  writePrefs(prefs)
  resetRerollCount(sceneKey)
  return prefs
}
