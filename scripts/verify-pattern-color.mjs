#!/usr/bin/env node
/** 批七：花纹五档禁配 + 配色白名单硬剔除 + 理由与选品一致 */
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

// node 环境 localStorage polyfill（偏好/风格纯本地读写）
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const rec = await server.ssrLoadModule('/src/lib/recommend.ts')
const aes = await server.ssrLoadModule('/src/lib/aesthetic.ts')
await server.close()

const weather = {
  city: '福州', latitude: 26.08, longitude: 119.3, temperature: 22, weatherCode: 2,
  condition: 'CLOUDY', conditionLabel: '多云', windSpeed: 8, humidity: 70, precipitation: 0,
  observedAt: new Date().toISOString(),
}

let seq = 0
const mk = (name, category, color, style = 'CASUAL', pattern = 'SOLID') => ({
  id: `c${(seq += 1)}`, name, category, color, style, pattern, season: 'ALL', brand: '',
  occasion: 'general', homeWear: false, sizeLabel: '', sizeParsed: null, note: '',
  imageBlob: new Blob([]), labelBlob: null, fit: null, wornCount: 0, skippedCount: 0,
  createdAt: seq,
})

const LOUD = new Set(['ALLOVER', 'STRIPE', 'CHECK'])
const loudCount = (combo) =>
  combo.slots.filter((s) => s.cloth && LOUD.has(s.cloth.pattern ?? 'SOLID')).length
const comboHas = (combo, name) => combo.slots.some((s) => s.cloth?.name === name)

const checks = {}

// a) 字母T（DECAL，视同准纯色不占名额）+ 满印裤（ALLOVER）：允许成搭
const wardrobeA = [
  mk('字母印花白T', 'TOP', 'WHITE', 'CASUAL', 'DECAL'),
  mk('满印碎花裤', 'BOTTOM', 'BEIGE', 'CASUAL', 'ALLOVER'),
  mk('白板鞋', 'SHOES', 'WHITE', 'CASUAL', 'SOLID'),
]
const combosA = rec.outfitCandidates(weather, wardrobeA, null, undefined)
checks.decalWithAlloverAllowed = combosA.some(
  (c) => comboHas(c, '字母印花白T') && comboHas(c, '满印碎花裤'),
)

// b) 响纹两件同现永不出现在候选：ALLOVER×ALLOVER、STRIPE×CHECK
const wardrobeB1 = [
  mk('满印红上衣', 'TOP', 'RED', 'CASUAL', 'ALLOVER'),
  mk('满印红长裤', 'BOTTOM', 'RED', 'CASUAL', 'ALLOVER'),
  mk('白运动鞋', 'SHOES', 'WHITE', 'SPORT', 'SOLID'),
]
const combosB1 = rec.outfitCandidates(weather, wardrobeB1, null, undefined)
checks.alloverPairBlocked = combosB1.every((c) => loudCount(c) < 2) && combosB1.length === 0

const wardrobeB2 = [
  mk('条纹蓝上衣', 'TOP', 'BLUE', 'CASUAL', 'STRIPE'),
  mk('格纹蓝长裤', 'BOTTOM', 'BLUE', 'CASUAL', 'CHECK'),
  mk('白运动鞋', 'SHOES', 'WHITE', 'SPORT', 'SOLID'),
]
const combosB2 = rec.outfitCandidates(weather, wardrobeB2, null, undefined)
checks.stripeCheckPairBlocked = combosB2.every((c) => loudCount(c) < 2) && combosB2.length === 0

// c) 配色不过白名单：藏青T(BLUE) + 红花纹裤(RED) 跨族非白名单 → 剔除；
//    衣橱有素色/同色系替代件时改由替代件成搭，理由与最终选品一致
const wardrobeC = [
  mk('藏青T恤', 'TOP', 'BLUE', 'CASUAL', 'SOLID'),
  mk('基础白T', 'TOP', 'WHITE', 'CASUAL', 'SOLID'),
  mk('红底花纹裤', 'BOTTOM', 'RED', 'CASUAL', 'ALLOVER'),
  mk('黑色直筒裤', 'BOTTOM', 'BLACK', 'CASUAL', 'SOLID'),
  mk('白板鞋', 'SHOES', 'WHITE', 'CASUAL', 'SOLID'),
]
const combosC = rec.outfitCandidates(weather, wardrobeC, null, undefined)
checks.clashingPairAbsent = !combosC.some(
  (c) => comboHas(c, '藏青T恤') && comboHas(c, '红底花纹裤'),
)
checks.fallbackComboExists = combosC.length > 0
const winnerC = combosC[0]
const ownedNamesC = winnerC ? winnerC.slots.filter((s) => s.cloth).map((s) => s.cloth.name) : []
const reasonC = winnerC ? rec.reasonForCandidate(winnerC, weather) : ''
checks.reasonMatchesPicked = ownedNamesC.length > 0 && ownedNamesC.every((n) => reasonC.includes(n))

// g) 回归：全中性放行、同色系放行、跨族非白名单剔除（batch9 口径）
const neutral = [mk('黑上衣', 'TOP', 'BLACK'), mk('白裤', 'BOTTOM', 'WHITE'), mk('白鞋', 'SHOES', 'WHITE')]
const mono = [mk('蓝上衣', 'TOP', 'BLUE'), mk('蓝长裤', 'BOTTOM', 'BLUE'), mk('蓝鞋', 'SHOES', 'BLUE')]
const clash = [mk('红上衣', 'TOP', 'RED'), mk('绿长裤', 'BOTTOM', 'GREEN'), mk('白鞋', 'SHOES', 'WHITE')]
checks.neutralAllowed = rec.outfitCandidates(weather, neutral, null, undefined).length > 0
checks.monoAllowed = rec.outfitCandidates(weather, mono, null, undefined).length > 0
checks.crossFamilyBlocked = rec.outfitCandidates(weather, clash, null, undefined).length === 0

// 白名单直测：牛仔蓝+黑、卡其+米白、军绿+黑放行；红+绿判死
checks.whitelistBlueBlack = aes.coordination([{ color: 'BLUE' }, { color: 'BLACK' }]).valid
checks.whitelistKhakiBeige = aes.coordination([{ color: 'KHAKI' }, { color: 'BEIGE' }]).valid
checks.whitelistGreenBlack = aes.coordination([{ color: 'GREEN' }, { color: 'BLACK' }]).valid
checks.nonWhitelistRejected = !aes.coordination([{ color: 'RED' }, { color: 'GREEN' }]).valid

const evidence = {
  checks,
  a: combosA.map((c) => c.outfitKey),
  b1: combosB1.map((c) => c.outfitKey),
  b2: combosB2.map((c) => c.outfitKey),
  c: combosC.map((c) => c.outfitKey),
  cReason: reasonC,
  cOwned: ownedNamesC,
}
await writeFile(`${ROOT}/docs/evidence/pattern-color.json`, JSON.stringify(evidence, null, 2), 'utf8')
console.log(JSON.stringify(evidence, null, 2))

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
if (failed.length > 0) {
  console.error('失败断言：', failed.join(', '))
  process.exit(1)
}
