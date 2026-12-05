import { useMemo, useState } from 'react'
import { Palette, Sparkles } from 'lucide-react'
import { COLOR_OPTIONS, colorLabel } from '../../lib/tagging'
import { COACH_MAX_TOKENS } from '../../lib/coach-store'
import { COLOR_SYSTEM_PROMPT, requestStylistAdvice } from '../../lib/stylist'
import { AiCallNotice, type AiCallState } from './ai-call'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { WeatherInfo } from '../../lib/weather'
import type { BodyProfile } from '../../types/models'

interface ColorDiagnosisCardProps {
  clothes: WardrobeRecord[]
  weather: WeatherInfo
  profile: BodyProfile | null
}

export default function ColorDiagnosisCard({ clothes, weather, profile }: ColorDiagnosisCardProps) {
  const stats = useMemo(() => {
    const counts = new Map<string, number>()
    for (const c of clothes) counts.set(c.color, (counts.get(c.color) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  }, [clothes])
  const [text, setText] = useState('')
  const [state, setState] = useState<AiCallState>('idle')
  const loading = state === 'loading'

  async function diagnose() {
    if (clothes.length === 0) return
    const palette = stats.map(([color, count]) => `${colorLabel(color)}×${count}`).join('、')
    setState('loading')
    try {
      const result = await requestStylistAdvice(
        {
          weather,
          clothes,
          profile,
          task: `【任务】只输出一句话色彩诊断（40字内）+一句激活建议（20字内）。衣橱色板：${palette}。不要推荐具体商品。`,
        },
        { maxTokens: COACH_MAX_TOKENS.color, systemPrompt: COLOR_SYSTEM_PROMPT },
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
        <Palette size={16} className="text-rose-500" /> 色彩诊断
      </h2>
      <p className="text-[11px] text-gray-400">色板纯本地渲染，断网也能看</p>
      {stats.length === 0 ? (
        <p className="text-xs text-gray-400">衣橱还没有带颜色的单品</p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {stats.map(([color, count]) => {
            const option = COLOR_OPTIONS.find((o) => o.value === color)
            return (
              <div key={color} className="flex items-center gap-1.5 rounded-lg bg-gray-50 px-2 py-1">
                <span
                  className="h-4 w-4 rounded-full border border-gray-200"
                  style={{ backgroundColor: option?.dot ?? '#e5e7eb' }}
                />
                <span className="text-xs text-gray-600">{colorLabel(color)}×{count}</span>
              </div>
            )
          })}
        </div>
      )}
      {clothes.length > 0 && (
        <button
          type="button"
          onClick={() => void diagnose()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-3 py-1.5 text-xs text-rose-600 disabled:opacity-50"
        >
          <Sparkles size={13} /> {loading ? '诊断中…' : 'AI 色彩诊断'}
        </button>
      )}
      {text && <p className="rounded-lg bg-rose-50/60 px-2.5 py-2 text-xs leading-relaxed text-gray-700">{text}</p>}
      <AiCallNotice state={state} onRetry={() => void diagnose()} />
    </section>
  )
}
