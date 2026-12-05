import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import { buildFormulaOutfit, fitSlots, type FitSlot, type SceneKey } from '../../lib/recommend'
import { WardrobeImage } from './outfit-common'
import { SLOT_LABEL } from '../../lib/slots'
import ColorMannequin from './ColorMannequin'

interface FlatOutfitCardProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile?: import('../../types/models').BodyProfile | null
  comment?: ReactNode
  slotsOverride?: FitSlot[]
  sceneKey?: SceneKey | null
}

/** C1 满衣橱：真实单品平铺拼图卡（原图裁剪缩略图按槽位排版）；C2 可切素体真色示意，不做人偶合成 */
export default function FlatOutfitCard({ weather, clothes, profile, comment, slotsOverride, sceneKey }: FlatOutfitCardProps) {
  const slots = useMemo(() => slotsOverride ?? fitSlots(weather, clothes, profile, sceneKey ?? undefined), [slotsOverride, weather, clothes, profile, sceneKey])
  const formula = useMemo(() => buildFormulaOutfit(weather, sceneKey ?? undefined, profile?.gender), [weather, sceneKey, profile?.gender])
  const [view, setView] = useState<'flat' | 'color'>('flat')

  return (
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-gray-800">今日这套</h3>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setView('flat')}
            className={`text-xs ${view === 'flat' ? 'text-indigo-600' : 'text-gray-400'}`}
          >
            平铺
          </button>
          <button
            onClick={() => setView('color')}
            className={`text-xs ${view === 'color' ? 'text-indigo-600' : 'text-gray-400'}`}
          >
            素体真色
          </button>
        </div>
      </div>

      {view === 'flat' ? (
        <div className="grid grid-cols-2 gap-2.5">
          {slots.map((slot) => (
            <div key={slot.slot} className="flex flex-col gap-1.5 rounded-xl border border-gray-100 bg-gray-50 p-2">
              <div className="h-28 w-full overflow-hidden rounded-lg bg-white">
                {slot.cloth ? (
                  <WardrobeImage blob={slot.cloth.imageBlob} alt={slot.cloth.name} />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gray-100" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-gray-400">{SLOT_LABEL[slot.slot]}</p>
                <p className="truncate text-sm text-gray-700">{slot.cloth?.name ?? '—'}</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ColorMannequin slots={slots} gender={profile?.gender} />
      )}

      <p className="text-xs leading-relaxed text-gray-600">{formula.rule}</p>
      {comment}
    </section>
  )
}
