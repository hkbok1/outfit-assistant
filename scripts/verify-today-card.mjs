#!/usr/bin/env node
/**
 * 今日照穿卡同源断言：
 * - 左栏文字只来自 resolveOutfitPieces（与右栏图同一 resolveSlots 结果）
 * - 含鞋履 + 配饰；不出现“或”式泛化档位文案
 * - 23℃ COMMUTE/WARM 必须显示 浅蓝衬衫 / 浅蓝阔腿牛仔 / 棕色乐福鞋 / 白色链条包
 * - 卡片源码同时用 outfitImageSrc(outfit.band, outfit.sceneKey) 指向同场景图
 */
import { readFile } from 'node:fs/promises'
import {
  ASSET_LABELS,
  BANDS,
  SCENES,
  OUTFIT_SLOT_ORDER,
  resolveOutfitPieces,
} from './outfit-selection.mjs'

const failures = []
const fail = (msg) => {
  failures.push(msg)
  console.error(`[FAIL] ${msg}`)
}
const pass = (msg) => console.log(`[PASS] ${msg}`)

const src = await readFile(
  new URL('../src/components/outfit/FormulaOutfitCard.tsx', import.meta.url),
  'utf8',
)

const requiredSource = [
  'resolveOutfitPieces(outfit.band, outfit.sceneKey)',
  'const displayPieces = useMemo',
  'const displayOutfit = useMemo<FormulaOutfit>',
  'outfitImageSrc(outfit.band, outfit.sceneKey)',
  'className="today-outfit-columns"',
  'className="today-outfit-thumb"',
  'displayPieces.map',
  'pieces={displayPieces}',
  'renderShareCard(displayOutfit)',
]
for (const needle of requiredSource) {
  if (!src.includes(needle)) fail(`卡片源码缺少同源标记：${needle}`)
}
if (/outfit\.pieces\.map/.test(src)) fail('卡片仍在用泛化 outfit.pieces.map 渲染左栏')
if (!failures.length) pass('卡片源码：左栏/右栏/分享图均走 displayPieces + 同 band/scene')

const bySlot = (pieces) => new Map(pieces.map((p) => [p.slot, p]))
let checked = 0
for (const scene of SCENES) {
  for (const band of BANDS) {
    const pieces = resolveOutfitPieces(band, scene)
    const map = bySlot(pieces)
    for (const slot of ['TOP', 'BOTTOM', 'SHOES']) {
      if (!map.has(slot)) fail(`${scene}-${band} 缺少 ${slot}`)
    }
    for (const piece of pieces) {
      if (!OUTFIT_SLOT_ORDER.includes(piece.slot)) fail(`${scene}-${band} 非法槽位 ${piece.slot}`)
      if (!piece.label || piece.label === piece.asset || !ASSET_LABELS[piece.asset]) {
        fail(`${scene}-${band}/${piece.slot} 没有具体单品描述：${piece.asset}`)
      }
      if (piece.label.includes('或')) fail(`${scene}-${band}/${piece.slot} 仍是泛化文案：${piece.label}`)
    }
    checked += 1
  }
}
pass(`逐槽位对账 ${checked}/24 场景档：TOP/BOTTOM/SHOES 齐全，标签具体，无“或”`)

const warmCommute = resolveOutfitPieces('WARM', 'COMMUTE')
const wc = bySlot(warmCommute)
const expected = {
  TOP: '浅蓝色棉质衬衫',
  BOTTOM: '浅蓝色阔腿牛仔裤',
  SHOES: '棕色乐福鞋',
  ACCESSORY: '白色链条包',
}
for (const [slot, label] of Object.entries(expected)) {
  if (wc.get(slot)?.label !== label) {
    fail(`23℃ COMMUTE-WARM ${slot} 期望「${label}」，实际「${wc.get(slot)?.label ?? '缺失'}」`)
  }
}
if (wc.has('ACCESSORY')) pass('23℃ COMMUTE-WARM：含鞋履与配饰，乐福鞋/白链条包对齐')
else fail('23℃ COMMUTE-WARM 缺配饰行')

process.exit(failures.length ? 1 : 0)
