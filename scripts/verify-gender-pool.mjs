#!/usr/bin/env node
/** 性别口径回归：补缺池按男/女分变体；男性公式卡回退女向专属单品；默认口径不回归 */
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'
import { resolveCardOutfit } from './outfit-selection.mjs'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

const failures = []
const fail = (msg) => {
  failures.push(msg)
  console.error(`[FAIL] ${msg}`)
}
const pass = (msg) => console.log(`[PASS] ${msg}`)

// 补缺商品池专属标题
const FEMALE_ONLY_TITLES = ['A 字半身裙', '连衣裙', '通勤托特包']
const MALE_ONLY_TITLES = ['直筒西裤', '工装短裤', '商务休闲皮鞋', '帆布腰带']

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const rec = await server.ssrLoadModule('/src/lib/recommend.ts')
await server.close()

// 遍历多 seed 收集某性别口径下某槽位可能补出的标题
const titlesFor = (gender) => {
  const titles = new Set()
  for (const slot of ['TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY']) {
    for (let seed = 0; seed < 6; seed += 1) {
      titles.add(rec.mockForSlot(slot, 'WARM', 'CASUAL', seed, gender).title)
    }
  }
  return titles
}

// a) 男性口径补缺不出现女专属单品
const maleTitles = titlesFor('MALE')
for (const title of FEMALE_ONLY_TITLES) {
  if (maleTitles.has(title)) fail(`男性口径补缺出现女专属单品：${title}`)
}
pass('男性口径补缺不含半身裙/连衣裙/女包等女专属单品')

// b) 女性口径补缺不出现男专属单品
const femaleTitles = titlesFor('FEMALE')
for (const title of MALE_ONLY_TITLES) {
  if (femaleTitles.has(title)) fail(`女性口径补缺出现男专属单品：${title}`)
}
pass('女性口径补缺不含西裤/工装短裤/皮鞋/男腰带等男专属单品')

// c) 过滤为空时回退全量：男性口径每个槽位仍能补出一件，不空池
for (const slot of ['TOP', 'BOTTOM', 'OUTER', 'SHOES', 'ACCESSORY']) {
  const picked = rec.mockForSlot(slot, 'WARM', 'CASUAL', 0, 'MALE')
  if (!picked?.title) fail(`男性口径 ${slot} 槽补缺回退为空`)
}
pass('男性口径各槽补缺回退正常，无空池')

// d) 男性公式卡回退女向专属：DATE-WARM 不出半裙/平底鞋/项链，下装为长裤
const maleCard = resolveCardOutfit('WARM', 'DATE', 'MALE')
const maleAssets = maleCard.pieces.map((p) => p.asset)
for (const banned of ['skirt-pleated', 'shoes-flats-white', 'accessory-necklace-gold']) {
  if (maleAssets.includes(banned)) fail(`男性 DATE-WARM 仍出现女向专属资产：${banned}`)
}
const maleBottom = maleCard.pieces.find((p) => p.slot === 'BOTTOM')
if (maleBottom?.asset !== 'pants-straight') fail(`男性 DATE-WARM 下装应回退直筒长裤，实际：${maleBottom?.label}`)
pass('男性公式卡：半裙→长裤、平底鞋→乐福鞋、女配饰去除')

// e) 回归：默认（不限性别）口径维持原选品，DATE-WARM 仍含半裙
const unspecCard = resolveCardOutfit('WARM', 'DATE', 'UNSPECIFIED')
const unspecAssets = unspecCard.pieces.map((p) => p.asset)
if (!unspecAssets.includes('skirt-pleated')) fail('默认口径回归被破坏：DATE-WARM 不再含半裙')
pass('默认不限性别口径选品保持不变')

if (failures.length) {
  console.error(`\n性别口径验收失败：${failures.length} 项`)
  process.exit(1)
}
pass('性别分池与男性口径回退全部通过')
