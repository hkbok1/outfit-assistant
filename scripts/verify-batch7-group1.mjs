#!/usr/bin/env node
/** 批七组一验收：场景/档案降权/今日方案 prompt；stylist 真实两次对比 */
import { writeFile } from 'node:fs/promises'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const mod = await server.ssrLoadModule('/src/lib/recommend.ts')
const stylist = await server.ssrLoadModule('/src/lib/stylist.ts')
await server.close()

const weather = {
  city: '泉州', latitude: 24.93, longitude: 118.61,
  temperature: 23, weatherCode: 2, condition: 'CLOUDY', conditionLabel: '多云',
  windSpeed: 8, humidity: 65, precipitation: 0, observedAt: new Date().toISOString(),
}
const profile = { gender: 'FEMALE', heightCm: 165, weightKg: 50, shoulderCm: 38, chestCm: 100, waistCm: 68, sizes: { TOP: 'M', BOTTOM: 'M' }, updatedAt: Date.now() }
const base = { name: '测试上衣', category: 'TOP', color: 'WHITE', style: 'CASUAL', season: 'SUMMER', sizeLabel: 'M', note: '', imageBlob: null, labelBlob: null, fit: null, wornCount: 0, createdAt: Date.now() }
const tight = { ...base, id: 'tight', name: '偏紧白T', sizeParsed: { girthCm: 90, letter: 'M' } }
const fit = { ...base, id: 'fit', name: '合身白T', sizeParsed: { girthCm: 100, letter: 'M' } }
const ranked = mod.fitSlots(weather, [tight, fit], profile)
const top = ranked.find((x) => x.slot === 'TOP')?.cloth?.id
const noProfileTop = mod.fitSlots(weather, [tight, fit], null).find((x) => x.slot === 'TOP')?.cloth?.id

const scenePieces = {}
for (const key of ['COMMUTE', 'DATE', 'INTERVIEW', 'SPORT']) {
  const outfit = mod.buildFormulaOutfit(weather, key)
  scenePieces[key] = { sceneKey: outfit.sceneKey, rule: outfit.rule, labels: outfit.pieces.map((p) => p.label) }
}

const planA = [{ slot: '上装', label: '白色棉质衬衫' }, { slot: '下装', label: '卡其色直筒长裤' }]
const planB = [{ slot: '上装', label: '蓝色针织开衫' }, { slot: '下装', label: '黑色半身裙' }]
const promptA = stylist.buildStylistPrompt({ weather, clothes: [], profile, sceneKey: 'COMMUTE', todayPlan: planA })
const promptB = stylist.buildStylistPrompt({ weather, clothes: [], profile, sceneKey: 'COMMUTE', todayPlan: planB })
const promptChecks = {
  hasPlanA: promptA.includes('白色棉质衬衫') && promptA.includes('【今日方案】'),
  hasPlanB: promptB.includes('蓝色针织开衫') && promptB.includes('【今日方案】'),
  hasProfile: promptA.includes('【身体档案】') && promptA.includes('胸围 100cm'),
  hasPersonalRule: stylist.STYLIST_SYSTEM_PROMPT.includes('扬长避短'),
}

async function stylistCall(todayPlan) {
  const res = await fetch('https://outfit-proxy-efcmerkyvb.cn-hangzhou.fcapp.run/stylist', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://hkb-outfit.surge.sh' },
    body: JSON.stringify({
      model: 'deepseek-flash',
      messages: [
        { role: 'system', content: stylist.STYLIST_SYSTEM_PROMPT },
        { role: 'user', content: stylist.buildStylistPrompt({ weather, clothes: [], profile, sceneKey: 'COMMUTE', todayPlan }) },
      ],
      temperature: 0.8, max_tokens: 320, thinking: { type: 'disabled' },
    }),
  })
  const text = await res.text()
  let content = ''
  try { content = JSON.parse(text)?.choices?.[0]?.message?.content?.trim() ?? '' } catch {}
  return { status: res.status, content, bytes: text.length }
}
const A = await stylistCall(planA)
const B = await stylistCall(planB)
const result = {
  generatedAt: new Date().toISOString(),
  scenePieces,
  profileRanking: { withProfile: top, withoutProfile: noProfileTop, tightDemoted: top === 'fit' },
  promptChecks,
  liveStylist: { A, B, differs: A.content !== B.content, aNamesPlan: A.content.includes('白色棉质衬衫'), bNamesPlan: B.content.includes('蓝色针织开衫'), aHasPersonal: /腰|比例|身形|扬长|显高|显瘦/.test(A.content) },
}
await writeFile(`${ROOT}/docs/evidence/batch7-group1.json`, JSON.stringify(result, null, 2), 'utf8')
console.log(JSON.stringify({ profileRanking: result.profileRanking, promptChecks, sceneKeys: Object.fromEntries(Object.entries(scenePieces).map(([k,v])=>[k,v.sceneKey])), liveStylist: { a: A.status, b: B.status, differs: result.liveStylist.differs, aNamesPlan: result.liveStylist.aNamesPlan, bNamesPlan: result.liveStylist.bNamesPlan, aHasPersonal: result.liveStylist.aHasPersonal, aText: A.content.slice(0,220), bText: B.content.slice(0,220) } }, null, 2))
if (!result.profileRanking.tightDemoted || !promptChecks.hasPlanA || !promptChecks.hasPlanB || !promptChecks.hasProfile || !result.liveStylist.differs || !result.liveStylist.aNamesPlan || !result.liveStylist.bNamesPlan) process.exit(1)
