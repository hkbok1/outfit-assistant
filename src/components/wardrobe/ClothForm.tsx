import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { ScanLine, Sparkles, Upload, X } from 'lucide-react'
import {
  CATEGORY_OPTIONS,
  SEASON_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  ruleRecognize,
} from '../../lib/tagging'
import {
  getVisionAdapter,
  requestVisionRecognize,
  hasVisionApiKey,
  decodeImageFile,
} from '../../lib/vision'
import type { VisionTagResult } from '../../lib/vision'
import { parseSizeLabel } from '../../lib/size'
import { judgeFit } from '../../lib/fit'
import { getProfile } from '../../lib/profile-store'
import type { ClothCategory, Season } from '../../types/models'
import { saveClothes } from '../../lib/wardrobe-store'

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
  const [category, setCategory] = useState<ClothCategory>('OTHER')
  const [color, setColor] = useState('OTHER')
  const [style, setStyle] = useState('OTHER')
  const [season, setSeason] = useState<Season>('ALL')
  const [sizeLabel, setSizeLabel] = useState('')
  const [note, setNote] = useState('')
  const [aiRecognizing, setAiRecognizing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [ruleHint, setRuleHint] = useState('')
  /** 选图时规则预填的名称；用户未改过则允许 AI 名称覆盖 */
  const [prefilledName, setPrefilledName] = useState('')
  /** 画面含多件衣物时的提示 */
  const [multiHint, setMultiHint] = useState('')

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview)
      if (labelPreview) URL.revokeObjectURL(labelPreview)
    }
  }, [preview, labelPreview])

  /** AI 识别成功后回填：四标签 + 名称（未被用户改过才覆盖）+ 多件提示 */
  function applyVisionResult(result: VisionTagResult) {
    setCategory(result.category)
    setColor(result.color)
    setStyle(result.style)
    setSeason(result.season)
    if (result.name && name === prefilledName) setName(result.name)
    setMultiHint(result.multi_item ? '照片含多件衣物，已识别最显眼一件；其余请单独拍摄或用「批量上传」' : '')
    if (result.category !== 'OTHER') setRuleHint('')
  }

  async function handleMainFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0]
    if (!picked) return
    setError('')
    setRuleHint('')
    setMultiHint('')

    // 仅当图片确实无法解码时才拦截；可解码的图片一律接受，不再按文件名规则清空
    const readable = await decodeImageFile(picked)
    if (!readable) {
      setError('图片无法读取，请换一张')
      return
    }

    setFile(picked)
    if (preview) URL.revokeObjectURL(preview)
    setPreview(URL.createObjectURL(picked))

    // 文件名规则仅用于预填标签；匹配不到保持默认（OTHER / ALL），不报错、不清空图片
    const rule = ruleRecognize(picked)
    setName(rule.name)
    setPrefilledName(rule.name)
    setCategory(rule.category)
    setColor(rule.color)
    setStyle(rule.style)
    setSeason(rule.season)
    if (rule.category === 'OTHER') {
      setRuleHint('未识别到品类，可点「AI 自动识别」或手动选择')
    }

    // 已配置 Key：静默自动调一次 AI 回填标签；与手动按钮同一路径、共用缓存，失败保持静默
    if (hasVisionApiKey()) {
      setAiRecognizing(true)
      try {
        const outcome = await requestVisionRecognize(picked)
        if (outcome.status === 'ok' && outcome.result) applyVisionResult(outcome.result)
      } finally {
        setAiRecognizing(false)
      }
    }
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
    setAiRecognizing(true)
    try {
      const outcome = await requestVisionRecognize(file)
      if (outcome.status === 'ok' && outcome.result) applyVisionResult(outcome.result)
      // error / no-key：静默回退手动填表，不报错、不阻塞保存流程
    } finally {
      setAiRecognizing(false)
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

  return (
    <form onSubmit={handleSubmit} className="mx-4 space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-gray-800">上传衣物</h2>
        <button type="button" onClick={onCancel} aria-label="关闭表单" className="text-gray-400 hover:text-gray-600">
          <X size={18} />
        </button>
      </div>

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
            <input type="file" accept="image/*" className="hidden" onChange={handleMainFileChange} />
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
          {multiHint && <p className="text-xs text-gray-400">{multiHint}</p>}
          <p className="text-xs text-gray-400">照片将用于判断品类 / 颜色 / 风格</p>
          <p className="text-xs text-gray-300">一次拍一件，识别更准</p>
        </div>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-gray-400">名称</span>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} placeholder="例如：白色短袖 T 恤" />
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
      </div>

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
    </form>
  )
}
