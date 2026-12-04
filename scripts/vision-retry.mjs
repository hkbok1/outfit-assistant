/**
 * 429 退避策略（纯函数，app 与 CI 共用）：
 * - 最多 3 次尝试；
 * - 优先 Retry-After，缺失时 20s/40s 退避；
 * - 第 3 次仍 429 返回 rateLimited，由调用方显示“限流排队中（可重试）”。
 */
export const VISION_MAX_ATTEMPTS = 3

export function retryDelayMs(attempt, retryAfter) {
  const seconds = Number(retryAfter)
  if (Number.isFinite(seconds) && seconds > 0) return seconds * 1000
  return 20_000 * (attempt + 1)
}

export async function fetchVisionWith429Retry(fetchImpl, url, init, options = {}) {
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  const onBackoff = options.onBackoff ?? (() => {})
  let calls = 0
  for (let attempt = 0; attempt < VISION_MAX_ATTEMPTS; attempt += 1) {
    const response = await fetchImpl(url, init)
    calls += 1
    if (response.status !== 429) return { response, calls }
    if (attempt === VISION_MAX_ATTEMPTS - 1) {
      return { response, calls, rateLimited: true }
    }
    const waitMs = retryDelayMs(attempt, response.headers?.get?.('retry-after'))
    onBackoff(attempt, waitMs)
    await sleep(waitMs)
  }
  throw new Error('unreachable retry state')
}
