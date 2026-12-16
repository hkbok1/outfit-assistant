import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, Loader2, Share2 } from 'lucide-react'
import {
  buildFormulaOutfit,
  fitSlots,
  type FormulaOutfit,
  type SceneKey,
  type Slot,
} from '../../lib/recommend'
import { resolveCardOutfit } from '../../../scripts/outfit-selection.mjs'
import { countRecentLookbook, listLookbook } from '../../lib/lookbook-store'
import MannequinView from './MannequinView'
import { WardrobeImage } from './outfit-common'
import { SLOT_LABEL } from '../../lib/slots'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'

type SharePhase = 'idle' | 'saving' | 'saved' | 'error'

interface FormulaOutfitCardProps {
  weather: WeatherInfo
  sceneKey?: SceneKey | null
  /** B2 降级 A 线时传入已录入衣橱；命中槽位标「来自你的衣橱」，空衣橱不传 */
  owned?: WardrobeRecord[]
  profile?: import('../../types/models').BodyProfile | null
  /** 空衣橱主按钮改为启动「3 件开搭」向导；不传则回旧的上传页 */
  onStartKit?: () => void
  /** 自定义场景：展示用户原话而不是内置场景名 */
  sceneLabelOverride?: string
  taglineOverride?: string
}

export default function FormulaOutfitCard({
  weather,
  sceneKey,
  owned,
  profile,
  onStartKit,
  sceneLabelOverride,
  taglineOverride,
}: FormulaOutfitCardProps) {
  const navigate = useNavigate()
  const outfit = useMemo(
    () => buildFormulaOutfit(weather, sceneKey ?? undefined, profile?.gender),
    [weather, sceneKey, profile?.gender],
  )
  const ownedBySlot = useMemo(() => {
    const map = new Map<Slot, WardrobeRecord>()
    for (const s of fitSlots(weather, owned ?? [], profile)) {
      if (s.cloth) map.set(s.slot, s.cloth)
    }
    return map
  }, [weather, owned, profile])
  // 今日照穿卡唯一选品源：场景态走 resolveSlots，公式态走以图反写的 FORMULA_PIECES；
  // 左栏文字、右栏缩略图、分享图都从同一个 resolveCardOutfit 输出取。
  const cardOutfit = useMemo(
    () => resolveCardOutfit(outfit.band, outfit.sceneKey, profile?.gender),
    [outfit.band, outfit.sceneKey, profile?.gender],
  )
  const displayPieces = cardOutfit.pieces
  const displayOutfit = useMemo<FormulaOutfit>(
    () => ({ ...outfit, pieces: displayPieces }),
    [outfit, displayPieces],
  )
  const imageSrc = cardOutfit.imageSrc
  const thumbAlt = displayPieces.map((piece) => piece.label).join('、')
  const [phase, setPhase] = useState<SharePhase>('idle')
  const [view, setView] = useState<'formula' | 'mannequin'>('formula')
  const [failedSrc, setFailedSrc] = useState<string | null>(null)
  const imageFailed = failedSrc === imageSrc

  async function handleShare() {
    if (phase === 'saving') return
    setPhase('saving')
    try {
      // 分享卡渲染按需加载：首屏不解析 canvas 绘制与编码代码
      const { shareStatNote, renderShareCard, saveShareCard } = await import('../../lib/share-card')
      const recent = await listLookbook().catch(() => [])
      const note = shareStatNote({ fromWardrobe: 0, weekCount: countRecentLookbook(recent) })
      const blob = await renderShareCard(displayOutfit, profile?.gender, note)
      await saveShareCard(blob, `outfit-${Date.now()}.png`)
      setPhase('saved')
      window.setTimeout(() => setPhase('idle'), 1500)
    } catch (err) {
      // 用户在系统分享里取消，不算失败
      if (err instanceof Error && err.name === 'AbortError') {
        setPhase('idle')
      } else {
        setPhase('error')
      }
    }
  }

  const shareLabel =
    phase === 'saving' ? '生成中…' : phase === 'saved' ? '已保存' : phase === 'error' ? '重试' : '保存穿搭图'

  return (
    <section className="today-outfit-card space-y-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">今日照穿</h2>
          <p className="mt-0.5 text-xs text-gray-400">
            {outfit.weatherLine} · {outfit.bandLabel}
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs text-indigo-600">
          {sceneLabelOverride ?? outfit.sceneLabel ?? '公式搭配'}
        </span>
      </div>

      {(taglineOverride ?? outfit.tagline) && (
        <p className="text-xs text-gray-500">{taglineOverride ?? outfit.tagline}</p>
      )}

      <div className="flex justify-end">
        <button
          onClick={() => setView((v) => (v === 'formula' ? 'mannequin' : 'formula'))}
          className="text-xs text-indigo-600 hover:text-indigo-500"
        >
          {view === 'formula' ? '看搭配示意图' : '返回公式'}
        </button>
      </div>

      {view === 'formula' ? (
        <div className="today-outfit-columns">
          <div className="today-outfit-text space-y-2.5">
            {displayPieces.map((piece, index) => {
              const ownedCloth = piece.label === '无' ? undefined : ownedBySlot.get(piece.slot)
              return (
                <div key={piece.slot} className="flex items-center gap-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-600">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-gray-400">{SLOT_LABEL[piece.slot]}</p>
                    <p className="text-sm text-gray-700">{piece.label}</p>
                  </div>
                  {ownedCloth && (
                    <div className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-1 text-xs text-emerald-600">
                      <div className="h-6 w-6 overflow-hidden rounded-md">
                        <WardrobeImage blob={ownedCloth.imageBlob} alt={ownedCloth.name} />
                      </div>
                      来自你的衣橱
                    </div>
                  )}
                </div>
              )
            })}
          </div>
          <button
            type="button"
            onClick={() => setView('mannequin')}
            className="today-outfit-thumb"
            aria-label="查看搭配示意图"
            title="查看搭配示意图"
          >
            {imageFailed ? (
              <span className="flex h-full w-full items-center justify-center px-2 text-center text-xs text-gray-400">
                插画加载失败
              </span>
            ) : (
              <img
                key={imageSrc}
                src={imageSrc}
                alt={thumbAlt}
                loading="lazy"
                className="h-full w-full object-contain"
                onError={() => setFailedSrc(imageSrc)}
              />
            )}
          </button>
        </div>
      ) : (
        <MannequinView
          key={`${outfit.band}-${outfit.sceneKey ?? 'default'}`}
          band={outfit.band}
          sceneKey={outfit.sceneKey}
          gender={profile?.gender}
        />
      )}

      <p className="rounded-xl bg-indigo-50/60 px-3 py-2.5 text-xs text-indigo-700">{outfit.rule}</p>

      <div className="flex gap-2">
        <button
          onClick={() => (onStartKit ? onStartKit() : navigate('/wardrobe?new=1'))}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-indigo-600 px-3 text-sm text-white hover:bg-indigo-500"
        >
          <Camera size={16} /> {onStartKit ? '拍 3 件，用你的衣服搭一套' : '拍一件，推荐更准'}
        </button>
        <button
          onClick={() => void handleShare()}
          disabled={phase === 'saving'}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-sm text-indigo-600 hover:bg-indigo-100 disabled:opacity-60"
        >
          {phase === 'saving' ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
          {shareLabel}
        </button>
      </div>
    </section>
  )
}
