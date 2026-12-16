import { useEffect, useRef, useState } from 'react'
import { Check, ImagePlus, Loader2, X } from 'lucide-react'
import type { ClothCategory, Season } from '../../types/models'
import { saveClothes } from '../../lib/wardrobe-store'
import {
  decodeFailureMessage,
  decodeImageFile,
  hasVisionApiKey,
  imageQualityIssue,
  interpretVisionOutcome,
  requestVisionRecognize,
} from '../../lib/vision'
import {
  COLOR_OPTIONS,
  SEASON_OPTIONS,
  categoryLabel,
  colorDot,
  fallbackTitle,
  ruleRecognize,
} from '../../lib/tagging'

interface StarterKitWizardProps {
  onClose: () => void
  /** 三步走完（或中途关闭前点「先跳过」）后回调，上层刷新衣橱并按数量决定是否放「前后对比」 */
  onDone: () => void
}

interface KitStep {
  category: ClothCategory
  title: string
  hint: string
  placeholder: string
  defaultSeason: Season
}

const STEPS: KitStep[] = [
  { category: 'TOP', title: '最常穿的上装', hint: 'T 恤、衬衫、卫衣都行', placeholder: '比如：白色纯棉T恤', defaultSeason: 'ALL' },
  { category: 'BOTTOM', title: '最常穿的下装', hint: '长裤、牛仔裤、半身裙都行', placeholder: '比如：黑色直筒长裤', defaultSeason: 'ALL' },
  { category: 'SHOES', title: '最常穿的鞋', hint: '运动鞋、皮鞋、靴子都行', placeholder: '比如：白色板鞋', defaultSeason: 'ALL' },
]

interface Draft {
  file: File
  previewUrl: string
  name: string
  color: string
  season: Season
}

/**
 * 「拍 3 件，马上用你的衣服搭一套」冷启动向导：上装 → 下装 → 鞋，各自拍/选一张照片。
 * 识别走 AI（有 Key 时）或本地规则，用户可改名称/颜色/季节；存完第 3 件即回调 onDone。
 */
export default function StarterKitWizard({ onClose, onDone }: StarterKitWizardProps) {
  const [stepIndex, setStepIndex] = useState(0)
  const [savedTitles, setSavedTitles] = useState<string[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [qualityNote, setQualityNote] = useState<string | null>(null)
  const [recognizeNote, setRecognizeNote] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const step = STEPS[stepIndex]
  const doneCount = savedTitles.length

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])

  // 预览图换掉 / 清空 / 关闭时释放 object URL，避免连续选图占内存
  const previewUrl = draft?.previewUrl ?? null
  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  function resetTransient() {
    setError(null)
    setQualityNote(null)
    setRecognizeNote(null)
    setBusy(false)
    setSaving(false)
  }

  function clearDraft() {
    setDraft(null)
    if (fileRef.current) fileRef.current.value = ''
  }

  async function handleFile(file: File) {
    resetTransient()
    clearDraft()
    setBusy(true)
    const ok = await decodeImageFile(file)
    if (!ok) {
      setBusy(false)
      setError(decodeFailureMessage(file))
      return
    }
    setQualityNote(await imageQualityIssue(file))

    const rule = ruleRecognize(file)
    let name = fallbackTitle(rule.name)
    let color = rule.color
    let season: Season = rule.season === 'ALL' ? step.defaultSeason : rule.season

    if (hasVisionApiKey()) {
      try {
        const outcome = await requestVisionRecognize(file)
        const interp = interpretVisionOutcome(outcome)
        const first = interp.items[0]
        if (interp.kind === 'ok' && first && !interp.multi) {
          if (first.name && first.name.trim()) name = first.name.trim()
          if (COLOR_OPTIONS.some((o) => o.value === first.color)) color = first.color
          if (SEASON_OPTIONS.some((o) => o.value === first.season)) season = first.season
        } else if (interp.kind === 'error') {
          setRecognizeNote(`AI 没认出来（${interp.message ?? '网络异常'}），已按本地规则预填，可手动改`)
        } else if (interp.multi) {
          setRecognizeNote('照片里像是有多件衣物，已按单件预填，可手动改名称和颜色')
        }
      } catch {
        setRecognizeNote('AI 识别暂时不可用，已按本地规则预填，可手动改')
      }
    }

    setDraft({ file, previewUrl: URL.createObjectURL(file), name, color, season })
    setBusy(false)
  }

  async function handleSave() {
    if (!draft || saving || busy) return
    const name = draft.name.trim() || categoryLabel(step.category)
    setSaving(true)
    setError(null)
    try {
      await saveClothes({
        name,
        category: step.category,
        color: draft.color,
        style: 'OTHER',
        season: draft.season,
        pattern: 'SOLID',
        brand: '',
        occasion: 'general',
        homeWear: false,
        sizeLabel: '',
        sizeParsed: null,
        note: '',
        imageBlob: draft.file,
        labelBlob: null,
      })
    } catch (err) {
      setSaving(false)
      setError(err instanceof Error ? err.message : '保存失败，请重试')
      return
    }
    const nextTitles = [...savedTitles, name]
    setSavedTitles(nextTitles)
    clearDraft()
    resetTransient()
    if (stepIndex >= STEPS.length - 1) {
      onDone()
    } else {
      setStepIndex(stepIndex + 1)
    }
  }

  function skipStep() {
    clearDraft()
    resetTransient()
    if (stepIndex >= STEPS.length - 1) {
      onDone()
    } else {
      setStepIndex(stepIndex + 1)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-label="拍 3 件，马上用你的衣服搭一套"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose()
      }}
    >
      <div className="flex max-h-[92vh] w-full flex-col overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:max-w-md sm:rounded-2xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs text-violet-600">3 件开搭 · 第 {stepIndex + 1}/3 件</p>
            <h2 className="text-base font-semibold text-gray-800">{step.title}</h2>
            <p className="text-xs text-gray-500">{step.hint}。拍完马上用你的衣服重出一套。</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="关闭向导"
            className="rounded-full p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-1.5">
          {STEPS.map((s, i) => (
            <div
              key={s.category}
              className={`h-1.5 flex-1 rounded-full ${
                i < doneCount || (i === stepIndex && draft) ? 'bg-violet-500' : i === stepIndex ? 'bg-violet-200' : 'bg-gray-200'
              }`}
            />
          ))}
          {doneCount > 0 && (
            <span className="ml-1 inline-flex items-center gap-0.5 text-[11px] text-emerald-600">
              <Check size={12} /> 已存 {doneCount} 件
            </span>
          )}
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-600">
            {error}
          </p>
        )}

        {!draft && (
          <label
            className={`mt-4 flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed border-violet-200 bg-violet-50/40 px-3 py-6 text-center hover:border-violet-300 ${
              busy ? 'pointer-events-none opacity-70' : ''
            }`}
          >
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              aria-label={`上传${categoryLabel(step.category)}照片`}
              onChange={(e) => {
                const f = e.target.files?.[0]
                if (f) void handleFile(f)
              }}
            />
            {busy ? (
              <>
                <Loader2 size={22} className="animate-spin text-violet-500" />
                <span className="text-sm text-violet-600">正在识别这件衣服…</span>
              </>
            ) : (
              <>
                <ImagePlus size={22} className="text-violet-500" />
                <span className="text-sm text-violet-700">拍照 / 选一张{categoryLabel(step.category)}照片</span>
                <span className="text-[11px] text-gray-500">单件平铺或挂拍最准；照片只存在本机浏览器</span>
              </>
            )}
          </label>
        )}

        {draft && (
          <div className="mt-4 space-y-3">
            <div className="relative flex h-40 items-center justify-center overflow-hidden rounded-xl bg-gray-50">
              <img src={draft.previewUrl} alt="待保存衣物预览" className="max-h-full max-w-full object-contain" />
            </div>
            {qualityNote && <p className="text-[11px] text-amber-600">画质提示：{qualityNote}</p>}
            {recognizeNote && <p className="text-[11px] text-amber-600">{recognizeNote}</p>}

            <div>
              <label htmlFor="kit-name" className="text-xs text-gray-500">
                名称（可改）
              </label>
              <input
                id="kit-name"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                maxLength={24}
                placeholder={step.placeholder}
                className="mt-1 min-h-10 w-full rounded-lg border border-gray-200 px-3 text-sm text-gray-800 outline-none focus:border-violet-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="kit-color" className="text-xs text-gray-500">
                  主色
                </label>
                <div className="mt-1 flex items-center gap-1.5">
                  <span
                    className="h-4 w-4 shrink-0 rounded-full border border-gray-200"
                    style={{ background: colorDot(draft.color) }}
                  />
                  <select
                    id="kit-color"
                    value={draft.color}
                    onChange={(e) => setDraft({ ...draft, color: e.target.value })}
                    className="min-h-10 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800 outline-none focus:border-violet-400"
                  >
                    {COLOR_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="kit-season" className="text-xs text-gray-500">
                  适合季节
                </label>
                <select
                  id="kit-season"
                  value={draft.season}
                  onChange={(e) => setDraft({ ...draft, season: e.target.value as Season })}
                  className="mt-1 min-h-10 w-full rounded-lg border border-gray-200 bg-white px-2 text-sm text-gray-800 outline-none focus:border-violet-400"
                >
                  {SEASON_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  clearDraft()
                  resetTransient()
                }}
                disabled={saving}
                className="min-h-11 flex-1 rounded-xl border border-gray-200 text-sm text-gray-600 disabled:opacity-50"
              >
                重选照片
              </button>
              <button
                type="button"
                onClick={() => void handleSave()}
                disabled={saving || busy}
                className="inline-flex min-h-11 flex-[1.4] items-center justify-center gap-1.5 rounded-xl bg-violet-600 text-sm font-medium text-white hover:bg-violet-500 disabled:opacity-60"
              >
                {saving && <Loader2 size={15} className="animate-spin" />}
                {stepIndex >= STEPS.length - 1 ? '保存，看我的搭配' : `保存，下一件（${stepIndex + 2}/3）`}
              </button>
            </div>
          </div>
        )}

        {!busy && !saving && (
          <button
            type="button"
            onClick={skipStep}
            className="mt-3 self-center text-xs text-gray-400 underline-offset-2 hover:text-gray-600 hover:underline"
          >
            {stepIndex >= STEPS.length - 1 ? '先跳过这步，直接看搭配' : '这步先跳过'}
          </button>
        )}
      </div>
    </div>
  )
}