#!/usr/bin/env node
/** 批六：mise 偏好四道护栏 + 推荐管线组合拉黑 / 配置指纹 */
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

// node 环境 localStorage polyfill（preference-store 纯本地读写）
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const rec = await server.ssrLoadModule('/src/lib/recommend.ts')
const pref = await server.ssrLoadModule('/src/lib/preference-store.ts')
await server.close()

const weather = {
  city: '福州', latitude: 26.08, longitude: 119.3, temperature: 22, weatherCode: 2,
  condition: 'CLOUDY', conditionLabel: '多云', windSpeed: 8, humidity: 70, precipitation: 0,
  observedAt: new Date().toISOString(),
}

let seq = 0
const mk = (name, category, color, style) => ({
  id: `c${(seq += 1)}`, name, category, color, style, season: 'ALL', brand: '',
  occasion: 'general', homeWear: false, sizeLabel: '', sizeParsed: null, note: '',
  imageBlob: new Blob([]), labelBlob: null, fit: null, wornCount: 0, skippedCount: 0,
  createdAt: seq,
})

const wardrobe = [
  mk('基础T恤', 'TOP', 'WHITE', 'CASUAL'),
  mk('连帽卫衣', 'TOP', 'GRAY', 'CASUAL'),
  mk('直筒牛仔裤', 'BOTTOM', 'BLUE', 'CASUAL'),
  mk('休闲板鞋', 'SHOES', 'WHITE', 'CASUAL'),
  mk('皮质腰带', 'ACCESSORY', 'BLACK', 'FORMAL'),
]

const mkFeedback = (id, worn, styles) => ({
  id,
  outfitKey: `TOP:上衣${id}|BOTTOM:裤子${id}|SHOES:鞋${id}`,
  itemIds: [`i${id}`],
  worn,
  styles,
})

const checks = {}

// 配置指纹：干净口径下候选带规则版本指纹，同口径指纹稳定（先于偏好落库取值）
const cleanFirst = rec.outfitCandidates(weather, wardrobe, null, undefined)[0]
const fpA = cleanFirst?.fingerprint
const fpB = rec.outfitCandidates(weather, wardrobe, null, undefined)[0]?.fingerprint
checks.fingerprintAttached = Boolean(fpA) && fpA === fpB
checks.ruleVersionTagged = String(fpA ?? '').startsWith('fp-')

// a) 反馈不足门槛（<10）：不生成任何推断偏好条目
pref.clearPreferences()
const underThreshold = Array.from({ length: 9 }, (_, i) => mkFeedback(`f${i}`, true, ['CASUAL']))
pref.relearnPreferences(underThreshold)
const afterUnder = pref.listPreferences().filter((e) => e.kind === 'inferred')
checks.noInferredUnderThreshold = afterUnder.length === 0

// b) 每条推断偏好带 ≥3 证据 ID；证据不足（2 条）的风格被丢弃
const enough = [
  ...Array.from({ length: 10 }, (_, i) => mkFeedback(`g${i}`, true, ['CASUAL'])),
  ...Array.from({ length: 2 }, (_, i) => mkFeedback(`h${i}`, true, ['FORMAL'])),
]
pref.relearnPreferences(enough)
const inferred = pref.listPreferences().filter((e) => e.kind === 'inferred')
checks.inferredHasEnoughEvidence = inferred.every((e) => e.evidenceIds.length >= pref.MIN_EVIDENCE)
checks.weakStyleDropped = !inferred.some((e) => e.topic === 'FORMAL')
const casualEntry = inferred.find((e) => e.topic === 'CASUAL')
checks.casualEvidenceCount = casualEntry ? casualEntry.evidenceIds.length : 0

// c) user / rejected 条目重算不动、不复活；墓碑组合永久拦截
pref.addUserPreference('FORMAL', '通勤正式', ['u1'])
const rejectedKey = 'TOP:基础T恤|BOTTOM:直筒牛仔裤|SHOES:休闲板鞋'
pref.rejectCombo(rejectedKey, 'r1')
pref.relearnPreferences(enough)
const entries = pref.listPreferences()
const userEntry = entries.find((e) => e.kind === 'user')
const rejectedEntry = entries.find((e) => e.kind === 'rejected')
checks.userPreservedOnRelearn = Boolean(userEntry && userEntry.topic === 'FORMAL')
checks.rejectedPreservedOnRelearn = Boolean(rejectedEntry)
checks.rejectedComboBlocked = pref.isComboRejected(rejectedKey)
// 重算不把被否组合重新写成推断偏好
checks.rejectedNotResurrected = !entries.some((e) => e.kind === 'inferred' && e.normalized === rejectedEntry?.normalized)

// d) 被踩组合不再出现在任何推荐里
const before = rec.outfitCandidates(weather, wardrobe, null, undefined)
const target = before[0]?.outfitKey
if (target) {
  pref.rejectCombo(target, 'r2')
  const after = rec.outfitCandidates(weather, wardrobe, null, undefined)
  checks.blockedComboAbsent = !after.some((c) => c.outfitKey === target)
} else {
  checks.blockedComboAbsent = false
}

// 配置指纹：候选带规则版本指纹，同口径指纹稳定
const evidence = {
  checks,
  threshold: pref.MIN_FEEDBACK_FOR_PREF,
  minEvidence: pref.MIN_EVIDENCE,
  inferredCount: inferred.length,
  casualEvidenceCount: checks.casualEvidenceCount,
  blockedCombo: target,
  fingerprint: fpA,
  ruleVersion: rec.RULE_VERSION,
}
await writeFile(`${ROOT}/docs/evidence/preference-pipeline.json`, JSON.stringify(evidence, null, 2), 'utf8')
console.log(JSON.stringify(evidence, null, 2))

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
if (failed.length > 0) {
  console.error('失败断言：', failed.join(', '))
  process.exit(1)
}
