import { ArrowRight, Sparkles, X } from 'lucide-react'
import type { ClothCategory } from '../../types/models'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import { buildFormulaOutfit } from '../../lib/recommend'
import { categoryLabel, colorDot } from '../../lib/tagging'

interface FirstOutfitWowProps {
  clothes: WardrobeRecord[]
  weather: WeatherInfo
  /** 用户关掉对比卡：写标记，之后不再弹 */
  onDismiss: () => void
  /** 衣橱还不齐（缺外套/配饰）时去再添一件 */
  onAddMore: () => void
}

const CATEGORY_ORDER: ClothCategory[] = ['OUTER', 'TOP', 'DRESS', 'BOTTOM', 'SHOES', 'ACCESSORY', 'OTHER']

/** 刚存完 3 件衣服时的「前后对比」：没衣服时的通用公式 vs 用你自己衣服排的一套 */
export default function FirstOutfitWow({ clothes, weather, onDismiss, onAddMore }: FirstOutfitWowProps) {
  const before = buildFormulaOutfit(weather)
    .pieces.map((p) => p.label)
    .filter((label) => label && label !== '无')
  const grouped = CATEGORY_ORDER.map((cat) => ({
    cat,
    label: categoryLabel(cat),
    items: clothes.filter((c) => c.category === cat),
  })).filter((g) => g.items.length > 0)
  const hasOuter = clothes.some((c) => c.category === 'OUTER')

  return (
    <section
      aria-label="衣橱前后对比"
      className="mb-3 rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white p-4"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-violet-700">
          <Sparkles size={15} /> 现在这套，是用你自己的衣服搭的
        </p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="收起对比"
          className="rounded-full p-0.5 text-violet-300 hover:bg-violet-100 hover:text-violet-600"
        >
          <X size={16} />
        </button>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_auto_1fr] sm:items-stretch">
        <div className="rounded-xl border border-gray-200 bg-white/80 p-3">
          <p className="text-xs font-medium text-gray-400">之前 · 没衣服时的通用公式</p>
          <ul className="mt-1.5 space-y-1 text-xs text-gray-500">
            {before.map((label) => (
              <li key={label}>· {label}</li>
            ))}
          </ul>
        </div>

        <div className="hidden items-center justify-center text-violet-400 sm:flex">
          <ArrowRight size={16} />
        </div>

        <div className="rounded-xl border border-violet-200 bg-white p-3">
          <p className="text-xs font-medium text-violet-600">现在 · 来自你的衣橱</p>
          <ul className="mt-1.5 space-y-1.5">
            {grouped.map((g) => (
              <li key={g.cat} className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                <span className="w-7 shrink-0 text-gray-400">{g.label}</span>
                {g.items.map((c) => (
                  <span
                    key={c.id}
                    className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 text-gray-700"
                  >
                    <span
                      className="h-2.5 w-2.5 rounded-full border border-gray-200"
                      style={{ background: colorDot(c.color) }}
                    />
                    {c.name}
                  </span>
                ))}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-gray-500">
          以后优先用你衣橱里的衣服搭；每天点「穿了 / 没穿」，它会越来越准。
        </p>
        <div className="flex gap-2">
          {!hasOuter && (
            <button
              type="button"
              onClick={onAddMore}
              className="min-h-8 rounded-full border border-violet-200 bg-white px-3 text-xs text-violet-600 hover:border-violet-300"
            >
              再补一件外套就齐了
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            className="min-h-8 rounded-full bg-violet-600 px-3.5 text-xs font-medium text-white hover:bg-violet-500"
          >
            看我的搭配
          </button>
        </div>
      </div>
    </section>
  )
}