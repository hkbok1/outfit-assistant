import { useState } from 'react'
import { Trash2, Upload } from 'lucide-react'
import {
  CATEGORY_OPTIONS,
  SEASON_OPTIONS,
  COLOR_OPTIONS,
  STYLE_OPTIONS,
  PATTERN_OPTIONS,
} from '../../lib/tagging'
import type { ClothCategory, Pattern, Season } from '../../types/models'

/** 确认列表中可编辑的一行衣物；拆分/批量复用同一结构 */
export interface EditableGarmentRow {
  id: string
  /** 该行保存用图片（裁剪后的专属 Blob，或原图回退） */
  file: Blob | null
  preview: string | null
  name: string
  category: ClothCategory
  color: string
  style: string
  season: Season
  /** 花纹五档；缺值按 SOLID 兜底 */
  pattern?: Pattern
  /** 品牌参考：可空；UI 标注未经核验 */
  brand?: string
  occasion?: 'home' | 'commute' | 'sport' | 'formal' | 'general'
  homeWear?: boolean
  /** 解码失败：标红，可移除，不参与保存 */
  broken: boolean
  /** AI 识别失败标记（不阻断，标签保持规则预填 / 默认） */
  aiError?: boolean
  /** 分级失败原因文案（超时/多件/未识别等），优先于通用提示 */
  aiErrorReason?: string
  /** 与衣橱已有记录为同款（保存前提醒，不阻断保存） */
  duplicate?: boolean
}

type EditableField = 'name' | 'category' | 'color' | 'style' | 'season' | 'brand' | 'pattern'

interface GarmentConfirmListProps {
  rows: EditableGarmentRow[]
  onUpdate: (id: string, field: EditableField, value: string) => void
  onRemove: (id: string) => void
  onRetry?: (id: string, instruction?: string) => void
  retryingId?: string | null
}

const inputClass =
  'w-full rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-sm text-gray-700 outline-none focus:border-indigo-400'

/** 拆分 / 批量共用的确认列表：缩略图 + 名称 + 四标签下拉 + 移除 */
export default function GarmentConfirmList({
  rows,
  onUpdate,
  onRemove,
  onRetry,
  retryingId,
}: GarmentConfirmListProps) {
  /** 每行的重识别修改指令：如“这是卫衣不是毛衣” */
  const [instructions, setInstructions] = useState<Record<string, string>>({})

  function setInstruction(id: string, value: string) {
    setInstructions((prev) => ({ ...prev, [id]: value }))
  }

  return (
    <div className="space-y-3">
      {rows.map((row) => (
        <div
          key={row.id}
          className={`space-y-2 rounded-xl border p-2.5 ${row.broken ? 'border-red-200 bg-red-50' : row.duplicate ? 'border-amber-200 bg-amber-50' : 'border-gray-100'}`}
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
                <p className="text-xs text-red-500">
                  {row.aiErrorReason ?? '图片无法读取，请移除后重新上传'}
                </p>
              ) : (
                <input
                  className={inputClass}
                  value={row.name}
                  placeholder="未命名衣物"
                  onChange={(e) => onUpdate(row.id, 'name', e.target.value)}
                />
              )}
              {!row.broken && row.aiError && (
                <div className="flex flex-wrap items-center gap-2">
                  <p className="text-xs text-orange-500">
                    {row.aiErrorReason ?? 'AI 识别失败，标签为默认值，可手动选择'}
                  </p>
                  {onRetry && (
                    <button
                      type="button"
                      onClick={() => onRetry(row.id, instructions[row.id])}
                      disabled={retryingId === row.id}
                      className="rounded-full border border-orange-200 px-2 py-0.5 text-[11px] text-orange-600 hover:bg-orange-50 disabled:opacity-50"
                    >
                      {retryingId === row.id ? '重试中…' : '重新识别'}
                    </button>
                  )}
                </div>
              )}
              {!row.broken && onRetry && (
                <input
                  className={inputClass}
                  value={instructions[row.id] ?? ''}
                  placeholder="识别不对？写一句纠偏，如：这是卫衣不是毛衣"
                  onChange={(e) => setInstruction(row.id, e.target.value)}
                />
              )}
              {!row.broken && row.duplicate && (
                <p className="text-xs text-amber-600">衣橱已有同款，仍可保存</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onRemove(row.id)}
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
                  onChange={(e) => onUpdate(row.id, 'category', e.target.value)}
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
                  onChange={(e) => onUpdate(row.id, 'color', e.target.value)}
                >
                  {COLOR_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="col-span-3 block space-y-1">
                <span className="text-xs text-gray-400">品牌参考（可选，未经核验）</span>
                <input
                  className={inputClass}
                  value={row.brand ?? ''}
                  placeholder="仅 logo 清晰时填写，可留空"
                  onChange={(e) => onUpdate(row.id, 'brand', e.target.value)}
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-gray-400">风格</span>
                <select
                  className={inputClass}
                  value={row.style}
                  onChange={(e) => onUpdate(row.id, 'style', e.target.value)}
                >
                  {STYLE_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs text-gray-400">花纹</span>
                <select
                  className={inputClass}
                  value={row.pattern ?? 'SOLID'}
                  onChange={(e) => onUpdate(row.id, 'pattern', e.target.value)}
                >
                  {PATTERN_OPTIONS.map((o) => (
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
                onChange={(e) => onUpdate(row.id, 'season', e.target.value)}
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
  )
}
