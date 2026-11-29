import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { Upload, X } from 'lucide-react'
import {
  CATEGORY_OPTIONS,
  SEASON_OPTIONS,
  COLOR_OPTIONS,
  recognizeClothing,
} from '../../lib/tagging'
import type { ClothCategory, Season } from '../../types/models'
import { saveClothes } from '../../lib/wardrobe-store'

interface ClothFormProps {
  onSaved: () => void
  onCancel: () => void
}

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

export default function ClothForm({ onSaved, onCancel }: ClothFormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  const [name, setName] = useState('')
  const [category, setCategory] = useState<ClothCategory>('OTHER')
  const [color, setColor] = useState('OTHER')
  const [season, setSeason] = useState<Season>('ALL')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
    }
  }, [preview])

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    if (!picked) return
    setFile(picked)
    if (preview) URL.revokeObjectURL(preview)
    setPreview(URL.createObjectURL(picked))
    // 规则自动打标签，识别结果可在表单里手动修改
    const result = await recognizeClothing(picked)
    setName(result.name)
    setCategory(result.category)
    setColor(result.color)
    setSeason(result.season)
    setError('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!file) {
      setError('请先选择衣物照片')
      return
    }
    if (!name.trim()) {
      setError('请填写衣物名称')
      return
    }
    setSaving(true)
    setError('')
    try {
      await saveClothes({
        name: name.trim(),
        category,
        color,
        season,
        note: note.trim(),
        imageBlob: file,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-4 space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800">上传衣物</h2>
        <button type="button" onClick={onCancel} aria-label="关闭表单" className="text-gray-400 hover:text-gray-600">
          <X size={18} />
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-50">
          {preview ? (
            <img src={preview} alt="衣物预览" className="h-full w-full object-cover" />
          ) : (
            <Upload size={22} className="text-gray-300" />
          )}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-500">
          选择照片
          <input type="file" accept="image/*" className="hidden" onChange={handleFileChange} />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-gray-400">名称</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：白色短袖 T 恤" />
      </label>

      <div className="grid grid-cols-3 gap-2">
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">品类</span>
          <select className={inputClass} value={category} onChange={(e) => setCategory(e.target.value as ClothCategory)}>
            {CATEGORY_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">颜色</span>
          <select className={inputClass} value={color} onChange={(e) => setColor(e.target.value)}>
            {COLOR_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">季节</span>
          <select className={inputClass} value={season} onChange={(e) => setSeason(e.target.value as Season)}>
            {SEASON_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-gray-400">备注（可选）</span>
        <textarea className={inputClass} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="品牌、尺码、材质等" />
      </label>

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
          {saving ? '保存中…' : '保存'}
        </button>
      </div>
    </form>
  )
}
