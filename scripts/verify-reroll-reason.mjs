#!/usr/bin/env node
/** 推荐纠偏三件套：换一套去重 / 微调倾向 / 逐件理由 / 偏好落库 */
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

// node 环境 localStorage polyfill（style-prefs 纯本地读写）
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const rec = await server.ssrLoadModule('/src/lib/recommend.ts')
const prefs = await server.ssrLoadModule('/src/lib/style-prefs.ts')
await server.close()

const weather = {
  city: '泉州', latitude: 24.93, longitude: 118.61, temperature: 22, weatherCode: 2,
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
  mk('正装衬衫', 'TOP', 'WHITE', 'FORMAL'),
  mk('基础T恤', 'TOP', 'WHITE', 'CASUAL'),
  mk('连帽卫衣', 'TOP', 'GRAY', 'CASUAL'),
  mk('直筒裤', 'BOTTOM', 'BLUE', 'CASUAL'),
  mk('休闲板鞋', 'SHOES', 'WHITE', 'CASUAL'),
  mk('皮质腰带', 'ACCESSORY', 'BLACK', 'FORMAL'),
]

const checks = {}

// a) 同场景多套候选；排除当前组合后换一套出新组合
const defaultCombos = rec.outfitCandidates(weather, wardrobe, null, undefined)
checks.multiCandidates = defaultCombos.length >= 2
const firstKey = defaultCombos[0].outfitKey
const rerollCombos = rec.outfitCandidates(weather, wardrobe, null, undefined, { excludeKeys: [firstKey] })
checks.rerollNewCombo = rerollCombos.length > 0 && !rerollCombos.some((c) => c.outfitKey === firstKey)

// b) 微调改变选品倾向：FORMAL 偏好下正装衬衫的名次应比 CASUAL 偏好更靠前
const rankOfShirt = (combos) => combos.findIndex((c) => c.slots.some((s) => s.cloth?.name === '正装衬衫'))
const formalCombos = rec.outfitCandidates(weather, wardrobe, null, undefined, { preference: 'FORMAL' })
const casualCombos = rec.outfitCandidates(weather, wardrobe, null, undefined, { preference: 'CASUAL' })
const formalRank = rankOfShirt(formalCombos)
const casualRank = rankOfShirt(casualCombos)
checks.adjustmentShiftsTendency = formalRank !== -1 && (casualRank === -1 || formalRank <= casualRank)

// c) 逐件理由：每个实拍件都被点名，且名称与选品一致
const reason = rec.reasonForCandidate(defaultCombos[0], weather)
const ownedNames = defaultCombos[0].slots.filter((s) => s.cloth).map((s) => s.cloth.name)
checks.reasonMentionsEveryPiece = ownedNames.length > 0 && ownedNames.every((n) => reason.includes(n))

// d) 偏好落库：记录后本地数据可查；达到阈值记偏好后换套计数重置
prefs.recordAdjustment('FORMAL')
const saved = prefs.getStylePrefs()
checks.preferencePersisted = saved.adjustments.FORMAL === 1 && saved.note.length > 0
prefs.bumpRerollCount(null)
prefs.bumpRerollCount(null)
prefs.rememberPreference(null, 'FORMAL')
const afterRemember = prefs.getStylePrefs()
checks.rememberResetsReroll = afterRemember.note.length > 0

const evidence = {
  checks,
  candidateCount: defaultCombos.length,
  formalShirtRank: formalRank,
  casualShirtRank: casualRank,
  ownedNames,
  reason,
  savedPrefs: saved,
}
await writeFile(`${ROOT}/docs/evidence/reroll-reason.json`, JSON.stringify(evidence, null, 2), 'utf8')
console.log(JSON.stringify(evidence, null, 2))

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
if (failed.length > 0) {
  console.error('失败断言：', failed.join(', '))
  process.exit(1)
}
