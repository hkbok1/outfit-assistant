import { Camera, X } from 'lucide-react'

interface PhotoGuideProps {
  open: boolean
  onClose: () => void
  /** 点「开始拍照」：关闭引导并直接唤起选图/相机 */
  onStart?: () => void
}

/** 上传首次引导：只用现有插画作正/反示例，不新增资产 */
export default function PhotoGuide({ open, onClose, onStart }: PhotoGuideProps) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center">
      <div className="w-full max-w-sm rounded-2xl bg-white p-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
            <Camera size={16} className="text-indigo-500" /> 拍照小提示
          </h2>
          <button type="button" onClick={onClose} aria-label="关闭拍照引导" className="text-gray-400">
            <X size={18} />
          </button>
        </div>

        <ul className="mt-3 space-y-1.5 text-xs text-gray-600">
          <li>1. 光线亮一点，避免背光和浓重阴影</li>
          <li>2. 背景尽量素净，平铺或挂拍都可以</li>
          <li>3. 一次拍一件，正面一张；有反面细节再补一张</li>
        </ul>

        <div className="mt-3 grid grid-cols-2 gap-2">
          <figure className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
            <img src="/illustrations/top-tee-white-cropped.png" alt="正面示例" className="h-28 w-full object-contain" />
            <figcaption className="pb-1.5 text-center text-[11px] text-gray-400">正面示例</figcaption>
          </figure>
          <figure className="overflow-hidden rounded-xl border border-gray-100 bg-gray-50">
            <img src="/illustrations/shirt-chambray.png" alt="反面/细节示例" className="h-28 w-full object-contain" />
            <figcaption className="pb-1.5 text-center text-[11px] text-gray-400">反面/细节示例</figcaption>
          </figure>
        </div>

        <button
          type="button"
          onClick={() => (onStart ? onStart() : onClose())}
          className="mt-3 w-full rounded-xl bg-indigo-600 py-2 text-sm text-white hover:bg-indigo-500"
        >
          开始拍照
        </button>
      </div>
    </div>
  )
}
