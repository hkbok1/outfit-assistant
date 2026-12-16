import { useEffect } from 'react'
import { Camera, Sparkles, RefreshCcw, X } from 'lucide-react'
import { ADJUSTMENT_LABEL, type StyleAdjustment } from '../../lib/style-prefs'

interface HomeActionSheetProps {
  open: boolean
  onClose: () => void
  onCapture: () => void
  onAdjust: (adj: StyleAdjustment | null) => void
  onCoach: () => void
  seasonChange: boolean
  activeAdjustment: StyleAdjustment | null
}

const ADJUSTMENTS: StyleAdjustment[] = ['YOUNG', 'CASUAL', 'FORMAL']

/** 首页更多操作抽屉：把拍照、微调、教练这类次级入口从首屏移到这里 */
export default function HomeActionSheet({
  open,
  onClose,
  onCapture,
  onAdjust,
  onCoach,
  seasonChange,
  activeAdjustment,
}: HomeActionSheetProps) {
  useEffect(() => {
    if (!open) return
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  return (
    <>
      <div
        className={open ? 'ha-mask ha-on' : 'ha-mask'}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={open ? 'ha-sheet ha-on' : 'ha-sheet'}
        role="dialog"
        aria-modal="true"
        aria-label="更多操作"
        aria-hidden={!open}
      >
        <div className="ha-head">
          <span className="ha-title">这一套</span>
          <button type="button" className="ha-close" onClick={onClose} aria-label="关闭">
            <X size={17} />
          </button>
        </div>

        <button type="button" className="ha-item" onClick={onCapture}>
          <Camera size={17} />
          <span>拍一件进衣橱</span>
          <span className="ha-hint">自动填品类</span>
        </button>

        <div className="ha-block">
          <span className="ha-label">微调这次推荐</span>
          <div className="ha-chips">
            {ADJUSTMENTS.map((adj) => {
              const active = activeAdjustment === adj
              return (
                <button
                  key={adj}
                  type="button"
                  className={active ? 'ha-chip ha-chip-on' : 'ha-chip'}
                  onClick={() => onAdjust(active ? null : adj)}
                >
                  {ADJUSTMENT_LABEL[adj]}
                </button>
              )
            })}
          </div>
        </div>

        <button type="button" className="ha-item" onClick={onCoach}>
          <Sparkles size={17} />
          <span>AI 教练</span>
          <span className="ha-hint">色彩 · 购物 · 换季</span>
        </button>

        {seasonChange && (
          <button type="button" className="ha-item" onClick={onCoach}>
            <RefreshCcw size={17} />
            <span>复盘这一季的衣橱</span>
            <span className="ha-hint">换季首周</span>
          </button>
        )}
      </div>
    </>
  )
}
