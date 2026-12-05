#!/usr/bin/env node
/**
 * A/B 视觉回归（真实代理 + 真实 VISION_SYSTEM_PROMPT）：
 * A: dress-floral 3 次各 1 条；mannequin 素体 → 空数组不报错。
 * B: 一体衣 5 张→5 条；多件 3 张→真实件数；非衣物 5 张→0 条、无报错。
 * 说明：此脚本走真实模型，不接入 npm run build（避免 CI 外网/模型波动）；本地/发布前手动跑。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { createServer } from 'vite'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../', import.meta.url))
const PROXY = 'https://outfit-proxy-efcmerkyvb.cn-hangzhou.fcapp.run/vision'
const INTERVAL_MS = 6500
const require = createRequire(`${ROOT}/package.json`)
const sharp = require('sharp')

const server = await createServer({ root: ROOT, server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' })
let prompt
try {
  const mod = await server.ssrLoadModule('/src/lib/vision.ts')
  prompt = mod.VISION_SYSTEM_PROMPT
} finally {
  await server.close()
}

async function call(file, label) {
  const buf = await readFile(file)
  const image = await sharp(buf)
    .flatten({ background: '#FFFFFF' })
    .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 85 })
    .toBuffer()
  const started = Date.now()
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const res = await fetch(PROXY, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://hkb-outfit.surge.sh',
        'x-vision-trace': `groups-${label}-${Date.now()}`,
      },
      body: JSON.stringify({
        model: 'deepseek-flash',
        messages: [
          { role: 'system', content: prompt },
          { role: 'user', content: [
            { type: 'text', text: '请识别这张衣物照片，按要求只返回 JSON。' },
            { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } },
          ]},
        ],
        temperature: 0.2,
        max_tokens: 1200,
        thinking: { type: 'disabled' },
      }),
    })
    const text = await res.text()
    if (res.status === 429 && attempt < 2) {
      await new Promise((r) => setTimeout(r, 60_000))
      continue
    }
    let parsed = null
    try {
      const data = JSON.parse(text)
      const content = data?.choices?.[0]?.message?.content ?? ''
      const s = content.indexOf('{'), e = content.lastIndexOf('}')
      parsed = s >= 0 && e > s ? JSON.parse(content.slice(s, e + 1)) : null
    } catch {}
    return {
      label,
      status: res.status,
      ms: Date.now() - started,
      count: Array.isArray(parsed?.garments) ? parsed.garments.length : null,
      garments: parsed?.garments ?? null,
      error: parsed ? null : text.slice(0, 200),
    }
  }
}

const results = []
let lastCallAt = 0
const add = async (file, label) => {
  const wait = lastCallAt + INTERVAL_MS - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  lastCallAt = Date.now()
  const row = await call(file, label)
  results.push(row)
  console.log(label, row.status, row.count, row.error ?? '')
  return row
}

// A/B 组①：一体衣 5 张（dress-floral 复制 5 份；前 3 次即 A 的 3 次）
const dress = `${ROOT}/public/illustrations/dress-floral.png`
const onePiece = []
for (let i = 0; i < 5; i += 1) onePiece.push(await add(dress, `one-piece-${i + 1}`))
const dressA = onePiece.slice(0, 3)
const dressAOk = dressA.every((x) => x.status === 200 && x.count === 1)
const onePieceOk = onePiece.every((x) => x.status === 200 && x.count === 1)

// A：mannequin 素体 → 空数组不报错（单独 1 次 + B 组 5 次）
const mannequin = `${ROOT}/public/illustrations/mannequin-base-female.png`
const mannequinA = await add(mannequin, 'mannequin-a')
const mannequinEmptyOk = mannequinA.status === 200 && mannequinA.count === 0

// B 组②：多件同框 3 张，真实件数 3/4/6（已按原图人工核对）
const multiSpec = [
  ['HOT.png', 3],
  ['COMMUTE-WARM.png', 4],
  ['FREEZING.png', 6],
]
const multi = []
for (const [name, expected] of multiSpec) {
  const row = await add(`${ROOT}/public/illustrations/outfits/${name}`, `multi-${name}`)
  multi.push({ ...row, expected, ok: row.status === 200 && row.count === expected })
}
const multiOk = multi.every((x) => x.ok)

// B 组③：非衣物 5 张（mannequin 复制 5 份；含前面 mannequin-a）
const nongarment = [mannequinA]
for (let i = 0; i < 4; i += 1) nongarment.push(await add(mannequin, `non-garment-${i + 1}`))
const nonGarmentOk = nongarment.every((x) => x.status === 200 && x.count === 0)

const evidence = {
  generatedAt: new Date().toISOString(),
  promptHasOnePieceRule: prompt.includes('一体衣计 1 件'),
  promptHasMannequinRule: prompt.includes('人台素体'),
  assets: {
    onePiece: 'public/illustrations/dress-floral.png ×5（实际资产清单；前 3 次即 A 回归）',
    multi: ['public/illustrations/outfits/HOT.png（3件）', 'public/illustrations/outfits/COMMUTE-WARM.png（4件）', 'public/illustrations/outfits/FREEZING.png（6件）'],
    nonGarment: 'public/illustrations/mannequin-base-female.png ×5',
  },
  A: { dress3: dressAOk, dressCounts: dressA.map((x) => x.count), mannequinEmpty: mannequinEmptyOk, mannequinCount: mannequinA.count },
  B: { onePiece5: onePieceOk, onePieceCounts: onePiece.map((x) => x.count), multiOk, multi: multi.map(({ label, count, expected, ok }) => ({ label, count, expected, ok })), nonGarment5: nonGarmentOk, nonGarmentCounts: nongarment.map((x) => x.count) },
  results,
}
const out = `${ROOT}/docs/evidence/vision-groups.json`
await writeFile(out, JSON.stringify(evidence, null, 2), 'utf8')
console.log('SUMMARY', JSON.stringify({ A: evidence.A, B: evidence.B }, null, 2))
console.log('wrote', out)
if (!dressAOk || !mannequinEmptyOk || !onePieceOk || !multiOk || !nonGarmentOk) process.exit(1)
