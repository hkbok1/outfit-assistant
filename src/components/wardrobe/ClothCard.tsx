import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import { categoryLabel, seasonLabel, colorLabel, colorDot } from '../../lib/tagging'

interface ClothCardProps {
  record: WardrobeRecord
  onDelete: (id: string) => void
}

export default function ClothCard({ record, onDelete }: ClothCardProps) {
  const [imageUrl, setImageUrl] = useState<string>()

  useEffect(() => {
    const url = URL.createObjectURL(record.imageBlob)
    setImageUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [record.imageBlob])

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div className="relative aspect-square bg-gray-50">
        {imageUrl && (
          <img src={imageUrl} alt={record.name} className="h-full w-full object-cover" />
        )}
        <button
          onClick={() => onDelete(record.id)}
          aria-label="删除这件衣物"
          className="absolute right-2 top-2 rounded-full bg-white/80 p-1.5 text-gray-400 hover:text-red-500"
        >
          <Trash2 size={16} />
        </button>
      </div>

      <div className="space-y-1 p-2.5">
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
      </div>
    </div>
  )
}
