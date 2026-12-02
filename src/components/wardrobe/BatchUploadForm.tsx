import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Images, Trash2, Upload, X } from 'lucide-react'
import {
  CATEGORY_OPTIONS,
  SEASON_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  ruleRecognize,
} from '../../lib/tagging'
import {
  requestVisionRecognize,
  hasVisionApiKey,
  decodeImageFile,
} from '../../lib/vision'
import { judgeFit } from '../../lib/fit'
import { getProfile } from '../../lib/profile-store'
import { saveClothes } from '../../lib/wardrobe-store'
import type { ClothCategory, Season } from '../../types/models'

/** AI 识别串行间隔：每张之间至少 500ms，避免并发请求 */
const BATCH_INTERVAL_MS = 500

interface BatchRow {
  id: string
  file: File | null
  preview: string | null
  name: string
  category: ClothCategory
  color: string
  style: string
  season: Season
  /** 解码失败：该行标红，可移除，不参与保存 */
  broken: boolean
  /** 该行是否仍在识别中 */
  processing: boolean
}

interface BatchUploadFormProps {
  onSaved: () => void
  onCancel: () => void
}

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export default function BatchUploadForm({ onSaved, onCancel }: BatchUploadFormProps) {
  const [rows, setRows] = useState<BatchRow[]>([])
  const [phase, setPhase] = useState<'pick' | 'processing' | 'review'>('pick')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(0)
  const [summary, setSummary] = useState<{ success: number; fail: number } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrls = useRef<string[]>([])

  useEffect(() => {
    return () => {
      previewUrls.current.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  function patchRow(id: string, partial: Partial<BatchRow> | ((cur: BatchRow) => Partial<BatchRow>)) {
    setRows((prev) =>
      prev.map((row) =>
        row.id === id ? { ...row, ...(typeof partial === 'function' ? partial(row) : partial) } : row,
      ),
    )
  }

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? [])
    if (!picked.length) return
    setSummary(null)

    const init: BatchRow[] = picked.map((file) => ({
      id: crypto.randomUUID(),
      file,
      preview: null,
      name: '',
      category: 'OTHER',
      color: 'OTHER',
      style: 'OTHER',
      season: 'ALL',
      broken: false,
      processing: true,
    }))
    setRows(init)
    setDone(0)
    setPhase('processing')

    for (let i = 0; i < picked.length; i++) {
      const file = picked[i]
      const rowId = init[i].id

      const readable = await decodeImageFile(file)
      if (!readable) {
        patchRow(rowId, { broken: true, processing: false, file: null, preview: null })
      } else {
        const preview = URL.createObjectURL(file)
        previewUrls.current.push(preview)
        const rule = ruleRecognize(file)
        patchRow(rowId, {
          preview,
          name: rule.name,
          category: rule.category,
          color: rule.color,
          style: rule.style,
          season: rule.season,
        })

        if (hasVisionApiKey()) {
          const outcome = await requestVisionRecognize(file)
          if (outcome.status === 'ok' && outcome.result) {
            const r = outcome.result
            patchRow(rowId, (cur) => ({
              category: r.category,
              color: r.color,
              style: r.style,
              season: r.season,
              // 名称未被用户改过（仍等于规则预填值）才用 AI 名称覆盖
              name: r.name && cur.name === rule.name ? r.name : cur.name,
            }))
          }
          // error / no-key：保持规则预填 / 默认值，继续下一张
        }
        patchRow(rowId, { processing: false })
      }

      setDone(i + 1)
      await sleep(BATCH_INTERVAL_MS)
    }

    setPhase('review')
  }

  function updateRowField(id: string, field: 'name' | 'category' | 'color' | 'style' | 'season', value: string) {
    patchRow(id, { [field]: value } as Partial<BatchRow>)
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((row) => row.id !== id))
  }

  async function handleSaveAll() {
    setSaving(true)
    const profile = await getProfile()
    let success = 0
    let fail = 0
    const valid = rows.filter((row) => !row.broken && row.file)

    for (const row of valid) {
      try {
        const fit = judgeFit({
          category: row.category,
          sizeParsed: null,
          sizeLabel: '',
          profile,
        })
        await saveClothes({
          name: row.name.trim() || '未命名衣物',
          category: row.category,
          color: row.color,
          style: row.style,
          season: row.season,
          sizeLabel: '',
          sizeParsed: null,
          note: '',
          imageBlob: row.file as File,
          labelBlob: null,
          fit,
        })
        success += 1
      } catch {
        fail += 1
      }
    }

    setSummary({ success, fail })
    setSaving(false)
  }

  const validCount = rows.filter((row) => !row.broken).length

  return (
    <form className="mx-4 space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800">批量上传</h2>
        <button type="button" onClick={onCancel} aria-label="关闭表单" className="text-gray-400 hover:text-gray-600">
          <X size={18} />
        </button>
      </div>

      {phase === 'pick' && (
        <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-gray-300 px-4 py-8 text-gray-500 hover:border-indigo-400 hover:text-indigo-500">
          <Images size={28} className="text-gray-300" />
          <span className="text-sm">选择多张衣物照片</span>
          <span className="text-xs text-gray-400">可一次选多张，逐张解码并 AI 识别</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={handlePick}
          />
        </label>
      )}

      {phase === 'processing' && (
        <div className="space-y-2 py-2">
          <p className="text-sm text-gray-700">正在识别第 {done}/{rows.length} 张…</p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all"
              style={{ width: `${rows.length ? (done / rows.length) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}

      {phase === 'review' && (
        <>
          <div className="space-y-3">
            {rows.map((row) => (
              <div
                key={row.id}
                className={`space-y-2 rounded-xl border p-2.5 ${row.broken ? 'border-red-200 bg-red-50' : 'border-gray-100'}`}
              >
                <div className="flex items-center gap-2.5">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gray-50">
                    {row.preview ? (
                      <img src={row.preview} alt="衣物预览" className="h-full w-full object-cover" />
                    ) : (
                      <Upload size={20} className="text-gray-300" />
                    )}
                  </div>
                  <div className="flex-1 space-y-1">
                    {row.broken ? (
                      <p className="text-xs text-red-500">图片无法读取，请移除后重新上传</p>
                    ) : (
                      <input
                        className={inputClass}
                        value={row.name}
                        placeholder="未命名衣物"
                        onChange={(e) => updateRowField(row.id, 'name', e.target.value)}
                      />
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeRow(row.id)}
                    aria-label="移除该行"
                    className="shrink-0 text-gray-400 hover:text-red-500"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>

                {!row.broken && (
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block space-y-1">
                      <span className="text-xs text-gray-400">品类</span>
                      <select
                        className={inputClass}
                        value={row.category}
                        onChange={(e) => updateRowField(row.id, 'category', e.target.value)}
                      >
                        {CATEGORY_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs text-gray-400">颜色</span>
                      <select
                        className={inputClass}
                        value={row.color}
                        onChange={(e) => updateRowField(row.id, 'color', e.target.value)}
                      >
                        {COLOR_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="text-xs text-gray-400">风格</span>
                      <select
                        className={inputClass}
                        value={row.style}
                        onChange={(e) => updateRowField(row.id, 'style', e.target.value)}
                      >
                        {STYLE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}

                {!row.broken && (
                  <label className="block space-y-1">
                    <span className="text-xs text-gray-400">季节</span>
                    <select
                      className={inputClass}
                      value={row.season}
                      onChange={(e) => updateRowField(row.id, 'season', e.target.value)}
                    >
                      {SEASON_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            ))}
          </div>

          {summary && (
            <p className="text-sm text-gray-700">
              保存完成：成功 {summary.success} 件，失败 {summary.fail} 件
            </p>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={summary ? onSaved : onCancel}
              className="rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50"
            >
              {summary ? '完成' : '取消'}
            </button>
            {!summary && (
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || validCount === 0}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {saving ? '保存中…' : `全部保存（${validCount}）`}
              </button>
            )}
          </div>
        </>
      )}
    </form>
  )
}
