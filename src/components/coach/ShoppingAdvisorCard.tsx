import { useMemo, useState } from 'react'
import { ShoppingBag, Sparkles } from 'lucide-react'
import { COACH_MAX_TOKENS } from '../../lib/coach-store'
import { SHOPPING_SYSTEM_PROMPT, requestStylistAdvice } from '../../lib/stylist'
import { SLOTS_BY_BAND, bandOf, type Slot } from '../../lib/recommend'
import { SLOT_LABEL } from '../../lib/slots'
import { AiCallNotice, type AiCallState } from './ai-call'
import type { ClothCategory } from '../../types/models'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { WeatherInfo } from '../../lib/weather'
import type { BodyProfile } from '../../types/models'

const SLOT_CATS: Record<Slot, ClothCategory[]> = {
  TOP: ['TOP', 'DRESS'],
  BOTTOM: ['BOTTOM', 'DRESS'],
  OUTER: ['OUTER'],
  SHOES: ['SHOES'],
  ACCESSORY: ['ACCESSORY'],
}

const GAP_LABEL: Record<Slot, string> = {
  TOP: '白衬衫',
  BOTTOM: '直筒长裤',
  OUTER: '薄外套',
  SHOES: '白球鞋',
  ACCESSORY: '基础配饰',
}

interface ShoppingAdvisorCardProps {
  clothes: WardrobeRecord[]
  weather: WeatherInfo
  profile: BodyProfile | null
}

export default function ShoppingAdvisorCard({ clothes, weather, profile }: ShoppingAdvisorCardProps) {
  const gap = useMemo(() => {
    // 与首页同一口径：按「当前温度档的必需槽位 + 品类精确命中」算覆盖，不再用宽松选件结果
    const band = bandOf(weather.temperature)
    const slots = SLOTS_BY_BAND[band].map((slot) => ({ slot }))
    const counts = new Map<Slot, number>()
    for (const slot of slots) {
      counts.set(slot.slot, clothes.filter((c) => SLOT_CATS[slot.slot].includes(c.category)).length)
    }
    const product = (map: Map<Slot, number>) => {
      let value = 1
      for (const count of map.values()) value *= Math.max(1, count)
      return value
    }
    const base = product(counts)
    // 先看必需品类有没有整块缺失（0 件）：这是「真的缺」，不能因为组合增益算成 0 就说已凑满
    const missing = slots.filter((item) => (counts.get(item.slot) ?? 0) === 0)
    if (missing.length > 0) return { slot: missing[0].slot, gain: 0, kind: 'missing' as const }

    let best: { slot: Slot; gain: number; kind: 'expand' } | null = null
    for (const item of slots) {
      const next = new Map(counts)
      next.set(item.slot, (next.get(item.slot) ?? 0) + 1)
      const gain = product(next) - base
      if (gain > 0 && (!best || gain > best.gain)) best = { slot: item.slot, gain, kind: 'expand' }
    }
    return best
  }, [clothes, weather])

  const [reason, setReason] = useState('')
  const [state, setState] = useState<AiCallState>('idle')
  const loading = state === 'loading'

  async function askReason() {
    if (!gap) return
    setState('loading')
    try {
      const result = await requestStylistAdvice(
        {
          weather,
          clothes,
          profile,
          task: `【任务】只写一句购买理由（40字内）：为什么补一件${GAP_LABEL[gap.slot]}能让现有衣橱多出 ${gap.gain} 套搭配。不要提价格、品牌、店铺。`,
        },
        { maxTokens: COACH_MAX_TOKENS.shopping, systemPrompt: SHOPPING_SYSTEM_PROMPT },
      )
      setState(result.status)
      if (result.status === 'ok' && result.text) setReason(result.text)
    } catch {
      setState('error')
    }
  }

  return (
    <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
        <ShoppingBag size={16} className="text-amber-500" /> 购物顾问
      </h2>
      {gap ? (
        <>
          <p className="text-xs text-gray-600">
            {gap.kind === 'missing' ? (
              <>
                衣橱还缺 <strong>{SLOT_LABEL[gap.slot]}</strong>：补一件 <strong>{GAP_LABEL[gap.slot]}</strong>，
                今天这套才算齐。<span className="text-gray-300">（与首页缺口同一口径）</span>
              </>
            ) : (
              <>
                再加一件 <strong>{GAP_LABEL[gap.slot]}</strong>，可多 <strong>{gap.gain}</strong> 套搭配
              </>
            )}
          </p>
          <p className="text-[11px] text-gray-400">{SLOT_LABEL[gap.slot]} 槽位仍可补强</p>
          <button
            type="button"
            onClick={() => void askReason()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-xs text-amber-700 disabled:opacity-50"
          >
            <Sparkles size={13} /> {loading ? '生成中…' : 'AI 购买理由'}
          </button>
          {reason && <p className="rounded-lg bg-amber-50/60 px-2.5 py-2 text-xs text-gray-700">{reason}</p>}
          <AiCallNotice state={state} onRetry={() => void askReason()} />
          <a
            href={`https://s.taobao.com/search?q=${encodeURIComponent(GAP_LABEL[gap.slot])}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block rounded-lg bg-orange-50 px-3 py-1.5 text-xs text-orange-600"
          >
            去搜同款
          </a>
        </>
      ) : (
        <p className="text-xs text-gray-400">
          当前温度档的必需品类都已有≥1 件，暂时不缺。想让可换的版本更多，就往「换一套」常回到的那一槽再加一件。
        </p>
      )}
    </section>
  )
}
