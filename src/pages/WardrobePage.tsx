import { useCallback, useEffect, useMemo, useState } from 'react'
import { Plus, Shirt } from 'lucide-react'
import FilterBar, { type WardrobeFilters } from '../components/wardrobe/FilterBar'
import ClothCard from '../components/wardrobe/ClothCard'
import ClothForm from '../components/wardrobe/ClothForm'
import { listClothes, removeClothes, type WardrobeRecord } from '../lib/wardrobe-store'

export default function WardrobePage() {
  const [records, setRecords] = useState<WardrobeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [filters, setFilters] = useState<WardrobeFilters>({ category: '', color: '', season: '' })

  const refresh = useCallback(async () => {
    const rows = await listClothes()
    setRecords(rows)
    setLoading(false)
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  const filtered = useMemo(
    () =>
      records.filter(
        (r) =>
          (!filters.category || r.category === filters.category) &&
          (!filters.color || r.color === filters.color) &&
          (!filters.season || r.season === filters.season),
      ),
    [records, filters],
  )

  async function handleDelete(id: string) {
    await removeClothes(id)
    refresh()
  }

  return (
    <div className="flex h-full flex-col gap-3 py-4">
      <div className="flex items-center justify-between px-4">
        <div>
          <h1 className="text-lg font-semibold text-gray-800">我的衣橱</h1>
          <p className="text-xs text-gray-400">共 {records.length} 件衣物</p>
        </div>
        <button
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-500"
        >
          <Plus size={16} /> 上传衣物
        </button>
      </div>

      {showForm && (
        <ClothForm
          onSaved={() => {
            setShowForm(false)
            refresh()
          }}
          onCancel={() => setShowForm(false)}
        />
      )}

      <FilterBar filters={filters} onChange={setFilters} />

      {loading ? (
        <p className="px-4 text-sm text-gray-400">加载中…</p>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <Shirt className="text-gray-300" size={32} />
          <p className="text-sm text-gray-400">
            {records.length === 0 ? '还没有衣物，点「上传衣物」添加第一件' : '没有符合筛选条件的衣物'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 px-4 pb-4">
          {filtered.map((record) => (
            <ClothCard key={record.id} record={record} onDelete={handleDelete} />
          ))}
        </div>
      )}
    </div>
  )
}
