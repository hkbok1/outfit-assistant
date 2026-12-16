import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Loader2, Share2 } from 'lucide-react'
import {
  SCENES,
  bandOf,
  buildFormulaOutfit,
  fitSlots,
  mockForSlot,
  type FormulaPiece,
  type SceneKey,
} from '../../lib/recommend'
import { buildOutfitReason } from '../../lib/outfit-reason'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import {
  IllustrationThumb,
  MissingProductLink,
  WardrobeImage,
} from './outfit-common'
import { SLOT_LABEL } from '../../lib/slots'
import { shareStatNote, renderShareCard, saveShareCard } from '../../lib/share-card'
import { countRecentLookbook, listLookbook } from '../../lib/lookbook-store'

interface MixedOutfitCardProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  sceneKey?: SceneKey | null
  gender?: 'MALE' | 'FEMALE' | 'UNSPECIFIED'
  profile?: import('../../types/models').BodyProfile | null
  comment?: ReactNode
  slotsOverride?: import('../../lib/recommend').FitSlot[]
  reasonOverride?: string
  titleOverride?: string
}

/** B1 半衣橱：已有件实拍裁剪占槽，缺口槽预生成插画占位 +「缺」角标；mock 只挂缺口补充位 */
export default function MixedOutfitCard({ weather, clothes, sceneKey, gender, profile, comment, slotsOverride, reasonOverride, titleOverride }: MixedOutfitCardProps) {
  const band = bandOf(weather.temperature)
  const slots = useMemo(
    () => slotsOverride ?? fitSlots(weather, clothes, profile, sceneKey ?? undefined),
    [slotsOverride, weather, clothes, profile, sceneKey],
  )
  const formula = useMemo(() => buildFormulaOutfit(weather, sceneKey ?? undefined, gender), [weather, sceneKey, gender])
  const reason = reasonOverride ?? buildOutfitReason(slots)
  const ownedCount = slots.filter((s) => s.cloth).length
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  // 分享图与页面同源：槽位用衣橱里的实物名，理由用页面这句；算不出理由就留空
  const shareOutfit = useMemo(() => {
    const pieces: FormulaPiece[] = slots.map((s) => ({
      slot: s.slot,
      label: s.cloth?.name ?? formula.pieces.find((p) => p.slot === s.slot)?.label ?? SLOT_LABEL[s.slot],
    }))
    return { ...formula, pieces, rule: reason ?? '' }
  }, [formula, slots, reason])

  async function handleShare() {
    if (phase === 'saving') return
    setPhase('saving')
    try {
      const recent = await listLookbook().catch(() => [])
      const note = shareStatNote({ fromWardrobe: ownedCount, weekCount: countRecentLookbook(recent) })
      const blob = await renderShareCard(shareOutfit, gender, note)
      await saveShareCard(blob, `outfit-${Date.now()}.png`)
      setPhase('saved')
      window.setTimeout(() => setPhase('idle'), 1500)
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') setPhase('idle')
      else setPhase('error')
    }
  }

  const themeKey = SCENES.find((s) => s.key === sceneKey)?.theme ?? 'CASUAL'
  const pieceFor = (slot: (typeof slots)[number]['slot']) =>
    formula.pieces.find((p) => p.slot === slot)
  const labelFor = (slot: (typeof slots)[number]['slot']) =>
    pieceFor(slot)?.label ?? SLOT_LABEL[slot]

  return (
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="shrink-0 text-sm font-semibold text-gray-800">{titleOverride ?? '这套快齐了'}</h3>
        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-xs text-gray-400">实拍 + 缺口示意</span>
          <button
            type="button"
            onClick={() => void handleShare()}
            disabled={phase === 'saving'}
            aria-label="保存穿搭图"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 text-xs text-gray-700 hover:border-indigo-200 hover:text-indigo-600 disabled:opacity-60"
          >
            {phase === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Share2 size={13} />}
            <span className="mix-share-text">
              {phase === 'saving' ? '生成中' : phase === 'saved' ? '已保存' : phase === 'error' ? '重试' : '保存穿搭图'}
            </span>
          </button>
        </div>
      </div>

      {reason && <p className="text-xs leading-relaxed text-gray-600">{reason}</p>}

      <div className="grid grid-cols-2 gap-2.5">
        {slots.map((slot) => {
          if (slot.cloth) {
            return (
              <div
                key={slot.slot}
                className="flex flex-col gap-1.5 rounded-xl border border-gray-100 bg-gray-50 p-2"
              >
                <div className="h-28 w-full overflow-hidden rounded-lg bg-white">
                  <WardrobeImage blob={slot.cloth.imageBlob} alt={slot.cloth.name} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-gray-400">{SLOT_LABEL[slot.slot]}</p>
                  <p className="truncate text-sm text-gray-700">{slot.cloth.name}</p>
                  <p className="text-[10px] text-emerald-600">
                    来自你的衣橱{slot.cloth.wornCount > 0 ? ` · 穿过 ${slot.cloth.wornCount} 次` : ''}
                  </p>
                </div>
              </div>
            )
          }

          const label = labelFor(slot.slot)
          if (label === '无') return null
          const product = { ...mockForSlot(slot.slot, band, themeKey, 0, gender), title: label }
          const piece = pieceFor(slot.slot)
          return (
            <div
              key={slot.slot}
              className="relative flex flex-col gap-1.5 rounded-xl border border-dashed border-indigo-200 bg-indigo-50/40 p-2"
            >
              <span className="absolute right-2 top-2 z-10 rounded-full bg-indigo-600 px-2 py-0.5 text-[10px] text-white">
                缺
              </span>
              <div className="h-28 w-full overflow-hidden rounded-lg bg-white">
                <IllustrationThumb asset={piece?.asset} alt={label} />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-gray-400">{SLOT_LABEL[slot.slot]}</p>
                <p className="truncate text-sm text-gray-700">{label}</p>
              </div>
              <p className="text-xs text-gray-500">补一件，这套就齐了</p>
              <MissingProductLink product={product} theme={themeKey} gender={gender} />
            </div>
          )
        })}
      </div>
      {comment}
    </section>
  )
}
