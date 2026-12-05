import { useEffect, useMemo, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { DAILY_SYSTEM_PROMPT, hasStylistApiKey, requestStylistAdvice, type StylistPlanPiece } from '../../lib/stylist'
import {
  COACH_MAX_TOKENS,
  getFeedbackProfile,
  localDateKey,
  readDailyState,
  recentOutfitKeys,
  saveDailyEntry,
  wardrobeFingerprint,
} from '../../lib/coach-store'
import { bandOf } from '../../lib/recommend'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { SceneKey } from '../../lib/recommend'
import type { BodyProfile } from '../../types/models'

const dailyJobs = new Map<string, Promise<{ value: string; ok: boolean }>>()

interface DailyReportCardProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
  sceneKey?: SceneKey | null
  plan: StylistPlanPiece[]
  outfitKey: string
}

function localFallback(plan: StylistPlanPiece[]): string {
  const labels = plan.map((p) => `${p.slot} ${p.label}`).join('；')
  return `【方案】${labels || '先按上方今日这套穿'}\n【原则】全身不超过三色，优先用衣橱里已有的单品。\n【小变化】换一双鞋或加一件配饰，让同套衣服看起来不一样。`
}

function sectionsOf(text: string) {
  const blocks = text.match(/【方案】[\s\S]*?(?=【原则】|【小变化】|$)|【原则】[\s\S]*?(?=【小变化】|$)|【小变化】[\s\S]*/g)
  return blocks && blocks.length >= 2 ? blocks.map((b) => b.trim()) : [text.trim()]
}

export default function DailyReportCard({
  weather,
  clothes,
  profile,
  sceneKey,
  plan,
  outfitKey,
}: DailyReportCardProps) {
  const band = bandOf(weather.temperature)
  const date = localDateKey()
  const cacheKey = `${date}|${band}|${sceneKey ?? 'none'}|${wardrobeFingerprint(clothes)}`
  const initial = useMemo(() => {
    const daily = readDailyState()
    if (daily.called && daily.date === date && daily.entry?.key === cacheKey && daily.entry.text) {
      return { text: daily.entry.text, state: 'ok' as const, note: '', shouldCall: false }
    }
    if (daily.called && daily.date === date && daily.entry?.text) {
      return {
        text: daily.entry.text,
        state: 'ok' as const,
        note: '衣橱已更新，明天日报会考虑新衣',
        shouldCall: false,
      }
    }
    if (!hasStylistApiKey()) {
      return { text: localFallback(plan), state: 'local' as const, note: '', shouldCall: false }
    }
    return { text: '', state: 'loading' as const, note: '', shouldCall: true }
  }, [cacheKey, date, plan])
  const [text, setText] = useState(initial.text)
  const [state, setState] = useState<'loading' | 'ok' | 'local'>(initial.state)
  const note = initial.note
  useEffect(() => {
    if (!initial.shouldCall) return
    const feedback = getFeedbackProfile()?.text ?? ''
    const yesterday = recentOutfitKeys().join('；') || '无'
    const task = [
      '【任务】输出恰好三段，分别以【方案】【原则】【小变化】开头，每段1~2句；',
      '方案必须从衣橱清单挑一套（点名单品），原则只讲一条，小变化要能直接照做；',
      `昨日已推组合：${yesterday}；今天尽量避开同款组合；`,
      '不要品牌、价格、店铺、图片，不要 markdown。',
    ].join('')
    const existing = dailyJobs.get(cacheKey)
    const job = existing ?? requestStylistAdvice(
      {
        weather,
        clothes,
        profile,
        sceneKey,
        todayPlan: plan,
        feedbackSummary: feedback ? `【反馈画像】${feedback}` : '',
        task,
      },
      { maxTokens: COACH_MAX_TOKENS.daily, systemPrompt: DAILY_SYSTEM_PROMPT },
    )
      .then((result) => {
        const ok = result.status === 'ok' && Boolean(result.text)
        const value = ok ? result.text! : localFallback(plan)
        saveDailyEntry({
          date,
          key: cacheKey,
          fingerprint: wardrobeFingerprint(clothes),
          text: value,
          outfitKey,
          sceneKey,
          band,
          createdAt: Date.now(),
        })
        return { value, ok }
      })
      .catch(() => ({ value: localFallback(plan), ok: false }))
    if (!existing) dailyJobs.set(cacheKey, job)
    void job.then(({ value, ok }) => {
      setText(value)
      setState(ok ? 'ok' : 'local')
    })
  }, [band, cacheKey, clothes, date, initial.shouldCall, outfitKey, plan, profile, sceneKey, weather])

  const blocks = sectionsOf(text)
  return (
    <section className="mt-3 rounded-2xl border border-violet-100 bg-violet-50/40 p-3">
      <div className="mb-2 flex items-center gap-1.5">
        <Sparkles size={14} className="text-violet-500" />
        <h3 className="text-xs font-semibold text-violet-700">AI 造型师日报</h3>
        {state === 'local' && <span className="text-[11px] text-gray-400">本地回退</span>}
      </div>
      {state === 'loading' && <p className="text-xs text-gray-400">正在从衣橱挑今天这套…</p>}
      {state !== 'loading' && (
        <div className="space-y-1.5">
          {blocks.map((block, index) => (
            <p key={index} className="text-xs leading-relaxed text-gray-700">
              {block}
            </p>
          ))}
          {note && <p className="text-[11px] text-amber-600">{note}</p>}
        </div>
      )}
    </section>
  )
}
