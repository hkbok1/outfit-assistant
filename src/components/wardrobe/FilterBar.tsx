import type { ChangeEvent } from 'react'
import { CATEGORY_OPTIONS, SEASON_OPTIONS, COLOR_OPTIONS } from '../../lib/tagging'

export interface WardrobeFilters {
  category: string
  color: string
  season: string
}

interface FilterBarProps {
  filters: WardrobeFilters
  onChange: (next: WardrobeFilters) => void
}

const selectClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

export default function FilterBar({ filters, onChange }: FilterBarProps) {
  const update =
    (key: keyof WardrobeFilters) =>
    (event: ChangeEvent<HTMLSelectElement>) =>
      onChange({ ...filters, [key]: event.target.value })

  return (
    <div className="grid grid-cols-3 gap-2 px-4">
      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-400">品类</span>
        <select className={selectClass} value={filters.category} onChange={update('category')}>
          <option value="">全部</option>
          {CATEGORY_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-400">颜色</span>
        <select className={selectClass} value={filters.color} onChange={update('color')}>
          <option value="">全部</option>
          {COLOR_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>

      <label className="flex flex-col gap-1">
        <span className="text-xs text-gray-400">季节</span>
        <select className={selectClass} value={filters.season} onChange={update('season')}>
          <option value="">全部</option>
          {SEASON_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
    </div>
  )
}
