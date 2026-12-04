import { useEffect, useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import { categoryLabel, seasonLabel, colorLabel, colorDot, styleLabel } from '../../lib/tagging'
import type { FitVerdict } from '../../types/models'

const FIT_META: Record<FitVerdict, { label: string; className: string }> = {
  FIT: { label: '合身', className: 'bg-green-50 text-green-600' },
  LOOSE: { label: '偏宽松', className: 'bg-blue-50 text-blue-600' },
  TIGHT: { label: '偏紧', className: 'bg-orange-50 text-orange-600' },
  UNKNOWN: { label: '数据不足', className: 'bg-gray-100 text-gray-400' },
}

interface ClothCardProps {
  record: WardrobeRecord
  onDelete: (id: string) => void
  onEdit: (id: string) => void
  selectable?: boolean
  selected?: boolean
  onToggle?: (id: string) => void
}

export default function ClothCard({
  record,
  onDelete,
  onEdit,
  selectable = false,
  selected = false,
  onToggle,
}: ClothCardProps) {
  const [imageUrl, setImageUrl] = useState<string>()

  useEffect(() => {
    const url = URL.createObjectURL(record.imageBlob)
    setImageUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [record.imageBlob])

  // 仅合身/偏宽松/偏紧显示标签；fit 缺失或 UNKNOWN（数据不足、无档案、无尺码）不渲染灰色标签
  const verdict = record.fit?.verdict
  const fit = verdict && verdict !== 'UNKNOWN' ? FIT_META[verdict] : null

  return (
    <div
      className={`overflow-hidden rounded-2xl border bg-white shadow-sm ${
        selectable && selected ? 'border-indigo-500 ring-2 ring-indigo-200' : 'border-gray-100'
      }`}
      onClick={selectable ? () => onToggle?.(record.id) : undefined}
      role={selectable ? 'checkbox' : undefined}
      aria-checked={selectable ? selected : undefined}
    >
      <div className="relative aspect-square bg-gray-50">
        {imageUrl && (
          <img src={imageUrl} alt={record.name} className="h-full w-full object-cover" />
        )}
        {selectable && (
          <span className="absolute left-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-white/90">
            <input type="checkbox" checked={selected} readOnly aria-label={`选择${record.name}`} />
          </span>
        )}
        {!selectable && (
          <div className="absolute right-2 top-2 flex gap-1">
            <button
              onClick={() => onEdit(record.id)}
              aria-label="编辑这件衣物"
              className="rounded-full bg-white/80 p-1.5 text-gray-400 hover:text-indigo-600"
            >
              <Pencil size={16} />
            </button>
            <button
              onClick={() => onDelete(record.id)}
              aria-label="删除这件衣物"
              className="rounded-full bg-white/80 p-1.5 text-gray-400 hover:text-red-500"
            >
              <Trash2 size={16} />
            </button>
          </div>
        )}
      </div>

      <div className="space-y-1.5 p-2.5">
        <p className="truncate text-sm font-medium text-gray-800">{record.name}</p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
          <span className="inline-flex items-center gap-1">
            <span
              className="h-2.5 w-2.5 rounded-full border border-gray-200"
              style={{ backgroundColor: colorDot(record.color) }}
            />
            {colorLabel(record.color)}
          </span>
          <span>· {categoryLabel(record.category)}</span>
          <span>· {seasonLabel(record.season)}</span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
          <span>{styleLabel(record.style)}</span>
          {record.sizeLabel && <span>· 尺码 {record.sizeLabel}</span>}
        </div>
        {record.brand && (
          <p className="text-[11px] text-gray-400">品牌参考：{record.brand}·未经核验</p>
        )}
        {fit && (
          <span className={`inline-block rounded-full px-2 py-0.5 text-xs ${fit.className}`}>
            {fit.label}
          </span>
        )}
      </div>
    </div>
  )
}
