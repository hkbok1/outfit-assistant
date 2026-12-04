#!/usr/bin/env node
/** 429 退避真实模拟：用同一 fetchVisionWith429Retry（app 实际使用）驱动 mock fetch */
import {
  VISION_MAX_ATTEMPTS,
  fetchVisionWith429Retry,
  retryDelayMs,
} from './vision-retry.mjs'

const failures = []
const check = (ok, msg) => {
  if (!ok) failures.push(msg)
}

const response = (status, retryAfter) => ({
  status,
  ok: status >= 200 && status < 300,
  headers: { get: (name) => (name.toLowerCase() === 'retry-after' ? retryAfter ?? null : null) },
})

if (VISION_MAX_ATTEMPTS !== 3) failures.push('最大尝试次数应为 3')
if (retryDelayMs(0, '60') !== 60000) failures.push('Retry-After 未转成 60000ms')
if (retryDelayMs(1, null) !== 40000) failures.push('缺失 Retry-After 时应 40s 退避')

let calls = 0
const sleeps = []
const result = await fetchVisionWith429Retry(
  async () => {
    calls += 1
    return calls < 3 ? response(429, calls === 1 ? '60' : null) : response(200)
  },
  'https://example.test/vision',
  {},
  { sleep: async (ms) => { sleeps.push(ms) } },
)
check(calls === 3, `429,429,200 应调用 3 次，实际 ${calls}`)
check(sleeps.length === 2 && sleeps[0] === 60000 && sleeps[1] === 40000, `退避应 [60000,40000]，实际 ${sleeps}`)
check(result.response.status === 200 && !result.rateLimited, '第三次 200 应成功')

let limitedCalls = 0
const limited = await fetchVisionWith429Retry(
  async () => { limitedCalls += 1; return response(429) },
  'https://example.test/vision',
  {},
  { sleep: async () => {} },
)
check(limitedCalls === 3 && limited.rateLimited === true, '连续 429 应 3 次后 rateLimited')

if (failures.length) {
  for (const failure of failures) console.error(`[FAIL] ${failure}`)
  process.exit(1)
}
console.log('[PASS] 429 模拟：429→retry-after 60s→429→40s→200；连续 429 三次返回 rateLimited')
