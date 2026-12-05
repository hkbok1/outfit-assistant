import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Images, Plus, Shirt, Trash2 } from 'lucide-react'
import FilterBar, { type WardrobeFilters } from '../components/wardrobe/FilterBar'
import ClothCard from '../components/wardrobe/ClothCard'
import ClothForm from '../components/wardrobe/ClothForm'
import BatchUploadForm from '../components/wardrobe/BatchUploadForm'
import ClothEditForm from '../components/wardrobe/ClothEditForm'
import { backfillHomeWear, listClothes, removeClothes, type WardrobeRecord } from '../lib/wardrobe-store'

export default function WardrobePage() {
  const [records, setRecords] = useState<WardrobeRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [searchParams, setSearchParams] = useSearchParams()
  const [showSingle, setShowSingle] = useState(() => searchParams.get('new') === '1')
  const [showBatch, setShowBatch] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [manageMode, setManageMode] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set())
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
    void backfillHomeWear().finally(() => refresh())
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

  function toggleManage() {
    setManageMode((value) => {
      if (value) setSelectedIds(new Set())
      return !value
    })
    setShowSingle(false)
    setShowBatch(false)
    setEditingId(null)
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((record) => selectedIds.has(record.id))

  function toggleSelectAll() {
    setSelectedIds((prev) => {
      if (allVisibleSelected) {
        const next = new Set(prev)
        filtered.forEach((record) => next.delete(record.id))
        return next
      }
      const next = new Set(prev)
      filtered.forEach((record) => next.add(record.id))
      return next
    })
  }

  async function handleDelete(id: string) {
    if (!window.confirm('确定删除这件衣物？删除后不可恢复。')) return
    try {
      await removeClothes(id)
      setSelectedIds((prev) => {
        const next = new Set(prev)
        next.delete(id)
        return next
      })
      await refresh()
    } catch {
      setError('删除失败，请重试')
    }
  }

  async function handleBulkDelete() {
    const ids = [...selectedIds]
    if (ids.length === 0) return
    if (!window.confirm(`将删除 ${ids.length} 件衣物，删除后不可恢复。确定吗？`)) return
    try {
      await Promise.all(ids.map((id) => removeClothes(id)))
      setSelectedIds(new Set())
      setManageMode(false)
      await refresh()
    } catch {
      setError('批量删除失败，请重试')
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
          <button
            onClick={toggleManage}
            className={`rounded-full border px-3 py-1.5 text-sm ${
              manageMode
                ? 'border-gray-300 bg-white text-gray-600'
                : 'border-gray-200 bg-white text-gray-600 hover:border-indigo-200 hover:text-indigo-600'
            }`}
          >
            {manageMode ? '完成' : '管理'}
          </button>
        </div>
      </div>

      {manageMode && (
        <div className="mx-4 flex flex-wrap items-center gap-2 rounded-xl bg-gray-100 px-3 py-2 text-sm">
          <button type="button" onClick={toggleSelectAll} className="rounded-full bg-white px-3 py-1 text-gray-600">
            {allVisibleSelected ? '取消全选' : '全选'}
          </button>
          <span className="text-xs text-gray-500">已选 {selectedIds.size} 件</span>
          <button
            type="button"
            onClick={() => void handleBulkDelete()}
            disabled={selectedIds.size === 0}
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-red-50 px-3 py-1 text-red-600 disabled:opacity-40"
          >
            <Trash2 size={14} /> 删除选中（{selectedIds.size}）
          </button>
        </div>
      )}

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
            void refresh()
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
              selectable={manageMode}
              selected={selectedIds.has(record.id)}
              onToggle={toggleSelected}
            />
          ))}
        </div>
      )}
    </div>
  )
}
