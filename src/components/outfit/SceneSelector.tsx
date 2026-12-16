import { useState } from 'react'
import type { FormEvent } from 'react'
import { X } from 'lucide-react'
import { SCENES, type SceneKey } from '../../lib/recommend'
import {
  listCustomScenes,
  parseSceneText,
  removeCustomScene,
  saveCustomScene,
  type CustomScene,
} from '../../lib/custom-scenes'

interface SceneSelectorProps {
  value: SceneKey | null
  onChange: (key: SceneKey | null) => void
  /** 完整衣橱的平铺卡不使用 scene：置灰 + 提示，禁止可点无效 */
  disabled?: boolean
  /** 当前生效的自定义场景 */
  custom: CustomScene | null
  onPickCustom: (scene: CustomScene) => void
  onClearCustom: () => void
}

/** 通勤 / 约会 / 面试 / 运动 四场景 + 自由输入「今天要去干嘛」；纯本地规则，再次点已选场景取消 */
export default function SceneSelector({
  value,
  onChange,
  disabled = false,
  custom,
  onPickCustom,
  onClearCustom,
}: SceneSelectorProps) {
  const [saved, setSaved] = useState<CustomScene[]>(() => listCustomScenes())
  const [text, setText] = useState('')

  function submitCustom(event: FormEvent) {
    event.preventDefault()
    const parsed = parseSceneText(text)
    if (!parsed || disabled) return
    setSaved(saveCustomScene(parsed))
    setText('')
    onPickCustom(parsed)
  }

  function dropCustom(id: string) {
    setSaved(removeCustomScene(id))
    if (custom?.id === id) onClearCustom()
  }

  return (
    <div className="space-y-1.5">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SCENES.map((scene) => {
          const active = !custom && value === scene.key
          return (
            <button
              key={scene.key}
              onClick={() => onChange(active ? null : scene.key)}
              disabled={disabled}
              title={disabled ? '衣橱完整时按实际搭配' : undefined}
              className={
                active
                  ? 'shrink-0 rounded-full bg-indigo-600 px-3.5 py-1.5 text-sm text-white transition-colors duration-150 hover:bg-indigo-500 disabled:opacity-50'
                  : 'shrink-0 rounded-full border border-gray-200 bg-white px-3.5 py-1.5 text-sm text-gray-600 transition-colors duration-150 hover:border-indigo-200 hover:text-indigo-600 disabled:cursor-not-allowed disabled:opacity-50'
              }
            >
              {scene.label}
            </button>
          )
        })}
      </div>

      {saved.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {saved.map((scene) => {
            const active = custom?.id === scene.id
            return (
              <span
                key={scene.id}
                className={`inline-flex items-center rounded-full border text-xs ${
                  active
                    ? 'border-violet-500 bg-violet-50 text-violet-700'
                    : 'border-violet-100 bg-white text-violet-600'
                }`}
              >
                <button
                  type="button"
                  onClick={() => (active ? onClearCustom() : onPickCustom(scene))}
                  disabled={disabled}
                  className="py-1 pl-2.5 pr-1 disabled:opacity-50"
                >
                  {scene.label}
                </button>
                <button
                  type="button"
                  onClick={() => dropCustom(scene.id)}
                  aria-label={`删除自定义场景 ${scene.label}`}
                  className="py-1 pl-0.5 pr-2 text-violet-300 hover:text-violet-600"
                >
                  <X size={11} />
                </button>
              </span>
            )
          })}
        </div>
      )}

      {!disabled && (
        <form onSubmit={submitCustom} className="flex items-center gap-1.5">
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={16}
            aria-label="输入自定义场景"
            placeholder="或说一句：见家长 / 周五撸串 / 下雨天"
            className="min-h-9 min-w-0 flex-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs text-gray-700 outline-none focus:border-indigo-400"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            className="min-h-9 shrink-0 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 text-xs text-indigo-600 disabled:opacity-40"
          >
            生成
          </button>
        </form>
      )}

      {custom && (
        <p className="text-xs text-violet-600">
          「{custom.label}」：{custom.tagline}
          {custom.rainHint && custom.base ? '；下雨记得带伞、选防水外套' : ''}
        </p>
      )}

      {disabled && <p className="text-xs text-gray-400">衣橱完整时按实际搭配</p>}
    </div>
  )
}