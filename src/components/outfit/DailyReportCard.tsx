import { useEffect, useMemo, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { SLOT_LABEL } from '../../lib/slots'
import { DAILY_SYSTEM_PROMPT, hasStylistApiKey, requestStylistAdvice } from '../../lib/stylist'
import {
  COACH_MAX_TOKENS,
  getFeedbackProfile,
  localDateKey,
  readDailyState,
  recentOutfitKeys,
  saveDailyEntry,
  wardrobeFingerprint,
} from '../../lib/coach-store'
import { bandOf, reasonForCandidate, type OutfitCandidate } from '../../lib/recommend'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { SceneKey } from '../../lib/recommend'
import type { BodyProfile } from '../../types/models'

const dailyJobs = new Map<string, Promise<{ value: string; ok: boolean; selectedIndex: number }>>()

interface DailyReportCardProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
  sceneKey?: SceneKey | null
  candidates: OutfitCandidate[]
  onSelect: (index: number) => void
  outfitKey: string
}

function localFallback(candidate: OutfitCandidate | undefined, weather: WeatherInfo): string {
  const labels = candidate?.plan.map((p) => `${SLOT_LABEL[p.slot]} ${p.label}`).join('；') ?? ''
  const reason = candidate ? reasonForCandidate(candidate, weather) : '优先选择同一色族的组合，颜色更稳。'
  return `【选中】1\n【理由】${reason}\n【方案】${labels || '先按上方今日这套穿'}\n【原则】全身不超过三色，优先用衣橱里已有的单品。\n【小变化】换一双鞋或加一件配饰，让同套衣服看起来不一样。`
}

function planText(candidate: OutfitCandidate): string {
  return `【方案】${candidate.plan.map((p) => `${SLOT_LABEL[p.slot]} ${p.label}`).join('；')}`
}

/** AI 的【方案】只能引用候选内名称；否则整段回落本地模板 */
function aiPlanMatches(text: string, candidate: OutfitCandidate): boolean {
  const section = text.match(/【方案】([\s\S]*?)(?=【原则】|【小变化】|$)/)?.[1]?.trim()
  if (!section) return true
  const segments = section.split(/[；;\n]/).map((s) => s.trim()).filter(Boolean)
  if (segments.length === 0) return true
  return segments.every((segment) => candidate.plan.some((p) => segment.includes(p.label)))
}

/** 逐件点名校验：每个实拍件的名称都要在点评里被提到；缺口件不参与校验 */
function aiMentionsPieces(text: string, candidate: OutfitCandidate): boolean {
  const owned = candidate.slots.filter((s) => s.cloth)
  if (owned.length === 0) return true
  return owned.every((piece) => text.includes(piece.cloth!.name))
}

/** 与花纹单品矛盾的套话：带花纹件不得被描述成沉稳/素净/纯色一类 */
const CLASH_ADJECTIVES = ['沉稳', '低调', '素净', '纯色', '素雅', '干净利落']

/** 花纹一致性：候选含花纹件时，理由段不得出现与选品矛盾的素净类套话 */
function aiReasonConsistent(text: string, candidate: OutfitCandidate): boolean {
  const hasPattern = candidate.slots.some(
    (s) => s.cloth && (s.cloth.pattern ?? 'SOLID') !== 'SOLID',
  )
  if (!hasPattern) return true
  const reason = text.match(/【理由】([\s\S]*?)(?=【方案】|【原则】|【小变化】|$)/)?.[1] ?? text
  return !CLASH_ADJECTIVES.some((word) => reason.includes(word))
}

/** 【标签】是给解析用的内部标记，展示层只留正文 */
function splitBlock(block: string): { label: string; body: string } {
  const m = block.match(/^【([^】]+)】/)
  return m ? { label: m[1], body: block.slice(m[0].length).trim() } : { label: '', body: block.trim() }
}

function sectionsOf(text: string) {
  const blocks = text.match(/【选中】[\s\S]*?(?=【理由】|【方案】|【原则】|【小变化】|$)|【理由】[\s\S]*?(?=【方案】|【原则】|【小变化】|$)|【方案】[\s\S]*?(?=【原则】|【小变化】|$)|【原则】[\s\S]*?(?=【小变化】|$)|【小变化】[\s\S]*/g)
  return blocks && blocks.length >= 2 ? blocks.map((b) => b.trim()) : [text.trim()]
}

export default function DailyReportCard({
  weather,
  clothes,
  profile,
  sceneKey,
  candidates,
  onSelect,
  outfitKey,
}: DailyReportCardProps) {
  const band = bandOf(weather.temperature)
  const date = localDateKey()
  const cacheKey = `${date}|${band}|${sceneKey ?? 'none'}|${wardrobeFingerprint(clothes)}`
  const initial = useMemo(() => {
    const daily = readDailyState()
    if (daily.called && daily.date === date && daily.entry?.key === cacheKey && daily.entry.text) {
      return {
        text: daily.entry.text,
        state: 'ok' as const,
        note: '',
        shouldCall: false,
        selectedIndex: daily.entry.selectedIndex ?? 0,
      }
    }
    if (daily.called && daily.date === date && daily.entry?.text) {
      // 拆出旧日报的上下文：日期|温度档|场景|衣橱指纹
      const [oldDate, oldBand, oldScene] = daily.entry.key.split('|')
      const sameContext = oldDate === date && oldBand === String(band) && oldScene === (sceneKey ?? 'none')
      if (sameContext) {
        // 同一天、同一天气档和场景，只是衣橱变了：保留旧日报，提示明天再看
        return {
          text: '',
          state: 'stale' as const,
          note: '衣橱已更新，明天日报会考虑新衣',
          shouldCall: false,
          selectedIndex: 0,
        }
      }
      // 换了城市 / 温度档变了 / 换了场景：旧日报对不上现在的天气，重新生成
    }
    if (!hasStylistApiKey()) {
      return { text: localFallback(candidates[0], weather), state: 'local' as const, note: '', shouldCall: false, selectedIndex: 0 }
    }
    return { text: '', state: 'loading' as const, note: '', shouldCall: true, selectedIndex: 0 }
  }, [band, cacheKey, date, candidates, sceneKey, weather])
  const [text, setText] = useState(initial.text)
  const [state, setState] = useState<'loading' | 'ok' | 'local' | 'stale'>(initial.state)
  const [selectedIndex, setSelectedIndex] = useState(initial.selectedIndex)
  const [retryCount, setRetryCount] = useState(0)
  const note = initial.note
  /** 同一份日报只生成一次：用户换一套会改变 outfitKey，不能因此重跑 AI 或把选中项拨回 0 */
  const lastRun = useRef('')

  // 仅首次挂载：恢复上次日报选中的那套
  useEffect(() => {
    if (initial.selectedIndex > 0) onSelect(initial.selectedIndex)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!initial.shouldCall && retryCount === 0) return
    const runId = `${cacheKey}#${retryCount}`
    if (lastRun.current === runId) return
    lastRun.current = runId
    const feedback = getFeedbackProfile()?.text ?? ''
    const yesterday = recentOutfitKeys().join('；') || '无'
    const comboLines = candidates
      .map((candidate, index) => `${index + 1}. ${candidate.plan.map((p) => `${p.slot}${p.label}`).join('；')}`)
      .join('\n')
    const task = [
      '【候选组合】\n',
      comboLines,
      '\n【任务】先从候选1~3中选一套颜色/廓形最协调的，输出【选中】N（只写数字1~3，不要写单品名）和【理由】一句（为什么这套颜色/廓形协调）；',
      '再输出【方案】【原则】【小变化】三段，方案必须对应你选中的那一套；',
      `昨日已推组合：${yesterday}；今天尽量避开同款组合；`,
      '不要品牌、价格、店铺、图片，不要 markdown。',
    ].join('')
    const existing = retryCount === 0 ? dailyJobs.get(cacheKey) : undefined
    const job =
      existing ??
      requestStylistAdvice(
        {
          weather,
          clothes,
          profile,
          sceneKey,
          todayPlan: candidates[0]?.plan.map((p) => ({ slot: p.slot, label: p.label, color: p.color })),
          feedbackSummary: feedback ? `【反馈画像】${feedback}` : '',
          task,
        },
        { maxTokens: COACH_MAX_TOKENS.daily, systemPrompt: DAILY_SYSTEM_PROMPT },
      )
        .then((result) => {
          const raw = result.status === 'ok' && result.text ? result.text : ''
          const match = raw.match(/【选中】\s*([1-3])/)
          const index = match ? Math.max(0, Math.min(candidates.length - 1, Number(match[1]) - 1)) : 0
          const selected = candidates[index] ?? candidates[0]
          const planOk = aiPlanMatches(raw, selected)
          const mentionOk = aiMentionsPieces(raw, selected)
          const consistentOk = aiReasonConsistent(raw, selected)
          const ok = Boolean(raw) && Boolean(selected) && planOk && mentionOk && consistentOk
          // 首次校验不通过：重跑一次；第二次仍不通过才降级规则文案
          if (!ok && retryCount === 0) {
            return { value: '', ok: false, selectedIndex: 0, retryNeeded: true }
          }
          const value = ok
            ? `${raw
                .replace(/【方案】[\s\S]*?(?=【原则】|【小变化】|$)/, '')
                .trim()}\n${planText(selected)}`
            : localFallback(selected, weather)
          const finalIndex = ok ? index : 0
          saveDailyEntry({
            date,
            key: cacheKey,
            fingerprint: wardrobeFingerprint(clothes),
            text: value,
            outfitKey,
            sceneKey,
            band,
            selectedIndex: finalIndex,
            createdAt: Date.now(),
          })
          return { value, ok, selectedIndex: finalIndex }
        })
        .catch(() => ({ value: localFallback(candidates[0], weather), ok: false, selectedIndex: 0 }))
    if (!existing) dailyJobs.set(cacheKey, job)
    void job.then((result) => {
      if ('retryNeeded' in result && result.retryNeeded) {
        setRetryCount((n) => n + 1)
        return
      }
      setText(result.value)
      setState(result.ok ? 'ok' : 'local')
      setSelectedIndex(result.selectedIndex)
      onSelect(result.selectedIndex)
    })
  }, [band, cacheKey, candidates, clothes, date, initial.selectedIndex, initial.shouldCall, onSelect, outfitKey, profile, retryCount, sceneKey, weather])

  const blocks = sectionsOf(text)
  const activeNote = state === 'stale' ? note : ''

  const retry = () => {
    setText('')
    setState('loading')
    setRetryCount((n) => n + 1)
  }
  return (
    <section className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/40 p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <Sparkles size={14} className="text-violet-500" />
        <h3 className="text-xs font-semibold text-violet-700">AI 造型师日报</h3>

        {state === 'ok' && <span className="text-[11px] text-violet-500">选中第 {selectedIndex + 1} 套</span>}
      </div>
      {state === 'loading' && <p className="text-xs text-gray-400">正在从衣橱挑今天这套…</p>}
      {state === 'stale' && (
        <div className="flex items-center gap-2">
          <p className="text-[11px] text-amber-600">{note}</p>
          <button
            type="button"
            onClick={retry}
            className="shrink-0 rounded-full border border-violet-200 px-2.5 py-1 text-[11px] text-violet-600 hover:bg-violet-100"
          >
            重新生成
          </button>
        </div>
      )}
      {state !== 'loading' && state !== 'stale' && (
        <div className="space-y-1.5">
          {blocks.map((block, index) => {
            const { label, body } = splitBlock(block)
            // 「选中 N」是控制指令，不该占一行文案
            if (label === '选中' || !body) return null
            return (
              <p key={index} className="text-xs leading-relaxed text-gray-700">
                {label && <span className="mr-1.5 font-medium text-violet-600">{label}</span>}
                {body}
              </p>
            )
          })}
          {activeNote && <p className="text-[11px] text-amber-600">{activeNote}</p>}
        </div>
      )}
    </section>
  )
}
