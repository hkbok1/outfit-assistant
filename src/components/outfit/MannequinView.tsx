import type { FormulaPiece } from '../../lib/recommend'

/**
 * 中性人偶叠穿视图：本地 SVG 轮廓 + 按公式槽位分层占位色块。
 * 本轮插画资产未量产（样图待用户把关后再出），图层先用中性色板占位；
 * 量产插画就位后，把对应 <rect> 替换为 <image href="/illustrations/<slot>-<asset>.png" /> 即可，不改视图结构。
 * 红线：本组件纯本地渲染，不调 AI 生图、不接试穿 API、不发起任何网络请求。
 */

const SLOT_LABEL: Record<FormulaPiece['slot'], string> = {
  TOP: '上装',
  BOTTOM: '下装',
  OUTER: '外套',
  SHOES: '鞋履',
  ACCESSORY: '配饰',
}

/** 各槽位在人偶上的占位区域（viewBox 0 0 200 340） */
const SLOT_AREA: Record<FormulaPiece['slot'], { x: number; y: number; w: number; h: number; fill: string }> = {
  TOP: { x: 72, y: 66, w: 56, h: 84, fill: 'rgba(219, 234, 254, 0.85)' },
  BOTTOM: { x: 78, y: 148, w: 44, h: 96, fill: 'rgba(231, 216, 196, 0.85)' },
  OUTER: { x: 68, y: 64, w: 64, h: 92, fill: 'rgba(229, 231, 235, 0.9)' },
  SHOES: { x: 76, y: 246, w: 48, h: 12, fill: 'rgba(156, 163, 175, 0.85)' },
  ACCESSORY: { x: 72, y: 66, w: 56, h: 84, fill: 'rgba(243, 244, 246, 0.6)' },
}

interface MannequinViewProps {
  pieces: FormulaPiece[]
}

export default function MannequinView({ pieces }: MannequinViewProps) {
  const areas = pieces.map((piece) => ({ piece, area: SLOT_AREA[piece.slot] }))

  return (
    <svg viewBox="0 0 200 340" className="mx-auto h-64 w-auto" role="img" aria-label="人偶叠穿预览">
      {/* 中性人偶轮廓 */}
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

      {/* 衣物分层：下装在腿层，上装在躯干，外套最外层，鞋在足部 */}
      {areas
        .filter(({ piece }) => piece.slot === 'BOTTOM')
        .map(({ piece, area }) => (
          <rect key={piece.slot} x={area.x} y={area.y} width={area.w} height={area.h} rx="8" fill={area.fill} />
        ))}
      {areas
        .filter(({ piece }) => piece.slot === 'TOP')
        .map(({ piece, area }) => (
          <rect key={piece.slot} x={area.x} y={area.y} width={area.w} height={area.h} rx="10" fill={area.fill} />
        ))}
      {areas
        .filter(({ piece }) => piece.slot === 'OUTER')
        .map(({ piece, area }) => (
          <rect key={piece.slot} x={area.x} y={area.y} width={area.w} height={area.h} rx="10" fill={area.fill} />
        ))}
      {areas
        .filter(({ piece }) => piece.slot === 'SHOES')
        .map(({ piece, area }) => (
          <rect key={piece.slot} x={area.x} y={area.y} width={area.w} height={area.h} rx="4" fill={area.fill} />
        ))}

      {/* 槽位标签 */}
      {areas.map(({ piece }) => (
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
