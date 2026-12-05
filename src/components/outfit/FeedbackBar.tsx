import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { addLookbookEntry, listLookbook } from '../../lib/lookbook-store'
import { incrementSkippedCounts, incrementWornCounts } from '../../lib/wardrobe-store'
import {
  COACH_MAX_TOKENS,
  lastFeedbackAt,
  localDateKey,
  markFeedbackAt,
  saveFeedbackProfile,
} from '../../lib/coach-store'
import { FEEDBACK_SYSTEM_PROMPT, hasStylistApiKey, requestStylistAdvice, type StylistPlanPiece } from '../../lib/stylist'
import type { WeatherInfo } from '../../lib/weather'
import type { SceneKey } from '../../lib/recommend'

interface FeedbackBarProps {
  weather: WeatherInfo
  sceneKey?: SceneKey | null
  plan: StylistPlanPiece[]
  itemIds: string[]
  outfitKey: string
  weatherBand: string
}

export default function FeedbackBar({
  weather,
  sceneKey,
  plan,
  itemIds,
  outfitKey,
  weatherBand,
}: FeedbackBarProps) {
  const [saved, setSaved] = useState<'worn' | 'skipped' | null>(null)
  const [saving, setSaving] = useState(false)
  const outfitLabel = plan.map((p) => `${p.slot} ${p.label}`).join('；')

  async function maybeLearnFeedback() {
    const entries = await listLookbook()
    const lastAt = lastFeedbackAt()
    const fresh = entries.filter((e) => e.createdAt > lastAt)
    if (fresh.length < 5 || !hasStylistApiKey()) return
    const summary = fresh
      .slice(0, 5)
      .map((e) => `${e.date} ${e.worn ? '穿了' : '没穿'}：${e.outfitLabel}`)
      .join('\n')
    const result = await requestStylistAdvice(
      {
        weather,
        clothes: [],
        profile: null,
        sceneKey,
        task: '【任务】只根据下面的 5 条反馈，写一段 80 字内的衣橱偏好画像；指出常穿/回避的颜色、品类或组合趋势，不要推荐整套。',
      },
      {
        maxTokens: COACH_MAX_TOKENS.feedback,
        systemPrompt: FEEDBACK_SYSTEM_PROMPT,
        sections: {
          todayPlan: '',
          wardrobeSummary: '',
          profileSummary: '',
          feedbackSummary: `【最近5条反馈】\n${summary}`,
        },
      },
    )
    if (result.status === 'ok' && result.text) {
      saveFeedbackProfile(result.text)
      markFeedbackAt(Date.now())
    }
  }

  async function record(worn: boolean) {
    if (saving) return
    setSaving(true)
    try {
      await addLookbookEntry({
        date: localDateKey(),
        outfitKey,
        outfitLabel,
        itemIds,
        worn,
        weatherBand,
        sceneKey,
      })
      if (worn) await incrementWornCounts(itemIds)
      else await incrementSkippedCounts(itemIds)
      setSaved(worn ? 'worn' : 'skipped')
      void maybeLearnFeedback().catch(() => undefined)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mt-3 flex items-center gap-2 rounded-xl bg-gray-50 px-2.5 py-2">
      <span className="text-xs text-gray-500">今天穿了这套吗？</span>
      <button
        type="button"
        onClick={() => void record(true)}
        disabled={saving || saved !== null}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${
          saved === 'worn' ? 'bg-emerald-100 text-emerald-700' : 'bg-white text-emerald-600 hover:bg-emerald-50'
        } disabled:opacity-60`}
      >
        <Check size={12} /> 穿了
      </button>
      <button
        type="button"
        onClick={() => void record(false)}
        disabled={saving || saved !== null}
        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ${
          saved === 'skipped' ? 'bg-orange-100 text-orange-700' : 'bg-white text-orange-600 hover:bg-orange-50'
        } disabled:opacity-60`}
      >
        <X size={12} /> 没穿
      </button>
      {saved && <span className="ml-auto text-[11px] text-gray-400">已记入 lookbook</span>}
    </div>
  )
}
