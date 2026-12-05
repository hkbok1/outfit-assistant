import { useMemo, useState } from 'react'
import { ShoppingBag, Sparkles } from 'lucide-react'
import { COACH_MAX_TOKENS } from '../../lib/coach-store'
import { hasStylistApiKey, requestStylistAdvice, SHOPPING_SYSTEM_PROMPT } from '../../lib/stylist'
import { fitSlots, type Slot } from '../../lib/recommend'
import { SLOT_LABEL } from '../../lib/slots'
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
    const slots = fitSlots(weather, clothes, profile)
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
    let best: { slot: Slot; gain: number } | null = null
    for (const item of slots) {
      if (item.cloth) continue
      const next = new Map(counts)
      next.set(item.slot, (next.get(item.slot) ?? 0) + 1)
      const gain = product(next) - base
      if (!best || gain > best.gain) best = { slot: item.slot, gain }
    }
    return best && best.gain > 0 ? best : null
  }, [clothes, profile, weather])

  const [reason, setReason] = useState('')
  const [loading, setLoading] = useState(false)
  const [failed, setFailed] = useState(false)

  async function askReason() {
    if (!gap || !hasStylistApiKey()) return
    setLoading(true)
    setFailed(false)
    const result = await requestStylistAdvice(
      {
        weather,
        clothes,
        profile,
        task: `【任务】只写一句购买理由（40字内）：为什么补一件${GAP_LABEL[gap.slot]}能让现有衣橱多出 ${gap.gain} 套搭配。不要提价格、品牌、店铺。`,
      },
      { maxTokens: COACH_MAX_TOKENS.shopping, systemPrompt: SHOPPING_SYSTEM_PROMPT },
    )
    if (result.status === 'ok' && result.text) setReason(result.text)
    else setFailed(true)
    setLoading(false)
  }

  return (
    <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
        <ShoppingBag size={16} className="text-amber-500" /> 购物顾问
      </h2>
      {gap ? (
        <>
          <p className="text-xs text-gray-600">
            衣橱缺口：补一件 <strong>{GAP_LABEL[gap.slot]}</strong>，可多 <strong>{gap.gain}</strong> 套搭配
          </p>
          <p className="text-[11px] text-gray-400">{SLOT_LABEL[gap.slot]} 槽位仍可补强</p>
          {hasStylistApiKey() && (
            <button
              type="button"
              onClick={() => void askReason()}
              disabled={loading}
              className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-3 py-1.5 text-xs text-amber-700 disabled:opacity-50"
            >
              <Sparkles size={13} /> {loading ? '生成中…' : 'AI 购买理由'}
            </button>
          )}
          {reason && <p className="rounded-lg bg-amber-50/60 px-2.5 py-2 text-xs text-gray-700">{reason}</p>}
          {failed && <p className="text-[11px] text-gray-400">AI 理由不可用，数学结论仍有效</p>}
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
        <p className="text-xs text-gray-400">当前天气档已凑满必需槽位，暂时没有明显缺口</p>
      )}
    </section>
  )
}
