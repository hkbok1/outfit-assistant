import { useEffect, useRef, useState } from 'react'
import PhotoGuide from './PhotoGuide'
import type { ChangeEvent, FormEvent } from 'react'
import { ScanLine, Sparkles, Upload, X } from 'lucide-react'
import {
  CATEGORY_OPTIONS,
  SEASON_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  PATTERN_OPTIONS,
  ruleRecognize,
  fallbackTitle,
} from '../../lib/tagging'
import {
  getVisionAdapter,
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
import { parseSizeLabel } from '../../lib/size'
import { judgeFit } from '../../lib/fit'
import { getProfile } from '../../lib/profile-store'
import type { ClothCategory, Pattern, Season } from '../../types/models'
import { saveClothes, listClothes, findExistingSame } from '../../lib/wardrobe-store'

interface ClothFormProps {
  onSaved: () => void
  onCancel: () => void
}

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

export default function ClothForm({ onSaved, onCancel }: ClothFormProps) {
  const [file, setFile] = useState<File | null>(null)
  const [preview, setPreview] = useState<string>()
  const [labelFile, setLabelFile] = useState<File | null>(null)
  const [labelPreview, setLabelPreview] = useState<string>()
  const [name, setName] = useState('')
  const [brand, setBrand] = useState('')
  const [occasion, setOccasion] = useState<'home' | 'commute' | 'sport' | 'formal' | 'general'>('general')
  const [category, setCategory] = useState<ClothCategory>('OTHER')
  const [color, setColor] = useState('OTHER')
  const [style, setStyle] = useState('OTHER')
  const [season, setSeason] = useState<Season>('ALL')
  const [pattern, setPattern] = useState<Pattern>('SOLID')
  const [sizeLabel, setSizeLabel] = useState('')
  const [note, setNote] = useState('')
  const [aiRecognizing, setAiRecognizing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [ruleHint, setRuleHint] = useState('')
  /** AI 识别失败 / 超时的橙色提示；成功回填后清除 */
  const [aiError, setAiError] = useState('')
  const [multiHint, setMultiHint] = useState('')
  /** 选图时规则预填的名称；用户未改过则允许 AI 名称覆盖 */
  const [prefilledName, setPrefilledName] = useState('')
  /** 检测到多件时的横幅数据；点拆分进入确认视图，点 × 取第一件回填表单 */
  const [banner, setBanner] = useState<VisionTagResult[] | null>(null)
  /** 拆分确认列表；非空时切换到拆分视图 */
  const [splitRows, setSplitRows] = useState<EditableGarmentRow[] | null>(null)
  const [splitSaving, setSplitSaving] = useState(false)
  const [splitSuccess, setSplitSuccess] = useState<{ success: number; fail: number; dup: number } | null>(null)
  const [splitPreparing, setSplitPreparing] = useState(false)
  const [guideOpen, setGuideOpen] = useState(() => {
    try {
      return localStorage.getItem('outfit-photo-guide-v1') !== '1'
    } catch {
      return true
    }
  })

  const mainFileRef = useRef<HTMLInputElement>(null)

  function startPhotoFromGuide() {
    closeGuide()
    mainFileRef.current?.click()
  }

  function closeGuide() {
    setGuideOpen(false)
    try {
      localStorage.setItem('outfit-photo-guide-v1', '1')
    } catch {
      // 存储不可用时本次关闭即可
    }
  }
  /** 拆分行裁剪预览 URL，卸载时统一释放 */
  const splitPreviewUrls = useRef<string[]>([])

  useEffect(() => {
    const urls = splitPreviewUrls.current
    return () => {
      if (preview) URL.revokeObjectURL(preview)
      if (labelPreview) URL.revokeObjectURL(labelPreview)
      urls.forEach((u) => URL.revokeObjectURL(u))
    }
  }, [preview, labelPreview])

  /** 单件回填：四标签 + 名称（未被用户改过才覆盖） */
  function applySingle(result: VisionTagResult, ruleName: string) {
    setCategory(result.category)
    setColor(result.color)
    setStyle(result.style)
    setSeason(result.season)
    if (result.brand) setBrand(result.brand)
    if (result.occasion) setOccasion(result.occasion)
    if (result.name && name === ruleName) setName(result.name)
    if (result.category !== 'OTHER') setRuleHint('')
  }

  /** 调 AI 识别并按结果分支：单件回填 / 多件出横幅 / 失败可见提示 */
  async function runVision(target: File, ruleName: string) {
    if (!hasVisionApiKey()) return // 代理未配置：维持静默
    setAiRecognizing(true)
    try {
      const outcome = await requestVisionRecognize(target)
      const result = interpretVisionOutcome(outcome)
      if (result.kind === 'error') {
        setAiError(result.message ?? 'AI 识别失败，可重试或手动选择')
        return
      }
      setAiError(result.lowConfidence ? '部分单品置信度较低，请核对或手动选择' : '')
      if (result.multi) {
        setMultiHint(result.multiMessage ?? '')
        setBanner(result.items)
      } else {
        setMultiHint('')
        applySingle(result.items[0], ruleName)
      }
    } finally {
      setAiRecognizing(false)
    }
  }

  async function handleMainFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    if (!picked) return
    setError('')
    setRuleHint('')
    setAiError('')
    setMultiHint('')
    setBanner(null)
    setSplitRows(null)
    setSplitSuccess(null)

    // 仅当图片确实无法解码时才拦截；可解码的图片一律接受
    const readable = await decodeImageFile(picked)
    if (!readable) {
      setError(decodeFailureMessage(picked))
      return
    }
    const quality = await imageQualityIssue(picked)
    if (quality) {
      setError(quality)
      return
    }

    setFile(picked)
    if (preview) URL.revokeObjectURL(preview)
    setPreview(URL.createObjectURL(picked))

    // 文件名规则仅用于预填标签；匹配不到保持默认（OTHER / ALL），不报错、不清空图片
    const rule = ruleRecognize(picked)
    const fallbackName = fallbackTitle(rule.name)
    setName(fallbackName)
    setPrefilledName(fallbackName)
    setCategory(rule.category)
    setColor(rule.color)
    setStyle(rule.style)
    setSeason(rule.season)
    if (rule.category === 'OTHER') {
      setRuleHint('未识别到品类，可点「AI 自动识别」或手动选择')
    }

    await runVision(picked, fallbackName)
  }

  async function handleLabelFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    if (!picked) return
    setLabelFile(picked)
    if (labelPreview) URL.revokeObjectURL(labelPreview)
    setLabelPreview(URL.createObjectURL(picked))
    const ocr = await getVisionAdapter().readSizeLabel(picked)
    if (ocr.sizeLabel) setSizeLabel(ocr.sizeLabel)
  }

  async function handleAiRecognize() {
    if (!file || aiRecognizing) return
    await runVision(file, prefilledName)
  }

  /** 横幅点拆分：按 bbox 为每件裁出专属图与预览，带入确认列表；裁剪失败回退原图 */
  async function openSplit() {
    if (!banner || !file || !preview || splitPreparing) return
    setSplitPreparing(true)
    try {
      const rows: EditableGarmentRow[] = []
      for (const g of banner) {
        const cropped = await cropBlob(file, g.bbox)
        const croppedUrl = URL.createObjectURL(cropped)
        splitPreviewUrls.current.push(croppedUrl)
        rows.push({
          id: crypto.randomUUID(),
          file: cropped,
          preview: croppedUrl,
          name: g.name || prefilledName,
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
      const existing = await listClothes()
      const rowsWithDup = rows.map((row) => ({
        ...row,
        duplicate: findExistingSame(row, existing) !== null,
      }))
      setSplitRows(rowsWithDup)
      setBanner(null)
    } finally {
      setSplitPreparing(false)
    }
  }

  /** 横幅关闭：取第一件回填表单；其余会被丢弃，需二次确认 */
  function dismissBanner() {
    if (banner && banner.length > 1) {
      const ok = window.confirm(`还有 ${banner.length - 1} 件未拆分，关闭后只保留第一件。确定吗？`)
      if (!ok) return
    }
    if (banner?.length) applySingle(banner[0], prefilledName)
    setBanner(null)
  }

  function updateSplitRow(id: string, field: 'name' | 'category' | 'color' | 'style' | 'season' | 'brand' | 'pattern', value: string) {
    setSplitRows((prev) =>
      prev?.map((row) => (row.id === id ? { ...row, [field]: value } : row)) ?? prev,
    )
  }

  function removeSplitRow(id: string) {
    setSplitRows((prev) => prev?.filter((row) => row.id !== id) ?? prev)
  }

  async function handleSplitSave() {
    if (!splitRows) return
    setSplitSaving(true)
    setError('')
    let success = 0
    let fail = 0
    let dup = 0
    try {
      const profile = await getProfile()
      for (const row of splitRows) {
        if (row.broken || !row.file) continue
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
            note: note.trim(),
            imageBlob: row.file,
            labelBlob: labelFile,
            fit,
          })
          success += 1
          if (row.duplicate) dup += 1
        } catch {
          fail += 1
        }
      }
      setSplitSuccess({ success, fail, dup })
    } catch {
      setError('读取身体档案失败，拆分未保存')
    } finally {
      setSplitSaving(false)
    }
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
    if (category === 'OTHER') {
      setError('请先选一个具体品类：品类为「其他」的衣服不会进入每日搭配')
      return
    }
    let existing
    try {
      existing = await listClothes()
    } catch {
      setError('衣橱读取失败，请重试')
      return
    }
    const matched = findExistingSame({ category, color, style, name }, existing)
    if (matched) {
      const ok = window.confirm(`衣橱已有同款「${matched.name}」，确定仍要保存这件吗？`)
      if (!ok) return
    }
    setSaving(true)
    setError('')
    try {
      const sizeParsed = parseSizeLabel(sizeLabel)
      const profile = await getProfile()
      const fit = judgeFit({
        category,
        sizeParsed,
        sizeLabel: sizeLabel.trim(),
        profile,
      })
      await saveClothes({
        name: name.trim(),
        category,
        color,
        style,
        season,
        pattern,
        brand: brand.trim(),
        occasion,
        homeWear: occasion === 'home' || /睡衣|家居|睡裤|居家|loungewear/i.test(name),
        sizeLabel: sizeLabel.trim(),
        sizeParsed,
        note: note.trim(),
        imageBlob: file,
        labelBlob: labelFile,
        fit,
      })
      onSaved()
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败')
      setSaving(false)
    }
  }

  const splitValidCount = splitRows?.filter((row) => !row.broken && row.file).length ?? 0

  return (
    <form onSubmit={handleSubmit} className="mx-4 space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <PhotoGuide open={guideOpen} onClose={closeGuide} onStart={startPhotoFromGuide} />
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800">
          {splitRows ? `拆分确认（${splitRows.length} 件）` : '上传衣物'}
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setGuideOpen(true)}
            aria-label="拍照小提示"
            className="flex h-6 w-6 items-center justify-center rounded-full border border-gray-200 text-xs text-gray-500"
          >
            ?
          </button>
          <button type="button" onClick={onCancel} aria-label="关闭表单" className="text-gray-400 hover:text-gray-600">
            <X size={18} />
          </button>
        </div>
      </div>

      {splitRows ? (
        <>
          <GarmentConfirmList rows={splitRows} onUpdate={updateSplitRow} onRemove={removeSplitRow} />
          {splitSuccess !== null && (
            <p className="text-sm text-gray-700">
              保存完成：成功 {splitSuccess.success} 件
              {splitSuccess.fail > 0 && `，失败 ${splitSuccess.fail} 件`}
              {splitSuccess.dup > 0 && `，其中 ${splitSuccess.dup} 件与衣橱已有同款`}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onSaved}
              className="rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50"
            >
              完成
            </button>
            {splitSuccess === null && (
              <button
                type="button"
                onClick={handleSplitSave}
                disabled={splitSaving || splitValidCount === 0}
                className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {splitSaving ? '保存中…' : `全部保存（${splitValidCount}）`}
              </button>
            )}
          </div>
        </>
      ) : (
        <>
          <div className="flex items-center gap-3">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-50">
              {preview ? (
                <img src={preview} alt="衣物预览" className="h-full w-full object-cover" />
              ) : (
                <Upload size={22} className="text-gray-300" />
              )}
            </div>
            <div className="space-y-1">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-500">
                选择衣物照片
                <input ref={mainFileRef} type="file" accept="image/*" className="hidden" onChange={handleMainFileChange} />
              </label>
              <button
                type="button"
                onClick={handleAiRecognize}
                disabled={!file || aiRecognizing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm text-indigo-600 hover:bg-indigo-100 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Sparkles size={15} />
                {aiRecognizing ? 'AI 识别中…' : 'AI 自动识别'}
              </button>
              {ruleHint && <p className="text-xs text-gray-400">{ruleHint}</p>}
              {aiError && <p className="text-xs text-orange-500">{aiError}</p>}
              <p className="text-xs text-gray-400">照片将用于判断品类 / 颜色 / 风格</p>
              <p className="text-xs text-gray-300">一次拍一件，识别更准</p>
            </div>
          </div>

          {banner && (
            <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-700">
              <span>
                检测到 {banner.length} 件：{banner.map((g) => g.name || '未命名衣物').join('、')}
              </span>
              {multiHint && <span className="w-full text-amber-600">{multiHint}</span>}
              <button
                type="button"
                onClick={openSplit}
                disabled={splitPreparing}
                className="rounded-md bg-amber-600 px-2 py-0.5 text-white hover:bg-amber-500 disabled:opacity-50"
              >
                {splitPreparing ? '拆分中…' : `拆分为 ${banner.length} 条保存`}
              </button>
              <button type="button" onClick={dismissBanner} aria-label="关闭多件提示" className="text-amber-500 hover:text-amber-700">
                <X size={14} />
              </button>
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-xs text-gray-400">名称</span>
            <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：白色短袖 T 恤" />
          </label>

          <label className="block space-y-1">
            <span className="text-xs text-gray-400">品牌参考（可选，未经核验）</span>
            <input className={inputClass} value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="仅 logo 清晰时填写，可留空" />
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
              <span className="text-xs text-gray-400">风格</span>
              <select className={inputClass} value={style} onChange={(e) => setStyle(e.target.value)}>
                {STYLE_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs text-gray-400">花纹</span>
              <select className={inputClass} value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
                {PATTERN_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          {category === 'OTHER' && (
            <p className="text-xs text-amber-600">品类还是「其他」：其他类的衣服不会进每日搭配，上面选一个具体品类。</p>
          )}

          <div className="grid grid-cols-2 gap-2">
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
            <label className="block space-y-1">
              <span className="text-xs text-gray-400">尺码（如 175/92A、L）</span>
              <input className={inputClass} value={sizeLabel} onChange={(e) => setSizeLabel(e.target.value)} placeholder="可由吊牌识别回填" />
            </label>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-gray-50">
              {labelPreview ? (
                <img src={labelPreview} alt="吊牌预览" className="h-full w-full object-cover" />
              ) : (
                <ScanLine size={20} className="text-gray-300" />
              )}
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-500 hover:border-indigo-400 hover:text-indigo-500">
              拍水洗标 / 吊牌（可选）
              <input type="file" accept="image/*" className="hidden" onChange={handleLabelFileChange} />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="text-xs text-gray-400">备注（可选）</span>
            <textarea className={inputClass} rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="品牌、材质等" />
          </label>

          {error && <p className="text-xs text-red-500">{error}</p>}

          <div className="flex justify-end gap-2">
            <button type="button" onClick={onCancel} className="rounded-lg px-3 py-1.5 text-sm text-gray-500 hover:bg-gray-50">
              取消
            </button>
            <button
              type="submit"
              disabled={saving || aiRecognizing}
              className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              {saving ? '保存中…' : '保存'}
            </button>
          </div>
        </>
      )}
    </form>
  )
}
