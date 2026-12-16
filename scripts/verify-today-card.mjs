#!/usr/bin/env node
/**
 * 今日照穿卡同源断言（场景态 + 公式默认态）：
 * - 左栏文字、右栏图、分享图都走同一个 resolveCardOutfit 输出
 * - 场景态：逐槽位对账含鞋履/配饰；23℃ COMMUTE-WARM 乐福鞋/白链条包
 * - 公式默认态：23℃ 未点场景，左栏=右图实际单品（浅蓝衬衫/卡其直筒裤/白运动鞋，无包）
 */
import { readFile } from 'node:fs/promises'
import {
  ASSET_LABELS,
  BANDS,
  OUTFIT_SLOT_ORDER,
  SCENES,
  resolveCardOutfit,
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
  'resolveCardOutfit(outfit.band, outfit.sceneKey, profile?.gender)',
  'const cardOutfit = useMemo',
  'const displayPieces = cardOutfit.pieces',
  'const displayOutfit = useMemo<FormulaOutfit>',
  'const imageSrc = cardOutfit.imageSrc',
  'src={imageSrc}',
  'displayPieces.map',
  'renderShareCard(displayOutfit, profile?.gender, note)',
]
for (const needle of requiredSource) {
  if (!src.includes(needle)) fail(`卡片源码缺少同源标记：${needle}`)
}
if (/outfit\.pieces\.map/.test(src)) fail('卡片仍在用泛化 outfit.pieces.map 渲染左栏')
if (src.includes('pieces={displayPieces}')) fail('大图仍传 pieces，可能保留换装/色块入口')

const mannequinSrc = await readFile(
  new URL('../src/components/outfit/MannequinView.tsx', import.meta.url),
  'utf8',
)
for (const banned of ['换一件试试', 'layered', 'SLOT_FILL', 'FALLBACK_SLOT_RECTS', 'setMode', 'MANNEQUIN_SRC']) {
  if (mannequinSrc.includes(banned)) fail(`MannequinView 仍残留换装/色块代码：${banned}`)
}
if (!mannequinSrc.includes('示意图加载失败')) fail('MannequinView 缺少失败文字态（不能回退色块；文案：示意图加载失败）')
if (/<button|onClick/.test(mannequinSrc)) fail('MannequinView 仍含失效控件')
pass('删除验收：MannequinView 仅插画/失败文字，无「换一件试试」、无色块、无按钮')

if (!failures.length) pass('卡片源码：场景态/公式态共用 resolveCardOutfit，左栏/右栏/分享图同源')

const bySlot = (pieces) => new Map(pieces.map((p) => [p.slot, p]))

let checked = 0
for (const scene of SCENES) {
  for (const band of BANDS) {
    const { pieces, imageSrc } = resolveCardOutfit(band, scene)
    const map = bySlot(pieces)
    for (const slot of ['TOP', 'BOTTOM', 'SHOES']) {
      if (!map.has(slot)) fail(`${scene}-${band} 缺少 ${slot}`)
    }
    for (const piece of pieces) {
      if (!OUTFIT_SLOT_ORDER.includes(piece.slot)) fail(`${scene}-${band} 非法槽位 ${piece.slot}`)
      const emptyAccessory = piece.slot === 'ACCESSORY' && piece.asset === '' && piece.label === '无'
      if (!emptyAccessory && (!piece.label || piece.label === piece.asset || !ASSET_LABELS[piece.asset])) {
        fail(`${scene}-${band}/${piece.slot} 没有具体单品描述：${piece.asset}`)
      }
      if (piece.label.includes('或')) fail(`${scene}-${band}/${piece.slot} 仍是泛化文案：${piece.label}`)
    }
    if (imageSrc !== `/illustrations/outfits/${scene}-${band}.png`) {
      fail(`${scene}-${band} 插画引用不对：${imageSrc}`)
    }
    checked += 1
  }
}
pass(`场景态逐槽位对账 ${checked}/24：TOP/BOTTOM/SHOES 齐全，标签具体，无“或”`)

const warmCommute = bySlot(resolveCardOutfit('WARM', 'COMMUTE').pieces)
const sceneExpected = {
  TOP: '浅蓝色棉质衬衫',
  BOTTOM: '浅蓝色阔腿牛仔裤',
  SHOES: '棕色乐福鞋',
  ACCESSORY: '白色链条包',
}
for (const [slot, label] of Object.entries(sceneExpected)) {
  if (warmCommute.get(slot)?.label !== label) {
    fail(`23℃ COMMUTE-WARM ${slot} 期望「${label}」，实际「${warmCommute.get(slot)?.label ?? '缺失'}」`)
  }
}
if (warmCommute.has('ACCESSORY')) pass('场景态 23℃ COMMUTE-WARM：乐福鞋/白链条包对齐')

let defaultChecked = 0
for (const band of BANDS) {
  const { pieces, imageSrc } = resolveCardOutfit(band, null)
  const map = bySlot(pieces)
  for (const slot of ['TOP', 'BOTTOM', 'SHOES']) {
    if (!map.has(slot)) fail(`公式态 ${band} 缺少 ${slot}`)
  }
  for (const piece of pieces) {
    if (!OUTFIT_SLOT_ORDER.includes(piece.slot)) fail(`公式态 ${band} 非法槽位 ${piece.slot}`)
    const emptyAccessory = piece.slot === 'ACCESSORY' && piece.asset === '' && piece.label === '无'
    if (!emptyAccessory && (!piece.label || piece.label === piece.asset || !ASSET_LABELS[piece.asset])) {
      fail(`公式态 ${band}/${piece.slot} 没有具体单品描述：${piece.asset}`)
    }
    if (piece.label.includes('或')) fail(`公式态 ${band}/${piece.slot} 仍是泛化文案：${piece.label}`)
  }
  if (imageSrc !== `/illustrations/outfits/${band}.png`) {
    fail(`公式态 ${band} 插画引用不对：${imageSrc}`)
  }
  defaultChecked += 1
}
pass(`公式态逐槽位对账 ${defaultChecked}/6：标签具体，插画引用 <BAND>.png`)

const warmDefault = bySlot(resolveCardOutfit('WARM', null).pieces)
const defaultExpected = {
  TOP: '浅蓝色棉质衬衫',
  BOTTOM: '卡其色直筒长裤',
  SHOES: '白色运动鞋',
}
for (const [slot, label] of Object.entries(defaultExpected)) {
  if (warmDefault.get(slot)?.label !== label) {
    fail(`23℃ 公式态 ${slot} 期望「${label}」，实际「${warmDefault.get(slot)?.label ?? '缺失'}」`)
  }
}
if (warmDefault.get('ACCESSORY')?.label !== '无') {
  fail(`23℃ 公式态 WARM 配饰行应为「无」，实际「${warmDefault.get('ACCESSORY')?.label ?? '缺失'}」`)
} else {
  pass('公式态 23℃ WARM：浅蓝衬衫/卡其直筒裤/白运动鞋/配饰无，与 WARM.png 一致')
}

// B1 缺口必须与左栏同源：缺口文案/插画都取 formula.pieces 的 label/asset，禁止再走 illustrationFor
const mixedSrc = await readFile(
  new URL('../src/components/outfit/MixedOutfitCard.tsx', import.meta.url),
  'utf8',
)
if (!mixedSrc.includes('const pieceFor')) fail('B1 卡未从 formula.pieces 取缺口件')
if (!mixedSrc.includes('asset={piece?.asset}')) fail('B1 缺口插画未使用同一 asset')
if (mixedSrc.includes('IllustrationThumb band=')) fail('B1 缺口插画仍走旧 band/slot MAP')
if (mixedSrc.includes('illustrationFor')) fail('B1 仍引用 illustrationFor 旧单件源')
if (!failures.length) pass('B1 缺口同源：label/asset 均来自 buildFormulaOutfit → resolveCardOutfit')

// 性别目录口径：MALE 整套图走 outfits-male，其余走 outfits
let maleChecked = 0
for (const band of BANDS) {
  const male = resolveCardOutfit(band, null, 'MALE')
  if (!male.imageSrc.startsWith('/illustrations/outfits-male/')) fail(`男性 ${band} 整套图未走 outfits-male：${male.imageSrc}`)
  const female = resolveCardOutfit(band, null, 'FEMALE')
  if (!female.imageSrc.startsWith('/illustrations/outfits/')) fail(`女性 ${band} 整套图未走 outfits：${female.imageSrc}`)
  maleChecked += 1
}
for (const scene of SCENES) {
  for (const band of BANDS) {
    const male = resolveCardOutfit(band, scene, 'MALE')
    if (!male.imageSrc.startsWith('/illustrations/outfits-male/')) fail(`男性 ${scene}-${band} 整套图未走 outfits-male：${male.imageSrc}`)
    maleChecked += 1
  }
}
if (!failures.length) pass(`性别目录口径 ${maleChecked}/30：男性 outfits-male，女性 outfits`)

if (!failures.length) {
  pass(`图文逐槽位对账 ${checked + defaultChecked}/30（24 场景 + 6 公式，含鞋履/配饰，无“或”）`)
}

process.exit(failures.length ? 1 : 0)
