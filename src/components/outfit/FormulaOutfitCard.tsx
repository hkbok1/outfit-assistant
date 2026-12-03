import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Camera, Loader2, Share2 } from 'lucide-react'
import { buildFormulaOutfit, type FormulaPiece, type SceneKey } from '../../lib/recommend'
import { renderShareCard, saveShareCard } from '../../lib/share-card'
import MannequinView from './MannequinView'
import type { WeatherInfo } from '../../lib/weather'

const SLOT_LABEL: Record<FormulaPiece['slot'], string> = {
  TOP: '上装',
  BOTTOM: '下装',
  OUTER: '外套',
  SHOES: '鞋履',
  ACCESSORY: '配饰',
}

type SharePhase = 'idle' | 'saving' | 'saved' | 'error'

interface FormulaOutfitCardProps {
  weather: WeatherInfo
  sceneKey?: SceneKey | null
}

export default function FormulaOutfitCard({ weather, sceneKey }: FormulaOutfitCardProps) {
  const navigate = useNavigate()
  const outfit = useMemo(
    () => buildFormulaOutfit(weather, sceneKey ?? undefined),
    [weather, sceneKey],
  )
  const [phase, setPhase] = useState<SharePhase>('idle')
  const [view, setView] = useState<'formula' | 'mannequin'>('formula')

  async function handleShare() {
    if (phase === 'saving') return
    setPhase('saving')
    try {
      const blob = await renderShareCard(outfit)
      await saveShareCard(blob, `outfit-${Date.now()}.png`)
      setPhase('saved')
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
    <section className="space-y-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">今日照穿</h2>
          <p className="mt-0.5 text-xs text-gray-400">
            {outfit.weatherLine} · {outfit.bandLabel}
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs text-indigo-600">
          {outfit.sceneLabel ?? '公式搭配'}
        </span>
      </div>

      {outfit.tagline && <p className="text-xs text-gray-500">{outfit.tagline}</p>}

      <div className="flex justify-end">
        <button
          onClick={() => setView((v) => (v === 'formula' ? 'mannequin' : 'formula'))}
          className="text-xs text-indigo-600 hover:text-indigo-500"
        >
          {view === 'formula' ? '看看上身效果' : '返回公式'}
        </button>
      </div>

      {view === 'formula' ? (
        <div className="space-y-2.5">
          {outfit.pieces.map((piece, index) => (
            <div key={piece.slot} className="flex items-center gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-600">
                {index + 1}
              </span>
              <div className="min-w-0">
                <p className="text-xs text-gray-400">{SLOT_LABEL[piece.slot]}</p>
                <p className="text-sm text-gray-700">{piece.label}</p>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <MannequinView pieces={outfit.pieces} band={outfit.band} />
      )}

      <p className="rounded-xl bg-indigo-50/60 px-3 py-2.5 text-xs text-indigo-700">{outfit.rule}</p>

      <div className="flex gap-2">
        <button
          onClick={() => navigate('/wardrobe?new=1')}
          className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-2.5 text-sm text-white hover:bg-indigo-500"
        >
          <Camera size={16} /> 拍一件衣服，推荐更懂你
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
