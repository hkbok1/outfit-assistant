import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Images, X } from 'lucide-react'
import { fallbackTitle, ruleRecognize } from '../../lib/tagging'
import {
  requestVisionRecognize,
  hasVisionApiKey,
  decodeImageFile,
  decodeFailureMessage,
  imageQualityIssue,
  cropBlob,
  interpretVisionOutcome,
} from '../../lib/vision'
import type { VisionTagResult } from '../../lib/vision'
import GarmentConfirmList, { type EditableGarmentRow } from './GarmentConfirmList'
import { judgeFit } from '../../lib/fit'
import { getProfile } from '../../lib/profile-store'
import { saveClothes, listClothes, findExistingSame, QUOTA_HINT } from '../../lib/wardrobe-store'

/** AI 识别串行间隔：代理限 10 次/分钟，6.5s 一张留出窗口余量；429 仍有退避重试 */
/** 两路并发，每路请求间隔至少 500ms；FC 侧限流 30/min，429 仍走共享退避 helper */
const BATCH_LANE_COUNT = 2
const BATCH_LANE_INTERVAL_MS = 500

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

    const collected: EditableGarmentRow[][] = new Array(picked.length)
    let nextIndex = 0
    let completed = 0

    // 图像解码/质量检测/裁剪串行化：浏览器 createImageBitmap 并发解码在部分 Edge 版本会卡死；
    // 只把 AI 请求做 2 路并发，仍满足每路 >=500ms 间隔。
    let decodeChain = Promise.resolve()
    const withImageLock = <T,>(task: () => Promise<T>): Promise<T> => {
      const run = decodeChain.then(task, task)
      decodeChain = run.then(
        () => undefined,
        () => undefined,
      )
      return run
    }

    const processOne = async (file: File): Promise<EditableGarmentRow[]> => {
      try {
        const readable = await withImageLock(() => decodeImageFile(file))
        if (!readable) {
          return [{
            id: crypto.randomUUID(),
            file: null,
            preview: null,
            name: '',
            category: 'OTHER',
            color: 'OTHER',
            style: 'OTHER',
            season: 'ALL',
            brand: '',
            broken: true,
            aiErrorReason: decodeFailureMessage(file),
          }]
        }
        const preview = URL.createObjectURL(file)
        previewUrls.current.push(preview)
        const rule = ruleRecognize(file)
        const quality = await withImageLock(() => imageQualityIssue(file))
        if (quality) {
          return [{
            id: crypto.randomUUID(),
            file,
            preview,
            name: fallbackTitle(rule.name),
            category: rule.category,
            color: rule.color,
            style: rule.style,
            season: rule.season,
            brand: '',
            broken: false,
            aiError: true,
            aiErrorReason: quality,
          }]
        }

        let garments: VisionTagResult[] = []
        let aiErrorReason = ''
        if (hasVisionApiKey()) {
          const result = interpretVisionOutcome(await requestVisionRecognize(file))
          if (result.kind === 'error') {
            aiErrorReason = result.message ?? 'AI 识别失败，可重试或手动选择'
          } else {
            garments = result.items
            if (result.multi) setBatchNotice(result.multiMessage ?? '')
            if (result.lowConfidence) {
              aiErrorReason = '部分标签置信度较低，请逐件核对或手动选择'
            }
          }
        }

        if (garments.length === 0) {
          return [{
            id: crypto.randomUUID(),
            file,
            preview,
            name: fallbackTitle(rule.name),
            category: rule.category,
            color: rule.color,
            style: rule.style,
            season: rule.season,
            brand: '',
            broken: false,
            aiError: true,
            aiErrorReason: aiErrorReason || '没找到可识别的衣物，试试更清晰或取景更紧的图',
          }]
        }

        const rows: EditableGarmentRow[] = []
        for (const g of garments) {
          const cropped = await withImageLock(() => cropBlob(file, g.bbox))
          const croppedUrl = URL.createObjectURL(cropped)
          previewUrls.current.push(croppedUrl)
          rows.push({
            id: crypto.randomUUID(),
            file: cropped,
            preview: croppedUrl,
            name: g.name || fallbackTitle(rule.name),
            category: g.category,
            color: g.color,
            style: g.style,
            season: g.season,
            brand: g.brand ?? '',
            occasion: g.occasion ?? 'general',
            homeWear: g.occasion === 'home' || /睡衣|家居|睡裤|居家|loungewear/i.test(g.name),
            pattern: g.pattern,
            broken: false,
          })
        }
        return rows
      } catch {
        return [{
          id: crypto.randomUUID(),
          file: null,
          preview: null,
          name: '',
          category: 'OTHER',
          color: 'OTHER',
          style: 'OTHER',
          season: 'ALL',
          brand: '',
          broken: true,
        }]
      }
    }

    const lane = async () => {
      while (true) {
        const index = nextIndex
        nextIndex += 1
        if (index >= picked.length) return
        collected[index] = await processOne(picked[index])
        completed += 1
        setDone(completed)
        if (index < picked.length - 1) await sleep(BATCH_LANE_INTERVAL_MS)
      }
    }

    try {
      const laneCount = Math.min(BATCH_LANE_COUNT, picked.length)
      await Promise.all(Array.from({ length: laneCount }, () => lane()))
      const flat = collected.flat().filter((row): row is EditableGarmentRow => Boolean(row))
      const existing = await listClothes()
      const rowsWithDup = flat.map((row) => ({
        ...row,
        duplicate: !row.broken && findExistingSame(row, existing) !== null,
      }))
      setRows(rowsWithDup)
      setPhase('review')
      if (rowsWithDup.length === 0 || rowsWithDup.every((r) => r.broken)) {
        setBatchNotice('没找到可识别的衣物，试试更清晰或取景更紧的图，或单件重拍')
      }
    } catch {
      const flat = collected.flat().filter((row): row is EditableGarmentRow => Boolean(row))
      setRows(flat)
      setPhase(flat.length > 0 ? 'review' : 'pick')
      setBatchNotice('批量处理未完成，请重试')
    }
  }

  function updateRow(id: string, field: 'name' | 'category' | 'color' | 'style' | 'season' | 'brand' | 'pattern', value: string) {
    setRows((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: value } : row)))
  }

  function removeRow(id: string) {
    setRows((prev) => prev.filter((row) => row.id !== id))
  }

  /** 逐行重新识别：失败行保留原图；可带用户纠偏指令（如“这是卫衣不是毛衣”）；成功后回填/裁剪 */
  async function retryRow(id: string, instruction?: string) {
    const row = rows.find((r) => r.id === id)
    if (!row?.file || retryingId) return
    setRetryingId(id)
    try {
      const retryFile =
        row.file instanceof File
          ? row.file
          : new File([row.file], 'retry.jpg', { type: row.file.type || 'image/jpeg' })
      const result = interpretVisionOutcome(await requestVisionRecognize(retryFile, instruction?.trim()))
      if (result.kind === 'error') {
        setRows((prev) =>
          prev.map((r) =>
            r.id === id
              ? { ...r, aiError: true, aiErrorReason: result.message ?? '识别失败，请重试' }
              : r,
          ),
        )
        return
      }
      const garments = result.items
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
                brand: first.brand ?? '',
                aiError: false,
                aiErrorReason: '',
              }
            : r,
        ),
      )
      if (result.multi) {
        setBatchNotice(result.multiMessage ?? '')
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
    if (saving || summary) return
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
          pattern: row.pattern,
          brand: row.brand ?? '',
          sizeLabel: '',
          sizeParsed: null,
          note: '',
          imageBlob: row.file as Blob,
          labelBlob: null,
          fit,
        })
        success += 1
        if (row.duplicate) dup += 1
      } catch (error) {
        fail += 1
        if (error instanceof Error && error.message === QUOTA_HINT) setBatchNotice(QUOTA_HINT)
      }
    }

    setSummary({ success, fail, dup })
    setSaving(false)
    // 只刷新父页 records；batch 表单保持打开，汇总照显。summary 已阻止二次保存。
    onSaved()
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
              onClick={onCancel}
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
