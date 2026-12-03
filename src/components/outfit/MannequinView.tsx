import { useState } from 'react'
import { ILLUS_BASE, type ItemMeta } from '../../lib/illustrations'
import type { FormulaPiece, Slot, TempBand } from '../../lib/recommend'

/**
 * 人偶叠穿视图：默认加载构建期合成的整套静态图（本地自有 PNG，运行时零请求）；
 * 「换一件试试」才切分层槽位色块。素体底图 + 512 系槽位框，纯本地渲染。
 * 红线：不调 AI、不接试穿 API、不发起外链请求。
 */

/** 各槽位在素体上的占位区域（512 坐标系；TOP / BOTTOM 为回归脚本定稿值，其余按素体关键点标定） */
const SLOT_AREA: Record<Slot, { x: number; y: number; w: number; h: number; fill: string }> = {
  TOP: { x: 192, y: 112, w: 128, h: 116, fill: 'rgba(219, 234, 254, 0.85)' },
  BOTTOM: { x: 204, y: 214, w: 104, h: 242, fill: 'rgba(231, 216, 196, 0.85)' },
  OUTER: { x: 182, y: 102, w: 148, h: 150, fill: 'rgba(229, 231, 235, 0.9)' },
  SHOES: { x: 196, y: 446, w: 120, h: 46, fill: 'rgba(156, 163, 175, 0.85)' },
  ACCESSORY: { x: 206, y: 96, w: 100, h: 150, fill: 'rgba(243, 244, 246, 0.6)' },
}

/** 分层顺序：下装 → 上装 → 外套 → 配饰 → 鞋履 */
const LAYER_ORDER: Slot[] = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']

const MANNEQUIN_SRC = `${ILLUS_BASE}/mannequin-base-female.png`

interface MannequinViewProps {
  pieces: FormulaPiece[]
  band: TempBand
}

/** 512 → 百分比，绝对定位槽位色块 */
function pct(v: number): string {
  return `${(v / 512) * 100}%`
}

export default function MannequinView({ pieces, band }: MannequinViewProps) {
  const [mode, setMode] = useState<'assembled' | 'layered'>('assembled')
  const [assembledFailed, setAssembledFailed] = useState(false)
  const bySlot = new Map(pieces.map((p) => [p.slot, p]))

  const assembledSrc = `${ILLUS_BASE}/outfits/${band}.png`
  const showAssembled = mode === 'assembled' && !assembledFailed

  return (
    <div className="space-y-2">
      <div
        className="relative mx-auto aspect-square w-64 max-w-full"
        role="img"
        aria-label="人偶叠穿预览"
      >
        {showAssembled ? (
          <img
            src={assembledSrc}
            alt="整套搭配预览"
            loading="lazy"
            onError={() => setAssembledFailed(true)}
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
              const area = SLOT_AREA[slot]
              return (
                <div
                  key={slot}
                  className="absolute rounded-lg"
                  style={{
                    left: pct(area.x),
                    top: pct(area.y),
                    width: pct(area.w),
                    height: pct(area.h),
                    backgroundColor: area.fill,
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
    </div>
  )
}

// 保留类型导出，供图层接入时读取版型 / 连体标记
export type { ItemMeta }
