// 长期偏好存储（借鉴 mise 四道护栏，本地 TS + localStorage，不依赖 AI 增量追加）：
// 1. 反馈门槛：累计反馈不足 MIN_FEEDBACK_FOR_PREF 条，不生成任何长期偏好条目，只做即时换一套。
// 2. 证据约束：每条推断偏好必须携带 ≥MIN_EVIDENCE 条支撑反馈 ID，不足直接丢弃。
// 3. 软硬分层：user（用户手写）= 硬约束，候选必须满足；inferred（推断）= 软加权，只影响排序。
// 4. 状态 + 墓碑：user / inferred / rejected 三类；rejected 按归一化文本永久拦截，重算不复活；
//    inferred 每次整体重算替换，不增量追加；user 条目 AI 重算永不改。

export type PreferenceKind = 'user' | 'inferred' | 'rejected'

export interface PreferenceEntry {
  id: string
  kind: PreferenceKind
  /** 倾向主题：YOUNG / CASUAL / FORMAL，或被否组合的归一化签名 */
  topic: string
  label: string
  /** 支撑该条目的反馈记录 ID（inferred 必须 ≥ MIN_EVIDENCE） */
  evidenceIds: string[]
  /** user 为硬约束；inferred 为软加权；rejected 为墓碑拦截 */
  hard: boolean
  /** 归一化文本，墓碑比对用 */
  normalized: string
  createdAt: number
  updatedAt: number
}

export interface PreferenceState {
  entries: PreferenceEntry[]
  /** 最近一次重算时的反馈条数 */
  feedbackCount: number
  lastRelearnAt: number
}

/** 生成长期偏好所需的最低反馈条数 */
export const MIN_FEEDBACK_FOR_PREF = 10
/** 每条推断偏好最少需要的证据反馈 ID 数 */
export const MIN_EVIDENCE = 3

const PREF_KEY = 'outfit-preference-v1'

/** 反馈引用：由调用方从 lookbook 条目组装传入 */
export interface FeedbackRef {
  id: string
  outfitKey: string
  itemIds: string[]
  worn: boolean
  /** 该套单品的风格标签（用于聚合倾向），可空 */
  styles?: string[]
}

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\s\p{P}]+/gu, '')
    .replace(/\d+/g, '')
}

/** 组合签名归一：槽位排序后拼接，供墓碑跨写法比对 */
export function normalizeOutfitKey(outfitKey: string): string {
  const slots = outfitKey.split('|').map((s) => s.trim()).filter(Boolean)
  return normalizeText(slots.sort().join('|'))
}

function readState(): PreferenceState {
  try {
    const raw = localStorage.getItem(PREF_KEY)
    if (!raw) return { entries: [], feedbackCount: 0, lastRelearnAt: 0 }
    const parsed = JSON.parse(raw) as Partial<PreferenceState>
    return {
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      feedbackCount: parsed.feedbackCount ?? 0,
      lastRelearnAt: parsed.lastRelearnAt ?? 0,
    }
  } catch {
    return { entries: [], feedbackCount: 0, lastRelearnAt: 0 }
  }
}

function writeState(state: PreferenceState): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify(state))
  } catch {
    // 存储不可用时本次不落库
  }
}

export function listPreferences(): PreferenceEntry[] {
  return readState().entries
}

/** 用户手写硬偏好；同主题重复写入更新证据与文案，不改 kind */
export function addUserPreference(topic: string, label: string, evidenceIds: string[] = []): PreferenceEntry {
  const state = readState()
  const normalized = normalizeText(topic)
  const existing = state.entries.find((e) => e.kind === 'user' && e.normalized === normalized)
  const now = Date.now()
  if (existing) {
    existing.label = label
    existing.evidenceIds = [...new Set([...existing.evidenceIds, ...evidenceIds])]
    existing.updatedAt = now
    writeState(state)
    return existing
  }
  const entry: PreferenceEntry = {
    id: crypto.randomUUID(),
    kind: 'user',
    topic,
    label,
    evidenceIds,
    hard: true,
    normalized,
    createdAt: now,
    updatedAt: now,
  }
  state.entries.push(entry)
  writeState(state)
  return entry
}

/** 记录被否组合（墓碑）：该整套签名永久不再进推荐；证据为本次反馈 ID */
export function rejectCombo(outfitKey: string, evidenceId: string): PreferenceEntry {
  const state = readState()
  const normalized = normalizeOutfitKey(outfitKey)
  const existing = state.entries.find((e) => e.kind === 'rejected' && e.normalized === normalized)
  const now = Date.now()
  if (existing) {
    existing.evidenceIds = [...new Set([...existing.evidenceIds, evidenceId])]
    existing.updatedAt = now
    writeState(state)
    return existing
  }
  const entry: PreferenceEntry = {
    id: crypto.randomUUID(),
    kind: 'rejected',
    topic: outfitKey,
    label: '已否掉的搭配',
    evidenceIds: [evidenceId],
    hard: true,
    normalized,
    createdAt: now,
    updatedAt: now,
  }
  state.entries.push(entry)
  writeState(state)
  return entry
}

/** 该组合是否已被墓碑拦截 */
export function isComboRejected(outfitKey: string): boolean {
  const normalized = normalizeOutfitKey(outfitKey)
  return readState().entries.some((e) => e.kind === 'rejected' && e.normalized === normalized)
}

/** 硬约束主题（user）：选款必须满足的风格倾向 */
export function hardPreferenceTopics(): string[] {
  return readState()
    .entries.filter((e) => e.kind === 'user' && e.hard)
    .map((e) => e.topic)
}

/** 软加权主题（inferred）：只影响排序，不剔除候选 */
export function softPreferenceTopics(): string[] {
  return readState()
    .entries.filter((e) => e.kind === 'inferred')
    .map((e) => e.topic)
}

/** 从反馈整体重算 inferred 条目；user / rejected 原样保留，不被覆盖、不复活 */
export function relearnPreferences(feedback: FeedbackRef[]): { added: number; dropped: number } {
  const state = readState()
  const retained = state.entries.filter((e) => e.kind !== 'inferred')

  // 门槛：反馈不足不生成任何新的推断偏好
  if (feedback.length < MIN_FEEDBACK_FOR_PREF) {
    state.entries = retained
    state.feedbackCount = feedback.length
    state.lastRelearnAt = Date.now()
    writeState(state)
    return { added: 0, dropped: state.entries.length - retained.length }
  }

  // 聚合常穿风格：统计 worn 反馈里各风格出现次数；证据为支撑该风格的反馈 ID
  const worn = feedback.filter((f) => f.worn)
  const byStyle = new Map<string, string[]>()
  for (const f of worn) {
    for (const style of f.styles ?? []) {
      const list = byStyle.get(style) ?? []
      list.push(f.id)
      byStyle.set(style, list)
    }
  }

  const inferred: PreferenceEntry[] = []
  let dropped = 0
  for (const [style, evidenceIds] of byStyle) {
    if (evidenceIds.length < MIN_EVIDENCE) {
      dropped += 1
      continue // 证据不足，宁缺毋滥
    }
    inferred.push({
      id: crypto.randomUUID(),
      kind: 'inferred',
      topic: style,
      label: `常穿${styleLabel(style)}`,
      evidenceIds,
      hard: false,
      normalized: normalizeText(style),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
  }

  state.entries = [...retained, ...inferred]
  state.feedbackCount = feedback.length
  state.lastRelearnAt = Date.now()
  writeState(state)
  return { added: inferred.length, dropped }
}

function styleLabel(style: string): string {
  const map: Record<string, string> = {
    CASUAL: '休闲',
    FORMAL: '正式',
    SPORT: '运动',
    VINTAGE: '复古',
    STREET: '街头',
    SWEET: '甜美',
    MINIMAL: '简约',
    TECH: '机能',
  }
  return map[style] ?? style
}

/** 测试 / 重置用：清空长期偏好 */
export function clearPreferences(): void {
  try {
    localStorage.removeItem(PREF_KEY)
  } catch {
    // ignore
  }
}
