import { useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import {
  CATEGORY_OPTIONS,
  SEASON_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  PATTERN_OPTIONS,
} from '../../lib/tagging'
import { updateClothes, type WardrobeRecord } from '../../lib/wardrobe-store'
import { judgeFit } from '../../lib/fit'
import { getProfile } from '../../lib/profile-store'
import type { ClothCategory, Pattern, Season } from '../../types/models'

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

interface ClothEditFormProps {
  record: WardrobeRecord
  onCancel: () => void
  onSaved: () => void
}

/** 已入库衣物编辑：只改名称/四标签，保留图片、id、创建时间 */
export default function ClothEditForm({ record, onCancel, onSaved }: ClothEditFormProps) {
  const [name, setName] = useState(record.name)
  const [brand, setBrand] = useState(record.brand ?? '')
  const [occasion, setOccasion] = useState<'home' | 'commute' | 'sport' | 'formal' | 'general'>(record.occasion ?? (record.homeWear ? 'home' : 'general'))
  const [category, setCategory] = useState<ClothCategory>(record.category)
  const [color, setColor] = useState(record.color)
  const [style, setStyle] = useState(record.style)
  const [season, setSeason] = useState<Season>(record.season)
  const [pattern, setPattern] = useState<Pattern>(record.pattern ?? 'SOLID')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!name.trim()) {
      setError('请填写衣物名称')
      return
    }
    setSaving(true)
    setError('')
    try {
      const profile = await getProfile().catch(() => null)
      const fit = judgeFit({
        category,
        sizeParsed: record.sizeParsed,
        sizeLabel: record.sizeLabel,
        profile,
      })
      await updateClothes({ ...record, name: name.trim(), brand: brand.trim(), occasion, homeWear: occasion === 'home', category, color, style, season, pattern, fit })
      onSaved()
    } catch {
      setError('保存失败，请重试')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-4 space-y-3 rounded-2xl border border-indigo-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800">编辑衣物</h2>
        <button type="button" onClick={onCancel} aria-label="关闭编辑" className="text-gray-400 hover:text-gray-600">
          <X size={18} />
        </button>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-gray-400">名称</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-gray-400">品牌参考（可选，未经核验）</span>
        <input className={inputClass} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="仅 logo 清晰时填写，可留空" />
      </label>

      <label className="block space-y-1">
        <span className="text-xs text-gray-400">场合</span>
        <select className={inputClass} value={occasion} onChange={(e) => setOccasion(e.target.value as typeof occasion)}>
          <option value="general">日常</option>
          <option value="home">家居/睡衣</option>
          <option value="commute">通勤</option>
          <option value="sport">运动</option>
          <option value="formal">正式</option>
        </select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">品类</span>
          <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as ClothCategory)}>
            {CATEGORY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">颜色</span>
          <select className={inputClass} value={color} onChange={(e) => setColor(e.target.value)}>
            {COLOR_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">风格</span>
          <select className={inputClass} value={style} onChange={(e) => setStyle(e.target.value)}>
            {STYLE_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">季节</span>
          <select className={inputClass} value={season} onChange={(e) => setSeason(e.target.value as Season)}>
            {SEASON_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">花纹</span>
          <select className={inputClass} value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
            {PATTERN_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </label>
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50">
          取消
        </button>
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {saving ? '保存中…' : '保存修改'}
        </button>
      </div>
    </form>
  )
}
