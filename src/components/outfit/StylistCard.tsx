import { useState } from 'react'
import { RefreshCw, Sparkles } from 'lucide-react'
import {
  hasStylistApiKey,
  remainingCalls,
  requestStylistAdvice,
  type StylistPlanPiece,
  type StylistStatus,
} from '../../lib/stylist'
import type { WeatherInfo } from '../../lib/weather'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import type { SceneKey } from '../../lib/recommend'
import type { BodyProfile } from '../../types/models'

interface StylistCardProps {
  weather: WeatherInfo
  clothes: WardrobeRecord[]
  profile: BodyProfile | null
  sceneKey?: SceneKey | null
  todayPlan?: StylistPlanPiece[]
}

export default function StylistCard({ weather, clothes, profile, sceneKey, todayPlan }: StylistCardProps) {
  const keyConfigured = hasStylistApiKey()
  const [status, setStatus] = useState<StylistStatus | 'idle' | 'loading'>(keyConfigured ? 'idle' : 'no-key')
  const [text, setText] = useState('')

  const run = async () => {
    setStatus('loading')
    const result = await requestStylistAdvice({ weather, clothes, profile, sceneKey, todayPlan })
    if (result.status === 'ok' && result.text) {
      setText(result.text)
      setStatus('ok')
    } else {
      setStatus(result.status)
    }
  }

  const loading = status === 'loading'

  return (
    <section className="space-y-3 rounded-2xl border border-violet-100 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles size={16} className="text-violet-500" />
          <h2 className="text-sm font-semibold text-gray-800">AI 造型师点评</h2>
        </div>
        {status === 'ok' && (
          <span className="text-xs text-gray-400">剩余 {remainingCalls()} 次</span>
        )}
        {status === 'ok' && (
          <button
            onClick={() => void run()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-500 hover:text-violet-600 disabled:opacity-50"
          >
            <RefreshCw size={14} /> 换一个建议
          </button>
        )}
      </div>

      {status === 'idle' && keyConfigured && (
        <button
          onClick={() => void run()}
          disabled={loading}
          className="w-full rounded-xl bg-violet-50 px-3 py-2.5 text-sm text-violet-600 hover:bg-violet-100 disabled:opacity-50"
        >
          获取今日穿搭点评
        </button>
      )}

      {status === 'loading' && (
        <p className="text-sm text-gray-400">造型师正在搭配…</p>
      )}

      {status === 'ok' && <p className="text-sm leading-relaxed text-gray-700">{text}</p>}

      {status === 'error' && (
        <div className="space-y-2">
          <p className="text-sm text-gray-400">AI 点评暂不可用，先看上方规则搭配。</p>
          <button
            onClick={() => void run()}
            disabled={loading}
            className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-3 py-1.5 text-xs text-gray-500 hover:text-violet-600 disabled:opacity-50"
          >
            重试
          </button>
        </div>
      )}

      {status === 'no-key' && (
        <p className="text-sm text-gray-400">AI 造型师点评服务暂未配置，先看上方规则搭配。</p>
      )}

      {status === 'limit' && (
        <p className="text-sm text-gray-400">本次会话点评次数已用完，刷新页面后可继续。</p>
      )}
    </section>
  )
}
