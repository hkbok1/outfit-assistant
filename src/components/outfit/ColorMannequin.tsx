import { useEffect, useState } from 'react'
import { ILLUS_BASE } from '../../lib/illustrations'
import type { FitSlot, Slot, Gender } from '../../lib/recommend'
import { dominantColor } from '../../lib/dominant-color'
import type { WardrobeRecord } from '../../lib/wardrobe-store'

const ORDER: Slot[] = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']

const FALLBACK = 'rgba(229, 231, 235, 0.9)'

/** 分层色块兜底态自己的坐标：只用于色块，不参与 PNG 叠穿/合成 */
const FALLBACK_SLOT_RECTS: Record<Slot, { x: number; y: number; w: number; h: number }> = {
  TOP: { x: 190, y: 127, w: 132, h: 110 },
  BOTTOM: { x: 206, y: 246, w: 100, h: 186 },
  OUTER: { x: 176, y: 128, w: 160, h: 162 },
  SHOES: { x: 198, y: 432, w: 116, h: 54 },
  ACCESSORY: { x: 216, y: 152, w: 80, h: 76 },
}

function pct(v: number): string {
  return `${(v / 512) * 100}%`
}

/** 单件实拍主色：本地 canvas 取色，异步回填；取色前 / 失败回退中性灰 */
function useDominantColor(cloth: WardrobeRecord | null): string {
  const [color, setColor] = useState(FALLBACK)
  useEffect(() => {
    if (!cloth) return
    let alive = true
    dominantColor(cloth.imageBlob)
      .then((c) => {
        if (alive) setColor(c)
      })
      .catch(() => {
        if (alive) setColor(FALLBACK)
      })
    return () => {
      alive = false
    }
  }, [cloth])
  return color
}

function ColorSlot({ slot, cloth }: { slot: Slot; cloth: WardrobeRecord | null }) {
  const color = useDominantColor(cloth)
  const area = FALLBACK_SLOT_RECTS[slot]
  return (
    <div
      className="absolute rounded-lg"
      title={cloth && color === FALLBACK ? '主色取色失败，已用中性灰' : undefined}
      aria-label={cloth && color === FALLBACK ? '主色取色失败，已用中性灰' : undefined}
      style={{
        left: pct(area.x),
        top: pct(area.y),
        width: pct(area.w),
        height: pct(area.h),
        backgroundColor: color,
      }}
    />
  )
}

/** C2 素体真色示意：素体底图 + 各槽位填实拍件主色（本地取色，非生成非 AI）；抠图前唯一有上身感的方案 */
export default function ColorMannequin({ slots, gender }: { slots: FitSlot[]; gender?: Gender }) {
  const bySlot = new Map(slots.map((s) => [s.slot, s.cloth]))
  const baseSrc = gender === 'MALE' ? `${ILLUS_BASE}/mannequin-base-male.png` : `${ILLUS_BASE}/mannequin-base-female.png`
  return (
    <div
      className="relative mx-auto aspect-square w-64 max-w-full"
      role="img"
      aria-label="素体真色示意"
    >
      <img
        src={baseSrc}
        alt=""
        loading="lazy"
        className="absolute inset-0 h-full w-full object-contain"
      />
      {ORDER.map((slot) => (
        <ColorSlot key={slot} slot={slot} cloth={bySlot.get(slot) ?? null} />
      ))}
    </div>
  )
}
