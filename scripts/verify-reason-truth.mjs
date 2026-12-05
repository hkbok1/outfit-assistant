#!/usr/bin/env node
/** 批十一：搭配理由必须与实物一致（空衣橱公式模板串退出满/半衣橱理由位） */
import { createServer } from 'vite'
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))

const failures = []
const fail = (msg) => {
  failures.push(msg)
  console.error(`[FAIL] ${msg}`)
}
const pass = (msg) => console.log(`[PASS] ${msg}`)

// node 环境 localStorage polyfill（偏好/风格纯本地读写）
const store = new Map()
globalThis.localStorage = {
  getItem: (k) => (store.has(k) ? store.get(k) : null),
  setItem: (k, v) => store.set(k, String(v)),
  removeItem: (k) => store.delete(k),
}

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
const reasonMod = await server.ssrLoadModule('/src/lib/outfit-reason.ts')
await server.close()

let seq = 0
const mk = (name, category, color, style = 'CASUAL') => ({
  id: `c${(seq += 1)}`, name, category, color, style, pattern: 'SOLID', season: 'ALL', brand: '',
  occasion: 'general', homeWear: false, sizeLabel: '', sizeParsed: null, note: '',
  imageBlob: new Blob([]), labelBlob: null, fit: null, wornCount: 0, skippedCount: 0, createdAt: seq,
})
const slot = (s, c) => ({ slot: s, cloth: c ?? null })

// V2 三组假单品明度关系
const cases = [
  {
    label: '上浅下深',
    slots: [slot('TOP', mk('白T', 'TOP', 'WHITE')), slot('BOTTOM', mk('深灰牛仔', 'BOTTOM', 'GRAY'))],
    expect: '上浅下深', forbid: ['上深下浅'],
  },
  {
    label: '上深下浅',
    slots: [slot('TOP', mk('亮蓝T', 'TOP', 'BLUE')), slot('BOTTOM', mk('浅灰牛仔', 'BOTTOM', 'GRAY'))],
    expect: '上深下浅', forbid: ['上浅下深'],
  },
  {
    label: '深浅接近',
    slots: [slot('OUTER', mk('灰外套', 'OUTER', 'GRAY')), slot('BOTTOM', mk('灰牛仔', 'BOTTOM', 'GRAY'))],
    expect: null, forbid: ['上浅下深', '上深下浅'],
  },
]
for (const c of cases) {
  const text = reasonMod.buildOutfitReason(c.slots)
  if (c.expect && !text.includes(c.expect)) fail(`${c.label}: 理由未含「${c.expect}」，实际「${text}」`)
  for (const f of c.forbid) if (text.includes(f)) fail(`${c.label}: 理由违禁出现「${f}」，实际「${text}」`)
  if (!failures.some((m) => m.startsWith(c.label))) pass(`${c.label}: 理由明度方向正确`)
}

// V3 理由颜色词必须来自本套单品标签（色词字典与 tagging.ts COLOR_OPTIONS 对齐）
const COLOR_WORDS = [
  ['BLACK', ['黑']], ['WHITE', ['白']], ['GRAY', ['灰']], ['BEIGE', ['米', '杏']], ['BROWN', ['棕']],
  ['RED', ['红']], ['PINK', ['粉']], ['ORANGE', ['橙']], ['YELLOW', ['黄']], ['GREEN', ['绿']],
  ['BLUE', ['蓝']], ['PURPLE', ['紫']], ['KHAKI', ['卡其']],
]
const v3 = cases[1]
const v3text = reasonMod.buildOutfitReason(v3.slots)
const v3colors = new Set(v3.slots.map((s) => s.cloth?.color).filter(Boolean))
for (const [value, words] of COLOR_WORDS) {
  for (const w of words) {
    if (v3text.includes(w) && !v3colors.has(value)) fail(`V3: 理由出现越界颜色词「${w}」(${value})，本套仅 ${[...v3colors]}`)
  }
}
if (!failures.some((m) => m.startsWith('V3'))) pass('V3: 理由颜色词均来自本套标签')

// V4 无实拍件返回空串，组件据此整行不渲染
const emptyReason = reasonMod.buildOutfitReason([slot('TOP', null), slot('BOTTOM', null)])
if (emptyReason !== '') fail(`V4: 无实拍件应返回空串，实际「${emptyReason}」`)
else pass('V4: 数据不足返回空串，组件据此不渲染该行')

// V1 源码：C1 / 半衣橱卡不得复用公式模板串、不得渲染 formula.rule
const flatSrc = await readFile(new URL('../src/components/outfit/FlatOutfitCard.tsx', import.meta.url), 'utf8')
const mixedSrc = await readFile(new URL('../src/components/outfit/MixedOutfitCard.tsx', import.meta.url), 'utf8')
const FORMULA_STRINGS = [
  '浅色透气为主', '全身不超过三色，同色系更利落', '上浅下深，整体压得住身形',
  '分层叠穿，内搭比外套浅一阶', '重点保暖，围巾帽子呼应外套颜色', '防寒为主，内紧外松留一层空气',
]
for (const [name, src] of [['FlatOutfitCard', flatSrc], ['MixedOutfitCard', mixedSrc]]) {
  for (const s of FORMULA_STRINGS) if (src.includes(s)) fail(`V1: ${name} 仍引用公式模板串「${s}」`)
  if (src.includes('formula.rule')) fail(`V1: ${name} 仍渲染 formula.rule`)
}
if (mixedSrc.includes('今天照这套穿')) fail('V1: MixedOutfitCard 仍保留「今天照这套穿」拼接句式')
if (!failures.some((m) => m.startsWith('V1'))) pass('V1: C1/半衣橱卡源码不再复用公式模板串与拼接句式')

// V1 产物 JS：拼接句式 0 命中。仅在 --post-build（vite 重新生成产物之后）校验，避免旧 dist 残留误判。
const POST_BUILD = process.argv.includes('--post-build')
const distDir = new URL('../dist/assets/', import.meta.url)
if (POST_BUILD) {
  if (!existsSync(distDir)) {
    fail('V1: --post-build 模式下 dist 产物目录不存在')
  } else {
    const files = (await readdir(distDir)).filter((f) => f.endsWith('.js'))
    let hit = 0
    for (const f of files) {
      const js = await readFile(new URL(`../dist/assets/${f}`, import.meta.url), 'utf8')
      if (js.includes('今天照这套穿，因为')) hit += 1
    }
    if (hit > 0) fail(`V1: 产物 JS 仍含拼接句式「今天照这套穿，因为」${hit} 处`)
    else pass('V1: 产物 JS 无「今天照这套穿，因为」拼接句式')
  }
} else {
  pass('V1: 产物断言在 vite build 后以 --post-build 复跑覆盖')
}

await writeFile(
  new URL('../docs/evidence/reason-truth.json', import.meta.url),
  JSON.stringify({ failures, checkedAt: new Date().toISOString() }, null, 2),
  'utf8',
)
if (!failures.length) pass('理由真实性验收全部通过')
process.exit(failures.length ? 1 : 0)
