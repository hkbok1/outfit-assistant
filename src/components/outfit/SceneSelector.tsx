import { SCENES, type SceneKey } from '../../lib/recommend'

interface SceneSelectorProps {
  value: SceneKey | null
  onChange: (key: SceneKey | null) => void
}

/** 通勤 / 约会 / 面试 / 运动 四场景；纯本地规则，再次点已选场景取消回到默认 */
export default function SceneSelector({ value, onChange }: SceneSelectorProps) {
  return (
    <div className="flex gap-2 overflow-x-auto pb-1">
      {SCENES.map((scene) => {
        const active = value === scene.key
        return (
          <button
            key={scene.key}
            onClick={() => onChange(active ? null : scene.key)}
            className={
              active
                ? 'shrink-0 rounded-full bg-indigo-600 px-3.5 py-1.5 text-sm text-white hover:bg-indigo-500'
                : 'shrink-0 rounded-full border border-gray-200 bg-white px-3.5 py-1.5 text-sm text-gray-600 hover:border-indigo-200 hover:text-indigo-600'
            }
          >
            {scene.label}
          </button>
        )
      })}
    </div>
  )
}
