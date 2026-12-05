import type { StylistStatus } from '../../lib/stylist'

export type AiCallState = 'idle' | 'loading' | StylistStatus

/**
 * 失败 / 无 Key / 限次的可见化提示。
 * - no-key：琥珀色提示「未配置 AI Key」；
 * - limit：灰色提示次数用完；
 * - error：橙色错误条 + 可重试按钮；
 * 成功 / idle 不渲染。
 */
export function AiCallNotice({ state, onRetry }: { state: AiCallState; onRetry: () => void }) {
  if (state === 'no-key') {
    return (
      <p className="rounded-lg bg-amber-50 px-2.5 py-2 text-xs text-amber-700">
        未配置 AI Key，AI 点评暂不可用
      </p>
    )
  }
  if (state === 'limit') {
    return (
      <p className="rounded-lg bg-gray-50 px-2.5 py-2 text-xs text-gray-500">
        本次会话 AI 次数已用完，刷新页面后可继续
      </p>
    )
  }
  if (state === 'error') {
    return (
      <div className="space-y-1.5 rounded-lg bg-orange-50 px-2.5 py-2">
        <p className="text-xs text-orange-600">AI 调用失败，请检查网络后重试</p>
        <button
          type="button"
          onClick={onRetry}
          className="rounded-full border border-orange-200 px-2.5 py-1 text-xs text-orange-600 hover:bg-orange-100"
        >
          重试
        </button>
      </div>
    )
  }
  return null
}
