import { useState } from 'react'
import { Check, X } from 'lucide-react'
import { addLookbookEntry, listLookbook } from '../../lib/lookbook-store'
import { incrementSkippedCounts, incrementWornCounts, listClothes } from '../../lib/wardrobe-store'
import { rejectCombo, relearnPreferences, type FeedbackRef } from '../../lib/preference-store'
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
  /** 点「没穿」落库后回调：上层据此把当前这套拉黑并立刻换一套 */
  onSkipped?: () => void
}

export default function FeedbackBar({
  weather,
  sceneKey,
  plan,
  itemIds,
  outfitKey,
  weatherBand,
  onSkipped,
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

  /** 组装反馈引用：lookbook 条目关联衣橱单品风格，供偏好聚合 */
  async function buildFeedbackRefs(): Promise<FeedbackRef[]> {
    const entries = await listLookbook()
    let clothes: Awaited<ReturnType<typeof listClothes>> = []
    try {
      clothes = await listClothes()
    } catch {
      clothes = []
    }
    const byId = new Map(clothes.map((c) => [c.id, c]))
    return entries.map((e) => ({
      id: e.id,
      outfitKey: e.outfitKey,
      itemIds: e.itemIds,
      worn: e.worn,
      styles: e.itemIds.map((id) => byId.get(id)?.style).filter((s): s is string => Boolean(s)),
    }))
  }

  async function record(worn: boolean) {
    if (saving) return
    setSaving(true)
    try {
      const entry = await addLookbookEntry({
        date: localDateKey(),
        outfitKey,
        outfitLabel,
        itemIds,
        worn,
        weatherBand,
        sceneKey,
      })
      if (worn) {
        await incrementWornCounts(itemIds)
      } else {
        await incrementSkippedCounts(itemIds)
        // 组合级拉黑：踩掉整套只否决这套搭配，不连带否决其中单品
        rejectCombo(outfitKey, entry.id)
      }
      // 反馈落库后整体重算推断偏好；user / rejected 条目原样保留、不复活
      try {
        const refs = await buildFeedbackRefs()
        relearnPreferences(refs)
      } catch {
        // 偏好重算失败不影响反馈主流程
      }
      setSaved(worn ? 'worn' : 'skipped')
      if (!worn) onSkipped?.()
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
      {saved === 'worn' && (
        <span className="ml-auto text-[11px] text-emerald-600">
          已记下 · 这 {itemIds.length} 件各 +1 次，近 7 天少推
        </span>
      )}
      {saved === 'skipped' && <span className="ml-auto text-[11px] text-orange-600">已记下 · 这套以后不推</span>}
    </div>
  )
}
