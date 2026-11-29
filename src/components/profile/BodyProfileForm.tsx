import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { UserRound } from 'lucide-react'
import { CATEGORY_OPTIONS } from '../../lib/tagging'
import { getProfile, saveProfile } from '../../lib/profile-store'
import type { BodyProfile, ClothCategory } from '../../types/models'

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

/** 需要记录常穿尺码的品类 */
const SIZE_CATEGORIES: ClothCategory[] = ['TOP', 'BOTTOM', 'OUTER', 'DRESS', 'SHOES']

function toNumber(value: string): number | null {
  const trimmed = value.trim()
  if (!trimmed) return null
  const num = Number(trimmed)
  return Number.isFinite(num) ? num : null
}

export default function BodyProfileForm() {
  const [heightCm, setHeightCm] = useState('')
  const [weightKg, setWeightKg] = useState('')
  const [shoulderCm, setShoulderCm] = useState('')
  const [chestCm, setChestCm] = useState('')
  const [waistCm, setWaistCm] = useState('')
  const [sizes, setSizes] = useState<Partial<Record<ClothCategory, string>>>({})
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    getProfile()
      .then((profile) => {
        if (!profile) return
        setHeightCm(profile.heightCm != null ? String(profile.heightCm) : '')
        setWeightKg(profile.weightKg != null ? String(profile.weightKg) : '')
        setShoulderCm(profile.shoulderCm != null ? String(profile.shoulderCm) : '')
        setChestCm(profile.chestCm != null ? String(profile.chestCm) : '')
        setWaistCm(profile.waistCm != null ? String(profile.waistCm) : '')
        setSizes(profile.sizes)
      })
      .catch(() => setError('身体档案读取失败'))
  }, [])

  function handleSizeChange(category: ClothCategory, value: string) {
    setSizes((prev) => ({ ...prev, [category]: value }))
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(false)
    setError('')
    const profile: BodyProfile = {
      heightCm: toNumber(heightCm),
      weightKg: toNumber(weightKg),
      shoulderCm: toNumber(shoulderCm),
      chestCm: toNumber(chestCm),
      waistCm: toNumber(waistCm),
      sizes: Object.fromEntries(
        Object.entries(sizes).filter(([, v]) => v.trim() !== ''),
      ),
      updatedAt: Date.now(),
    }
    try {
      await saveProfile(profile)
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mx-4 space-y-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <UserRound size={18} className="text-indigo-500" />
        <h2 className="text-sm font-semibold text-gray-800">身体档案</h2>
        <span className="text-xs text-gray-400">只填一次，用于合身判断</span>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">身高（cm）</span>
          <input type="number" className={inputClass} value={heightCm} onChange={(e) => setHeightCm(e.target.value)} placeholder="176" />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">体重（kg）</span>
          <input type="number" className={inputClass} value={weightKg} onChange={(e) => setWeightKg(e.target.value)} placeholder="74" />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">肩宽（cm）</span>
          <input type="number" className={inputClass} value={shoulderCm} onChange={(e) => setShoulderCm(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">胸围（cm）</span>
          <input type="number" className={inputClass} value={chestCm} onChange={(e) => setChestCm(e.target.value)} />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-gray-400">腰围（cm）</span>
          <input type="number" className={inputClass} value={waistCm} onChange={(e) => setWaistCm(e.target.value)} />
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-xs text-gray-400">各品类常穿尺码</p>
        <div className="grid grid-cols-2 gap-3">
          {SIZE_CATEGORIES.map((category) => (
            <label key={category} className="block space-y-1">
              <span className="text-xs text-gray-500">
                {CATEGORY_OPTIONS.find((o) => o.value === category)?.label}
              </span>
              <input
                className={inputClass}
                value={sizes[category] ?? ''}
                onChange={(e) => handleSizeChange(category, e.target.value)}
                placeholder="如 M / 175/92A / 42"
              />
            </label>
          ))}
        </div>
      </div>

      {error && <p className="text-xs text-red-500">{error}</p>}

      <div className="flex items-center justify-end gap-2">
        {saved && <span className="text-xs text-green-600">已保存</span>}
        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm text-white hover:bg-indigo-500">
          保存档案
        </button>
      </div>
    </form>
  )
}
