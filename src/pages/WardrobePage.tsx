import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Images, Plus, Search, Shirt, Trash2 } from 'lucide-react'
import FilterBar, { type WardrobeFilters } from '../components/wardrobe/FilterBar'
import ClothCard from '../components/wardrobe/ClothCard'
import ClothForm from '../components/wardrobe/ClothForm'
import BatchUploadForm from '../components/wardrobe/BatchUploadForm'
import ClothEditForm from '../components/wardrobe/ClothEditForm'
import { backfillHomeWear, listClothes, removeClothes, type WardrobeRecord } from '../lib/wardrobe-store'
import { categoryLabel, colorLabel } from '../lib/tagging'

type WardrobeSort = 'new' | 'worn' | 'name'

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
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<WardrobeSort>('new')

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

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    const rows = records.filter((r) => {
      if (filters.category && r.category !== filters.category) return false
      if (filters.color && r.color !== filters.color) return false
      if (filters.season && r.season !== filters.season && r.season !== 'ALL') return false
      if (!q) return true
      // 关键词同时搜名称、品牌和中文品类 / 颜色，输入「黑」「外套」也能命中
      const haystack = [r.name, r.brand ?? '', categoryLabel(r.category), colorLabel(r.color)].join(' ').toLowerCase()
      return haystack.includes(q)
    })
    return rows.sort((a, b) => {
      if (sort === 'worn') return (b.wornCount ?? 0) - (a.wornCount ?? 0) || b.createdAt - a.createdAt
      if (sort === 'name') return a.name.localeCompare(b.name, 'zh-Hans-CN')
      return b.createdAt - a.createdAt
    })
  }, [records, filters, query, sort])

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
      <div className="flex flex-col gap-2 px-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h1 className="whitespace-nowrap text-lg font-semibold text-gray-800">我的衣橱</h1>
          <p className="text-xs text-gray-400">共 {records.length} 件衣物</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            onClick={() => {
              setShowBatch(false)
              setShowSingle((v) => !v)
            }}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-indigo-600 px-3 py-1.5 text-sm text-white hover:bg-indigo-500"
          >
            <Plus size={16} /> 单件上传
          </button>
          <button
            onClick={() => {
              setShowSingle(false)
              setShowBatch((v) => !v)
            }}
            className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm text-indigo-600 hover:bg-indigo-100"
          >
            <Images size={16} /> 批量上传
          </button>
          <button
            onClick={toggleManage}
            className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm ${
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

      <div className="flex items-center gap-2 px-4">
        <div className="relative min-w-0 flex-1">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜名称、品牌、颜色"
            aria-label="搜索衣物"
            className="w-full rounded-lg border border-gray-200 bg-white py-1.5 pl-8 pr-2 text-sm text-gray-700 outline-none focus:border-indigo-400"
          />
        </div>
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as WardrobeSort)}
          aria-label="排序方式"
          className="shrink-0 rounded-lg border border-gray-200 bg-white px-2 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400"
        >
          <option value="new">最近添加</option>
          <option value="worn">穿得最多</option>
          <option value="name">按名称</option>
        </select>
      </div>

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
            {records.length === 0
              ? '还没有衣物，点「单件上传」或「批量上传」添加第一件'
              : query.trim()
                ? `没找到含「${query.trim()}」的衣物，换个词试试`
                : '没有符合筛选条件的衣物'}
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
