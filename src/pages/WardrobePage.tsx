import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Images, Plus, Shirt } from 'lucide-react'
import FilterBar, { type WardrobeFilters } from '../components/wardrobe/FilterBar'
import ClothCard from '../components/wardrobe/ClothCard'
import ClothForm from '../components/wardrobe/ClothForm'
import BatchUploadForm from '../components/wardrobe/BatchUploadForm'
import { listClothes, removeClothes, type WardrobeRecord } from '../lib/wardrobe-store'

export default function WardrobePage() {
  const [records, setRecords] = useState<WardrobeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [searchParams, setSearchParams] = useSearchParams()
  const [showSingle, setShowSingle] = useState(() => searchParams.get('new') === '1')
  const [showBatch, setShowBatch] = useState(false)
  const [filters, setFilters] = useState<WardrobeFilters>({ category: '', color: '', season: '' })

  const refresh = useCallback(async () => {
    const rows = await listClothes()
    setRecords(rows)
    setLoading(false)
  }, [])

  // 关闭单件表单并清掉直达参数，避免刷新后重复自动展开
  const closeSingle = useCallback(() => {
    setShowSingle(false)
    if (searchParams.get('new') === '1') setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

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
        <div className="flex gap-2">
          <button
            onClick={() => {
              setShowBatch(false)
              setShowSingle((v) => !v)
            }}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-500"
          >
            <Plus size={16} /> 单件上传
          </button>
          <button
            onClick={() => {
              setShowSingle(false)
              setShowBatch((v) => !v)
            }}
            className="inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-100"
          >
            <Images size={16} /> 批量上传
          </button>
        </div>
      </div>

      {showSingle && (
        <ClothForm
          onSaved={() => {
            closeSingle()
            refresh()
          }}
          onCancel={closeSingle}
        />
      )}

      {showBatch && (
        <BatchUploadForm
          onSaved={() => {
            setShowBatch(false)
            refresh()
          }}
          onCancel={() => setShowBatch(false)}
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
