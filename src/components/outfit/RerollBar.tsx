import { RefreshCw } from 'lucide-react'
import { ADJUSTMENT_LABEL, type StyleAdjustment } from '../../lib/style-prefs'

interface RerollBarProps {
  /** 是否还有下一候选可切 */
  hasNext: boolean
  /** 空衣橱 / 降级公式等不展示操作条 */
  hidden: boolean
  activeAdjustment: StyleAdjustment | null
  /** 本批刚记下偏好的提示 */
  remembered: boolean
  onReroll: () => void
  onAdjust: (adj: StyleAdjustment | null) => void
}

const ADJUSTMENTS: StyleAdjustment[] = ['YOUNG', 'CASUAL', 'FORMAL']

/** 推荐纠偏操作条：换一套 + 三个风格微调；偏好落库与重排由上层编排 */
export default function RerollBar({
  hasNext,
  hidden,
  activeAdjustment,
  remembered,
  onReroll,
  onAdjust,
}: RerollBarProps) {
  if (hidden) return null
  return (
    <div className="mt-2 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onReroll}
          disabled={!hasNext}
          className="inline-flex items-center gap-1 rounded-full border border-gray-200 bg-white px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50 disabled:opacity-50"
        >
          <RefreshCw size={12} />
          不喜欢，换一套
        </button>
        <span className="text-[11px] text-gray-400">微调本次搭配：</span>
        {ADJUSTMENTS.map((adj) => {
          const active = activeAdjustment === adj
          return (
            <button
              key={adj}
              type="button"
              onClick={() => onAdjust(active ? null : adj)}
              className={`rounded-full px-2.5 py-1 text-[11px] ${
                active
                  ? 'bg-indigo-100 text-indigo-700'
                  : 'bg-gray-50 text-gray-500 hover:bg-gray-100'
              }`}
            >
              {ADJUSTMENT_LABEL[adj]}
            </button>
          )
        })}
      </div>
      {remembered && <p className="text-[11px] text-emerald-600">你的偏好我记下了，下次会往这个方向挑</p>}
    </div>
  )
}
