import { useState } from 'react'
import { bandImageSrc, ILLUS_BASE, outfitImageSrc, type ItemMeta } from '../../lib/illustrations'
import type { FormulaPiece, SceneKey, Slot, TempBand } from '../../lib/recommend'

/**
 * 人偶叠穿视图：默认加载构建期合成的整套静态图（本地自有 PNG，运行时零请求）；
 * 「换一件试试」才切分层槽位色块。素体底图 + 512 系槽位框，纯本地渲染。
 * 整套图两级回落：场景图 `<SCENE>-<BAND>.png` → 默认档 `<BAND>.png` → 分层色块。
 * 红线：不调 AI、不接试穿 API、不发起外链请求。
 */

/** 分层色块兜底态自己的坐标：只用于色块，不参与 PNG 叠穿/合成 */
const FALLBACK_SLOT_RECTS: Record<Slot, { x: number; y: number; w: number; h: number }> = {
  TOP: { x: 190, y: 127, w: 132, h: 110 },
  BOTTOM: { x: 206, y: 246, w: 100, h: 186 },
  OUTER: { x: 176, y: 128, w: 160, h: 162 },
  SHOES: { x: 198, y: 432, w: 116, h: 54 },
  ACCESSORY: { x: 216, y: 152, w: 80, h: 76 },
}

/** 分层色块兜底态填充色 */
const SLOT_FILL: Record<Slot, string> = {
  TOP: 'rgba(219, 234, 254, 0.85)',
  BOTTOM: 'rgba(231, 216, 196, 0.85)',
  OUTER: 'rgba(229, 231, 235, 0.9)',
  SHOES: 'rgba(156, 163, 175, 0.85)',
  ACCESSORY: 'rgba(243, 244, 246, 0.6)',
}

/** 分层顺序：下装 → 上装 → 外套 → 配饰 → 鞋履 */
const LAYER_ORDER: Slot[] = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']

const MANNEQUIN_SRC = `${ILLUS_BASE}/mannequin-base-female.png`

interface MannequinViewProps {
  pieces: FormulaPiece[]
  band: TempBand
  sceneKey?: SceneKey | null
}

/** 512 → 百分比，绝对定位槽位色块 */
function pct(v: number): string {
  return `${(v / 512) * 100}%`
}

export default function MannequinView({ pieces, band, sceneKey }: MannequinViewProps) {
  const [mode, setMode] = useState<'assembled' | 'layered'>('assembled')
  // 整套图回落级：scene 场景图 → band 默认档图 → failed 进分层色块
  const [stage, setStage] = useState<'scene' | 'band' | 'failed'>('scene')
  const bySlot = new Map(
    pieces.filter((p) => p.label !== '无').map((p) => [p.slot, p]),
  )

  const sceneSrc = outfitImageSrc(band, sceneKey)
  const fallbackSrc = bandImageSrc(band)
  const currentSrc = stage === 'scene' ? sceneSrc : fallbackSrc
  const showAssembled = mode === 'assembled' && stage !== 'failed'

  function handleImgError() {
    if (stage === 'scene') setStage('band')
    else setStage('failed')
  }

  return (
    <div className="space-y-2">
      <div
        className="relative mx-auto aspect-square w-64 max-w-full"
        role="img"
        aria-label="人偶叠穿预览"
      >
        {showAssembled ? (
          <img
            src={currentSrc}
            alt="整套搭配预览"
            loading="lazy"
            onError={handleImgError}
            className="absolute inset-0 h-full w-full object-contain"
          />
        ) : (
          <>
            <img
              src={MANNEQUIN_SRC}
              alt=""
              loading="lazy"
              className="absolute inset-0 h-full w-full object-contain"
            />
            {LAYER_ORDER.map((slot) => {
              if (!bySlot.has(slot)) return null
              const area = FALLBACK_SLOT_RECTS[slot]
              return (
                <div
                  key={slot}
                  className="absolute rounded-lg"
                  style={{
                    left: pct(area.x),
                    top: pct(area.y),
                    width: pct(area.w),
                    height: pct(area.h),
                    backgroundColor: SLOT_FILL[slot],
                  }}
                />
              )
            })}
          </>
        )}
      </div>

      <div className="flex justify-center">
        <button
          onClick={() => setMode((m) => (m === 'assembled' ? 'layered' : 'assembled'))}
          className="text-xs text-indigo-600 hover:text-indigo-500"
        >
          {mode === 'assembled' ? '换一件试试' : '返回整套'}
        </button>
      </div>

      {mode === 'layered' && (
        <p className="text-center text-xs text-gray-400">拍照建衣橱，换装更准</p>
      )}
    </div>
  )
}

// 保留类型导出，供图层接入时读取版型 / 连体标记
export type { ItemMeta }
