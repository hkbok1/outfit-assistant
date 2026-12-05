import { useMemo } from 'react'
import type { ReactNode } from 'react'
import {
  SCENES,
  bandOf,
  buildFormulaOutfit,
  fitSlots,
  mockForSlot,
  type SceneKey,
} from '../../lib/recommend'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import {
  IllustrationThumb,
  MissingProductLink,
  WardrobeImage,
} from './outfit-common'
import { SLOT_LABEL } from '../../lib/slots'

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
  const formula = useMemo(() => buildFormulaOutfit(weather, sceneKey ?? undefined), [weather, sceneKey])
  const themeKey = SCENES.find((s) => s.key === sceneKey)?.theme ?? 'CASUAL'
  const pieceFor = (slot: (typeof slots)[number]['slot']) =>
    formula.pieces.find((p) => p.slot === slot)
  const labelFor = (slot: (typeof slots)[number]['slot']) =>
    pieceFor(slot)?.label ?? SLOT_LABEL[slot]

  return (
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-800">{titleOverride ?? '这套快齐了'}</h3>
        <span className="text-xs text-gray-400">实拍 + 缺口示意</span>
      </div>

      <p className="text-xs leading-relaxed text-gray-600">
        {reasonOverride ?? `今天照这套穿，因为${formula.rule}。`}
      </p>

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
                </div>
              </div>
            )
          }

          const label = labelFor(slot.slot)
          if (label === '无') {
            return (
              <div key={slot.slot} className="flex flex-col gap-1.5 rounded-xl border border-gray-100 bg-gray-50 p-2">
                <div className="flex h-28 w-full items-center justify-center rounded-lg bg-white text-xs text-gray-400">
                  配饰无
                </div>
                <p className="text-xs text-gray-400">{SLOT_LABEL[slot.slot]}</p>
                <p className="text-sm text-gray-700">无</p>
              </div>
            )
          }
          const product = { ...mockForSlot(slot.slot, band, themeKey), title: label }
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
