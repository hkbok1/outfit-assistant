import { useState } from 'react'
import type { FormulaPiece, Slot, TempBand } from '../../lib/recommend'
import { illustrationFor } from '../../lib/illustrations'

/**
 * 人偶叠穿视图：中性轮廓底图 + 按公式槽位分层叠插画图层。
 * 插画为本地自有 PNG（public/illustrations/），挂载到人偶视图时才渲染，天然懒加载；
 * 图缺失或加载失败时回退中性色板占位色块。红线：纯本地渲染，不调 AI、不接试穿 API、不发起外链请求。
 * 水彩人偶定稿就位后，可把下方中性轮廓替换为人偶底图，图层结构不变。
 */

const SLOT_LABEL: Record<Slot, string> = {
  TOP: '上装',
  BOTTOM: '下装',
  OUTER: '外套',
  SHOES: '鞋履',
  ACCESSORY: '配饰',
}

/** 各槽位在人偶上的占位区域（viewBox 0 0 200 340） */
const SLOT_AREA: Record<Slot, { x: number; y: number; w: number; h: number; fill: string }> = {
  TOP: { x: 70, y: 64, w: 60, h: 86, fill: 'rgba(219, 234, 254, 0.85)' },
  BOTTOM: { x: 76, y: 148, w: 48, h: 96, fill: 'rgba(231, 216, 196, 0.85)' },
  OUTER: { x: 66, y: 62, w: 68, h: 94, fill: 'rgba(229, 231, 235, 0.9)' },
  SHOES: { x: 72, y: 244, w: 56, h: 16, fill: 'rgba(156, 163, 175, 0.85)' },
  ACCESSORY: { x: 68, y: 60, w: 64, h: 88, fill: 'rgba(243, 244, 246, 0.6)' },
}

/** 分层顺序：下装 → 上装 → 外套 → 配饰 → 鞋履 */
const LAYER_ORDER: Slot[] = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']

interface MannequinViewProps {
  pieces: FormulaPiece[]
  band: TempBand
}

export default function MannequinView({ pieces, band }: MannequinViewProps) {
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set())
  const bySlot = new Map(pieces.map((p) => [p.slot, p]))

  return (
    <svg viewBox="0 0 200 340" className="mx-auto h-64 w-auto" role="img" aria-label="人偶叠穿预览">
      {/* 中性人偶轮廓（水彩人偶定稿后替换） */}
      <g fill="#E5E7EB" stroke="#9CA3AF" strokeWidth="1.5">
        <circle cx="100" cy="38" r="19" />
        <rect x="94" y="55" width="12" height="9" />
        <rect x="72" y="66" width="56" height="84" rx="10" />
        <rect x="56" y="70" width="16" height="76" rx="8" />
        <rect x="128" y="70" width="16" height="76" rx="8" />
        <rect x="80" y="150" width="18" height="92" rx="8" />
        <rect x="102" y="150" width="18" height="92" rx="8" />
        <rect x="76" y="246" width="22" height="12" rx="4" />
        <rect x="102" y="246" width="22" height="12" rx="4" />
      </g>

      {/* 衣物分层：色块兜底 + 插画图层叠加 */}
      {LAYER_ORDER.map((slot) => {
        const piece = bySlot.get(slot)
        if (!piece) return null
        const area = SLOT_AREA[slot]
        const src = illustrationFor(band, slot)
        const showImage = src !== null && !failed.has(slot)
        return (
          <g key={slot}>
            <rect x={area.x} y={area.y} width={area.w} height={area.h} rx="8" fill={area.fill} />
            {showImage && (
              <image
                href={src}
                x={area.x}
                y={area.y}
                width={area.w}
                height={area.h}
                preserveAspectRatio="xMidYMid meet"
                onError={() => setFailed((prev) => new Set(prev).add(slot))}
              />
            )}
          </g>
        )
      })}

      {/* 槽位标签 */}
      {pieces.map((piece) => (
        <text
          key={`label-${piece.slot}`}
          x="100"
          y="180"
          textAnchor="middle"
          fontSize="11"
          fill="#6B7280"
        >
          {SLOT_LABEL[piece.slot]}
        </text>
      ))}
    </svg>
  )
}
