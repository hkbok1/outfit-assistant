import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Images, X } from 'lucide-react'
import { fallbackTitle, ruleRecognize } from '../../lib/tagging'
import {
  requestVisionRecognize,
  hasVisionApiKey,
  decodeImageFile,
  imageQualityIssue,
  cropBlob,
  visionFailureMessage,
  visionMultiMessage,
} from '../../lib/vision'
import type { VisionTagResult } from '../../lib/vision'
import GarmentConfirmList, { type EditableGarmentRow } from './GarmentConfirmList'
import { judgeFit } from '../../lib/fit'
import { getProfile } from '../../lib/profile-store'
import { saveClothes, listClothes, findExistingSame } from '../../lib/wardrobe-store'

/** AI 识别串行间隔：代理限 10 次/分钟，6.5s 一张留出窗口余量；429 仍有退避重试 */
const BATCH_INTERVAL_MS = 6500

interface BatchUploadFormProps {
  onSaved: () => void
  onCancel: () => void
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

export default function BatchUploadForm({ onSaved, onCancel }: BatchUploadFormProps) {
  const [rows, setRows] = useState<EditableGarmentRow[]>([])
  const [phase, setPhase] = useState<'pick' | 'processing' | 'review'>('pick')
  const [saving, setSaving] = useState(false)
  const [done, setDone] = useState(0)
  /** 进度按照片张数计；保存汇总按记录条数计 */
  const [photoCount, setPhotoCount] = useState(0)
  const [summary, setSummary] = useState<{ success: number; fail: number; dup: number } | null>(null)
  const [batchNotice, setBatchNotice] = useState('')
  const [retryingId, setRetryingId] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const previewUrls = useRef<string[]>([])

  useEffect(() => {
    const urls = previewUrls.current
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  async function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? [])
    if (!picked.length) return
    setSummary(null)
    setRows([])
    setBatchNotice('')
    setDone(0)
    setPhotoCount(picked.length)
    setPhase('processing')

    const collected: EditableGarmentRow[] = []

    try {
      for (let i = 0; i < picked.length; i++) {
        const file = picked[i]
        const readable = await decodeImageFile(file)

        if (!readable) {
          collected.push({
            id: crypto.randomUUID(),
            file: null,
            preview: null,
            name: '',
            category: 'OTHER',
            color: 'OTHER',
            style: 'OTHER',
            season: 'ALL',
            broken: true,
          })
        } else {
        const preview = URL.createObjectURL(file)
        previewUrls.current.push(preview)
        const rule = ruleRecognize(file)
        const quality = await imageQualityIssue(file)
        if (quality) {
          collected.push({
            id: crypto.randomUUID(),
            file,
            preview,
            name: fallbackTitle(rule.name),
            category: rule.category,
            color: rule.color,
            style: rule.style,
            season: rule.season,
            broken: false,
            aiError: true,
            aiErrorReason: quality,
          })
          setDone(i + 1)
          await sleep(BATCH_INTERVAL_MS)
          continue
        }

        let garments: VisionTagResult[] = []
        let aiError = false
        let aiErrorReason = ''
        if (hasVisionApiKey()) {
          const outcome = await requestVisionRecognize(file)
          if (outcome.status === 'error') {
            aiError = true
            aiErrorReason = visionFailureMessage(outcome)
          } else {
            garments = outcome.result ?? []
            if (garments.length >= 2) {
              setBatchNotice(visionMultiMessage(outcome.shotType ?? 'multi', garments.length))
            }
            if (outcome.lowConfidence) {
              aiError = true
              aiErrorReason = '部分标签置信度较低，请逐件核对或手动选择'
            }
          }
        }

        if (garments.length === 0) {
          // 代理未配置 / 失败 / 未识别出条目：保留规则预填一行，失败挂标记，不阻断
          collected.push({
            id: crypto.randomUUID(),
            file,
            preview,
            name: fallbackTitle(rule.name),
            category: rule.category,
            color: rule.color,
            style: rule.style,
            season: rule.season,
            broken: false,
            aiError,
            aiErrorReason,
          })
        } else {
          // 一件照片拆出多条记录；按 bbox 裁出各自专属图，bbox 缺失 / 裁剪失败回退原图
          for (const g of garments) {
            const cropped = await cropBlob(file, g.bbox)
            const croppedUrl = URL.createObjectURL(cropped)
            previewUrls.current.push(croppedUrl)
            collected.push({
              id: crypto.randomUUID(),
              file: cropped,
              preview: croppedUrl,
              name: g.name || fallbackTitle(rule.name),
              category: g.category,
              color: g.color,
              style: g.style,
              season: g.season,
              broken: false,
            })
          }
        }
      }

        setDone(i + 1)
        await sleep(BATCH_INTERVAL_MS)
      }

      const existing = await listClothes()
      const rowsWithDup = collected.map((row) => ({
        ...row,
        duplicate: !row.broken && findExistingSame(row, existing) !== null,
      }))
      setRows(rowsWithDup)
      setPhase('review')
    } catch {
      setRows(collected)
      setPhase(collected.length > 0 ? 'review' : 'pick')
      setBatchNotice('批量处理未完成，请重试')
    }
  }

  function updateRow(id: string, field: 'name' | 'category' | 'color' | 'style' | 'season', value: string) {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((row) => row.id !== id))
  }

  /** 逐行重试：失败行保留原图，成功后回填/裁剪；多件时提示并保留第一件 */
  async function retryRow(id: string) {
    const row = rows.find((r) => r.id === id)
    if (!row?.file || retryingId) return
    setRetryingId(id)
    try {
      const retryFile =
        row.file instanceof File
          ? row.file
          : new File([row.file], 'retry.jpg', { type: row.file.type || 'image/jpeg' })
      const outcome = await requestVisionRecognize(retryFile)
      const garments = outcome.result ?? []
      if (outcome.status === 'error' || garments.length === 0) {
        setRows((prev) =>
          prev.map((r) =>
            r.id === id
              ? {
                  ...r,
                  aiError: true,
                  aiErrorReason:
                    outcome.status === 'error'
                      ? visionFailureMessage(outcome)
                      : '未识别到衣物，请单件拍摄或手动选择',
                }
              : r,
          ),
        )
        return
      }
      const first = garments[0]
      const cropped = await cropBlob(retryFile, first.bbox)
      const url = URL.createObjectURL(cropped)
      previewUrls.current.push(url)
      setRows((prev) =>
        prev.map((r) =>
          r.id === id
            ? {
                ...r,
                file: cropped,
                preview: url,
                name: first.name || r.name,
                category: first.category,
                color: first.color,
                style: first.style,
                season: first.season,
                aiError: false,
                aiErrorReason: '',
              }
            : r,
        ),
      )
      if (garments.length > 1) {
        setBatchNotice(visionMultiMessage(outcome.shotType ?? 'multi', garments.length))
      }
    } catch {
      setRows((prev) =>
        prev.map((r) => (r.id === id ? { ...r, aiError: true, aiErrorReason: '重试失败，请稍后再试' } : r)),
      )
    } finally {
      setRetryingId(null)
    }
  }

  async function handleSaveAll() {
    setSaving(true)
    const profile = await getProfile().catch(() => null)
    let success = 0
    let fail = 0
    let dup = 0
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
          imageBlob: row.file as Blob,
          labelBlob: null,
          fit,
        })
        success += 1
        if (row.duplicate) dup += 1
      } catch {
        fail += 1
      }
    }

    setSummary({ success, fail, dup })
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
          <span className="text-xs text-gray-400">可一次选多张，逐张解码并 AI 识别；同框多件会自动拆分</span>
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
          <p className="text-sm text-gray-700">正在识别第 {done}/{photoCount} 张…</p>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
            <div
              className="h-full rounded-full bg-indigo-500 transition-all"
              style={{ width: `${photoCount ? (done / photoCount) * 100 : 0}%` }}
            />
          </div>
        </div>
      )}

      {phase === 'review' && (
        <>
          {batchNotice && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
              {batchNotice}
            </p>
          )}
          <GarmentConfirmList
            rows={rows}
            onUpdate={updateRow}
            onRemove={removeRow}
            onRetry={retryRow}
            retryingId={retryingId}
          />

          {summary && (
            <p className="text-sm text-gray-700">
              保存完成：成功 {summary.success} 件，失败 {summary.fail} 件
              {summary.dup > 0 && `，其中 ${summary.dup} 件与衣橱已有同款`}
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
