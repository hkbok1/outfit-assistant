import { SCENES, type SceneKey } from '../../lib/recommend'

interface SceneSelectorProps {
  value: SceneKey | null
  onChange: (key: SceneKey | null) => void
  /** 完整衣橱的平铺卡不使用 scene：置灰 + 提示，禁止可点无效 */
  disabled?: boolean
}

/** 通勤 / 约会 / 面试 / 运动 四场景；纯本地规则，再次点已选场景取消回到默认 */
export default function SceneSelector({ value, onChange, disabled = false }: SceneSelectorProps) {
  return (
    <div className="space-y-1">
      <div className="flex gap-2 overflow-x-auto pb-1">
        {SCENES.map((scene) => {
          const active = value === scene.key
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
      {disabled && <p className="text-xs text-gray-400">衣橱完整时按实际搭配</p>}
    </div>
  )
}
