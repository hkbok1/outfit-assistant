#!/usr/bin/env node
/** Bug2：场景-鞋履禁忌表 + 面试印花/破洞排除 */
import { createServer } from 'vite'
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const rec = await server.ssrLoadModule('/src/lib/recommend.ts')
const aes = await server.ssrLoadModule('/src/lib/aesthetic.ts')
await server.close()

const weather = {
  city: '泉州', latitude: 24.93, longitude: 118.61, temperature: 22, weatherCode: 2,
  condition: 'CLOUDY', conditionLabel: '多云', windSpeed: 8, humidity: 70, precipitation: 0,
  observedAt: new Date().toISOString(),
}
const mk = (id, name, category, color = 'WHITE', homeWear = false) => ({
  id, name, category, color, style: 'CASUAL', season: 'ALL', brand: '',
  occasion: homeWear ? 'home' : 'general', homeWear, sizeLabel: '', sizeParsed: null, note: '',
  imageBlob: new Blob([]), labelBlob: null, fit: null, wornCount: 0, skippedCount: 0,
  createdAt: Number(id) || Date.now(),
})

// 直测 sceneAllows
const checks = {
  commuteBanSlippers: ['拖鞋', '一字拖', '人字拖', '居家鞋'].every((n) => !aes.sceneAllows(n, 'SHOES', 'COMMUTE')),
  commuteAllowLeather: aes.sceneAllows('黑色皮鞋', 'SHOES', 'COMMUTE') === true,
  sportBanLeatherHeel: ['皮鞋', '高跟'].every((n) => !aes.sceneAllows(n, 'SHOES', 'SPORT')),
  interviewBanPrint: !aes.sceneAllows('宽松外套', 'TOP', 'INTERVIEW', false, 'PRINT'),
  interviewBanHole: !aes.sceneAllows('破洞牛仔裤', 'BOTTOM', 'INTERVIEW'),
  sportRequireSneaker: aes.sceneAllows('白色运动鞋', 'SHOES', 'SPORT') === true,
  sportBanFormal: ['西装外套', '西服', '西裤', '西装裤', '礼服'].every((n) => !aes.sceneAllows(n, 'TOP', 'SPORT')),
}

// 组合层：通勤候选鞋槽不得出现禁忌鞋
const wardrobe = [
  mk('1', '白T', 'TOP'), mk('2', '直筒裤', 'BOTTOM'),
  mk('3', '一字拖', 'SHOES', 'BEIGE'), mk('4', '人字拖', 'SHOES', 'BEIGE'),
]
const commuteCombos = rec.outfitCandidates(weather, wardrobe, null, 'COMMUTE')
const commuteShoes = commuteCombos.flatMap((c) => c.slots.map((s) => s.cloth?.name).filter(Boolean))
checks.commuteComboNoSlipper = !['一字拖', '人字拖'].some((n) => commuteShoes.includes(n))

// 运动候选鞋槽不得出现皮鞋/高跟
const sportWardrobe = [mk('1', '白T', 'TOP'), mk('2', '短裤', 'BOTTOM'), mk('3', '黑色皮鞋', 'SHOES', 'BLACK'), mk('4', '细高跟', 'SHOES', 'RED')]
const sportCombos = rec.outfitCandidates(weather, sportWardrobe, null, 'SPORT')
const sportShoes = sportCombos.flatMap((c) => c.slots.map((s) => s.cloth?.name).filter(Boolean))
checks.sportComboNoLeatherHeel = !['黑色皮鞋', '细高跟'].some((n) => sportShoes.includes(n))

const evidence = { checks, commuteComboCount: commuteCombos.length, sportComboCount: sportCombos.length }
await writeFile(`${ROOT}/docs/evidence/bug2-scene-shoes.json`, JSON.stringify(evidence, null, 2), 'utf8')
console.log(JSON.stringify(evidence, null, 2))

const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k)
if (failed.length > 0) {
  console.error('失败断言：', failed.join(', '))
  process.exit(1)
}
