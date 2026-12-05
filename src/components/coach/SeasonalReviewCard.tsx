import { useMemo, useState } from 'react'
import { Snowflake, Sparkles } from 'lucide-react'
import { COACH_MAX_TOKENS } from '../../lib/coach-store'
import { listLookbook, type LookbookEntry } from '../../lib/lookbook-store'
import { fitSlots } from '../../lib/recommend'
import { SLOT_LABEL } from '../../lib/slots'
import { SEASONAL_SYSTEM_PROMPT, requestStylistAdvice } from '../../lib/stylist'
import { isSeasonChangeWeek, seasonOf } from '../../lib/season'
import { AiCallNotice, type AiCallState } from './ai-call'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { BodyProfile } from '../../types/models'

interface SeasonalReviewCardProps {
  clothes: WardrobeRecord[]
  weather: WeatherInfo
  profile: BodyProfile | null
}

export default function SeasonalReviewCard({ clothes, weather, profile }: SeasonalReviewCardProps) {
  const [entries, setEntries] = useState<LookbookEntry[]>([])
  const [text, setText] = useState('')
  const [state, setState] = useState<AiCallState>('idle')
  const loading = state === 'loading'
  const [loaded, setLoaded] = useState(false)
  const [season] = useState(() => seasonOf(new Date().getMonth() + 1))

  async function open() {
    if (loaded) return
    const rows = await listLookbook()
    setEntries(rows)
    setLoaded(true)
  }

  const stats = useMemo(() => {
    const worn = entries.filter((e) => e.worn)
    const top = [...worn].slice(0, 3).map((e) => e.outfitLabel)
    const sleeping = clothes.filter((c) => (c.wornCount ?? 0) === 0).length
    const gaps = fitSlots(weather, clothes, profile).filter((s) => !s.cloth).map((s) => SLOT_LABEL[s.slot])
    return { top, sleeping, gaps }
  }, [clothes, entries, profile, weather])

  async function askReview() {
    if (!loaded) await open()
    setState('loading')
    try {
      const result = await requestStylistAdvice(
        {
          weather,
          clothes,
          profile,
          task: `【任务】当前${season}季换季复盘。高光组合：${stats.top.join('；') || '暂无'}；沉睡件数：${stats.sleeping}；缺口槽：${stats.gaps.join('、') || '无'}。输出三段【高光组合】【沉睡处置】【当季缺口】。`,
        },
        { maxTokens: COACH_MAX_TOKENS.seasonal, systemPrompt: SEASONAL_SYSTEM_PROMPT },
      )
      setState(result.status)
      if (result.status === 'ok' && result.text) setText(result.text)
    } catch {
      setState('error')
    }
  }

  return (
    <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
        <Snowflake size={16} className="text-sky-500" /> 换季复盘
      </h2>
      <p className="text-xs text-gray-400">
        按本地月份判定：当前 {season}季{isSeasonChangeWeek() ? ' · 换季首周' : ''}
      </p>
      <button
        type="button"
        onClick={() => void open()}
        className="text-xs text-sky-600 underline"
      >
        {loaded ? '重新读取当季统计' : '查看当季统计'}
      </button>
      {loaded && (
        <div className="space-y-1 text-xs text-gray-600">
          <p>高光组合：{stats.top.join('；') || '暂无记录'}</p>
          <p>沉睡件数：{stats.sleeping} 件</p>
          <p>缺口槽：{stats.gaps.join('、') || '无'}</p>
        </div>
      )}
      <button
        type="button"
        onClick={() => void askReview()}
        disabled={loading}
        className="inline-flex items-center gap-1 rounded-full bg-sky-50 px-3 py-1.5 text-xs text-sky-700 disabled:opacity-50"
      >
        <Sparkles size={13} /> {loading ? '复盘中…' : 'AI 换季复盘'}
      </button>
      {text && <p className="whitespace-pre-wrap rounded-lg bg-sky-50/60 px-2.5 py-2 text-xs leading-relaxed text-gray-700">{text}</p>}
      <AiCallNotice state={state} onRetry={() => void askReview()} />
    </section>
  )
}
