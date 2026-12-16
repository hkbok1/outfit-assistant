import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { Check, Loader2, Share2 } from 'lucide-react'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import { buildFormulaOutfit, fitSlots, type FitSlot, type FormulaPiece, type SceneKey } from '../../lib/recommend'
import { buildOutfitReason } from '../../lib/outfit-reason'
import { WardrobeImage } from './outfit-common'
import { SLOT_LABEL } from '../../lib/slots'
import ColorMannequin from './ColorMannequin'
import { countRecentLookbook, listLookbook } from '../../lib/lookbook-store'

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
  const reason = useMemo(() => buildOutfitReason(slots), [slots])
  const ownedCount = slots.filter((s) => s.cloth).length
  const [view, setView] = useState<'flat' | 'color'>('flat')
  const [phase, setPhase] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle')

  // 分享图与页面同源：槽位取实拍件名，理由取 reason；算不出理由就留空，绝不回退温度档模板串
  const shareOutfit = useMemo(() => {
    const base = buildFormulaOutfit(weather, sceneKey ?? undefined, profile?.gender)
    const pieces: FormulaPiece[] = slots.map((s) => ({
      slot: s.slot,
      label: s.cloth?.name ?? SLOT_LABEL[s.slot],
    }))
    return { ...base, pieces, rule: reason ?? '' }
  }, [weather, sceneKey, profile?.gender, slots, reason])

  // 换一套后槽位变化 → 平铺网格重挂一次，播 180ms 入场动画（给点击一个明确回应）
  const slotSignature = slots.map((s) => s.cloth?.id ?? s.slot).join('|')

  async function handleShare() {
    if (phase === 'saving') return
    setPhase('saving')
    try {
      // 分享卡渲染只在点击时才需要，按需加载，首屏不为它多解析一段代码
      const { shareStatNote, renderShareCard, saveShareCard } = await import('../../lib/share-card')
      const recent = await listLookbook().catch(() => [])
      const note = shareStatNote({ fromWardrobe: ownedCount, weekCount: countRecentLookbook(recent) })
      const blob = await renderShareCard(shareOutfit, profile?.gender, note)
      await saveShareCard(blob, `outfit-${Date.now()}.png`)
      setPhase('saved')
      window.setTimeout(() => setPhase('idle'), 1500)
    } catch (err) {
      // 用户在系统分享面板取消，不算失败
      if (err instanceof Error && err.name === 'AbortError') setPhase('idle')
      else setPhase('error')
    }
  }

  return (
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <h3 className="shrink-0 text-sm font-semibold text-gray-800">今日这套</h3>
        <div className="seg shrink-0" role="group" aria-label="展示方式">
          <button
            onClick={() => setView('flat')}
            aria-pressed={view === 'flat'}
            className={`seg-btn ${view === 'flat' ? 'seg-btn-on' : ''}`}
          >
            平铺
          </button>
          <button
            onClick={() => setView('color')}
            aria-pressed={view === 'color'}
            className={`seg-btn ${view === 'color' ? 'seg-btn-on' : ''}`}
          >
            配色
          </button>
        </div>
        <button
          onClick={() => void handleShare()}
          disabled={phase === 'saving'}
          aria-label="保存穿搭图"
          className="inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full border border-gray-200 bg-white px-2.5 text-xs text-gray-700 hover:border-indigo-200 hover:text-indigo-600 disabled:opacity-60"
        >
          {phase === 'saving' ? <Loader2 size={13} className="animate-spin" /> : <Share2 size={13} />}
          <span className="flat-share-text">{phase === 'saving' ? '生成中' : phase === 'saved' ? '已保存' : phase === 'error' ? '重试' : '保存穿搭图'}</span>
        </button>
      </div>

      <p className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] text-emerald-600">
        <Check size={11} /> 这套 {ownedCount} 件全部来自你的衣橱
      </p>

      {view === 'flat' ? (
        <div key={slotSignature} className="rise-in grid grid-cols-2 gap-2.5">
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
                {slot.cloth && (
                  <p className="text-[10px] text-emerald-600">
                    来自你的衣橱{slot.cloth.wornCount > 0 ? ` · 穿过 ${slot.cloth.wornCount} 次` : ''}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <ColorMannequin slots={slots} gender={profile?.gender} />
      )}

      {reason && <p className="text-xs leading-relaxed text-gray-600">{reason}</p>}
      {comment}
    </section>
  )
}
