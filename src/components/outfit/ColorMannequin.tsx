import { useEffect, useMemo, useState } from 'react'
import type { FitSlot, Slot, Gender } from '../../lib/recommend'
import { dominantColor } from '../../lib/dominant-color'
import { SLOT_LABEL } from '../../lib/slots'
import type { WardrobeRecord } from '../../lib/wardrobe-store'

/** 槽位锚点（512 坐标系）：与叠穿资产同一套，只把人偶身上「哪一块」框出来 */
const SLOT_RECTS: Record<Slot, { x: number; y: number; w: number; h: number }> = {
  TOP: { x: 190, y: 124, w: 132, h: 108 },
  BOTTOM: { x: 206, y: 246, w: 100, h: 186 },
  OUTER: { x: 176, y: 128, w: 160, h: 162 },
  SHOES: { x: 198, y: 432, w: 116, h: 54 },
  ACCESSORY: { x: 216, y: 152, w: 80, h: 76 },
}

const NEUTRAL = 'rgba(214, 209, 199, 0.55)'

/** 取一件衣物的主色；取不到给中性色，不假装知道 */
function useSlotColor(cloth: WardrobeRecord | null): string {
  const [color, setColor] = useState<string>(NEUTRAL)
  useEffect(() => {
    if (!cloth) return
    let alive = true
    dominantColor(cloth.imageBlob)
      .then((c) => {
        if (alive) setColor(c)
      })
      .catch(() => {
        if (alive) setColor(NEUTRAL)
      })
    return () => {
      alive = false
    }
  }, [cloth])
  return cloth ? color : NEUTRAL
}

/** 配色视图：不画人偶（色块贴人偶只会像打码），改成「配色比例条 + 每件色卡」，配色本身才是信息 */
export default function ColorMannequin({
  slots,
}: {
  slots: FitSlot[]
  gender?: Gender
}) {
  const weights = useMemo(() => {
    const total = slots.reduce((sum, s) => sum + SLOT_RECTS[s.slot].w * SLOT_RECTS[s.slot].h, 0) || 1
    return slots.map((s) => ({ slot: s.slot, w: (SLOT_RECTS[s.slot].w * SLOT_RECTS[s.slot].h) / total }))
  }, [slots])

  return (
    <div className="cm-wrap">
      <div className="cm-bar" aria-hidden="true">
        {slots.map((s, i) => (
          <SwatchBar key={s.slot} cloth={s.cloth} weight={weights[i]?.w ?? 0.25} />
        ))}
      </div>
      <div className="cm-grid">
        {slots.map((s) => (
          <div key={s.slot} className="cm-card">
            <SwatchCard cloth={s.cloth} />
            <div className="min-w-0">
              <p className="cm-legend-slot">{SLOT_LABEL[s.slot]}</p>
              <p className="cm-legend-name">{s.cloth?.name ?? '未入衣橱'}</p>
            </div>
          </div>
        ))}
      </div>
      <p className="cm-note">颜色取自你上传的原图（每件取主色），只表达这套的配色，不代表版型。</p>
    </div>
  )
}

/** 比例条的一段：宽度按槽位面积占比，颜色取该件主色 */
function SwatchBar({ cloth, weight }: { cloth: WardrobeRecord | null; weight: number }) {
  const color = useSlotColor(cloth)
  return (
    <span
      className="cm-bar-seg"
      style={{
        flexGrow: weight,
        backgroundColor: cloth ? color : 'transparent',
        borderRight: cloth ? 'none' : '1px dashed rgba(120,120,120,0.4)',
      }}
    />
  )
}

/** 单件色卡：主色大块 + 取不到色时的中性底 */
function SwatchCard({ cloth }: { cloth: WardrobeRecord | null }) {
  const color = useSlotColor(cloth)
  return (
    <span
      className="cm-swatch"
      style={{
        backgroundColor: cloth ? color : '#F3F1EC',
        border: cloth ? '1px solid rgba(0,0,0,0.06)' : '1px dashed rgba(120,120,120,0.4)',
      }}
    />
  )
}
