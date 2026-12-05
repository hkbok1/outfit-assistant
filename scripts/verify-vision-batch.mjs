#!/usr/bin/env node
/**
 * 批量识别门禁（源码 + 节流窗口断言）：
 * - 2 路并发，每路请求间隔 >= 500ms；FC 侧 30/min；
 * - 429 必须走 retry-after/退避，最终失败有 rate-limit 文案；
 * - 批量必须有逐行重试入口，不能静默落默认值。
 */
import { readFile } from 'node:fs/promises'

const root = new URL('../', import.meta.url)
const [batch, cloth, vision, retry, confirm] = await Promise.all([
  readFile(new URL('src/components/wardrobe/BatchUploadForm.tsx', root), 'utf8'),
  readFile(new URL('src/components/wardrobe/ClothForm.tsx', root), 'utf8'),
  readFile(new URL('src/lib/vision.ts', root), 'utf8'),
  readFile(new URL('scripts/vision-retry.mjs', root), 'utf8'),
  readFile(new URL('src/components/wardrobe/GarmentConfirmList.tsx', root), 'utf8'),
])

const failures = []
const check = (ok, message) => {
  if (!ok) failures.push(message)
}
const laneCount = Number(batch.match(/BATCH_LANE_COUNT = (\d+)/)?.[1] ?? 0)
const laneInterval = Number(batch.match(/BATCH_LANE_INTERVAL_MS = (\d+)/)?.[1] ?? 0)
check(laneCount === 2, `批量必须 2 路并发，实际 ${laneCount}`)
check(laneInterval >= 500, `每路间隔必须 >= 500ms，实际 ${laneInterval}`)
check(/Promise\.all/.test(batch), '批量缺少并发 lane 执行')
check(/VISION_MAX_ATTEMPTS = 3/.test(retry), 'vision-retry 缺少 429 最多 3 次尝试')
check(/retry-after/i.test(retry), 'vision-retry 缺少 Retry-After 退避')
check(/fetchVisionWith429Retry/.test(vision), 'vision 未接入 429 退避 helper')
check(/rate-limit/.test(vision), 'vision 缺少 rate-limit 失败原因')
check(/识别请求排队中（限流）/.test(vision), '缺少“限流排队中（可重试）”文案')
check(/onRetry/.test(confirm) && /(重试识别|重新识别)/.test(confirm), '批量行缺少逐行重试按钮')
check(/onRetry=\{retryRow\}/.test(batch), '批量未接入 retryRow')
check(/imageQualityIssue/.test(batch), '批量未做低质图前置')
check(/fallbackTitle/.test(batch), '批量失败标题未清洗文件编号')
check(/interpretVisionOutcome/.test(vision), '缺少共用结果解释器')
check(/interpretVisionOutcome/.test(batch) && /interpretVisionOutcome/.test(cloth), '单件/批量未共用结果解释器')
check(vision.includes('一体衣计 1 件'), 'prompt 缺少一体衣 1 件规则')
check(vision.includes('人台素体'), 'prompt 缺少素体图空数组规则')

if (failures.length) {
  for (const failure of failures) console.error(`[FAIL] ${failure}`)
  process.exit(1)
}
console.log(`[PASS] 批量并发：${laneCount} 路，每路间隔 >= ${laneInterval}ms；不是 30 进 30 计数断言`)
console.log('[PASS] 429 退避/rate-limit 文案/逐行重试/低质图前置/一体衣+素体 prompt 规则均已接入')
