import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Images, Plus, Shirt } from 'lucide-react'
import FilterBar, { type WardrobeFilters } from '../components/wardrobe/FilterBar'
import ClothCard from '../components/wardrobe/ClothCard'
import ClothForm from '../components/wardrobe/ClothForm'
import BatchUploadForm from '../components/wardrobe/BatchUploadForm'
import ClothEditForm from '../components/wardrobe/ClothEditForm'
import { listClothes, removeClothes, type WardrobeRecord } from '../lib/wardrobe-store'

export default function WardrobePage() {
  const [records, setRecords] = useState<WardrobeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const [showSingle, setShowSingle] = useState(() => searchParams.get('new') === '1')
  const [showBatch, setShowBatch] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [filters, setFilters] = useState<WardrobeFilters>({ category: '', color: '', season: '' })

  const refresh = useCallback(async () => {
    try {
      const rows = await listClothes()
      setRecords(rows)
      setError('')
    } catch {
      setError('衣橱读取失败，请重试')
    } finally {
      setLoading(false)
    }
  }, [])

  // 关闭单件表单并清掉直达参数，避免刷新后重复自动展开
  const closeSingle = useCallback(() => {
    setShowSingle(false)
    if (searchParams.get('new') === '1') setSearchParams({}, { replace: true })
  }, [searchParams, setSearchParams])

  useEffect(() => {
    refresh()
  }, [refresh])

  const editing = editingId ? records.find((record) => record.id === editingId) ?? null : null

  const filtered = useMemo(
    () =>
      records.filter(
        (r) =>
          (!filters.category || r.category === filters.category) &&
          (!filters.color || r.color === filters.color) &&
          (!filters.season || r.season === filters.season || r.season === 'ALL'),
      ),
    [records, filters],
  )

  async function handleDelete(id: string) {
    if (!window.confirm('确定删除这件衣物？删除后不可恢复。')) return
    try {
      await removeClothes(id)
      await refresh()
    } catch {
      setError('删除失败，请重试')
    }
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

      {editing && (
        <ClothEditForm
          record={editing}
          onCancel={() => setEditingId(null)}
          onSaved={() => {
            setEditingId(null)
            void refresh()
          }}
        />
      )}

      <FilterBar filters={filters} onChange={setFilters} />

      {error && (
        <div className="mx-4 flex items-center justify-between rounded-xl bg-red-50 px-3 py-2 text-xs text-red-500">
          <span>{error}</span>
          <button onClick={() => void refresh()} className="underline">
            重试
          </button>
        </div>
      )}

      {loading ? (
        <p className="px-4 text-sm text-gray-400">加载中…</p>
      ) : filtered.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
          <Shirt className="text-gray-300" size={32} />
          <p className="text-sm text-gray-400">
            {records.length === 0 ? '还没有衣物，点「单件上传」或「批量上传」添加第一件' : '没有符合筛选条件的衣物'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 px-4 pb-4">
          {filtered.map((record) => (
            <ClothCard
              key={record.id}
              record={record}
              onDelete={handleDelete}
              onEdit={(id) => {
                setShowSingle(false)
                setShowBatch(false)
                setEditingId(id)
              }}
            />
          ))}
        </div>
      )}
    </div>
  )
}
