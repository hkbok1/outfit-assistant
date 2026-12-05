#!/usr/bin/env node
/**
 * 男性整套穿搭立绘构建期校验：存在性 + 512×512 + ≤300KB + SHA-256/bytes 与 manifest 一致。
 *
 * 与女性 outfits 集口径对齐，但清单、anchor 独立：
 * - 目录：public/illustrations/outfits-male/
 * - manifest：outfits-male/manifest.json（anchor.id = anchor-male-v1）
 * - 清单：6 张默认档 + 24 张场景图（COMMUTE/DATE/INTERVIEW/SPORT × 6 档）。
 *
 * 只做本地静态校验，不联网、不调生图、不读 Key。
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const BANDS = ['HOT', 'WARM', 'MILD', 'COOL', 'CHILLY', 'FREEZING']
const SCENES = ['COMMUTE', 'DATE', 'INTERVIEW', 'SPORT']
const EXPECTED = [
  ...BANDS.map((b) => `${b}.png`),
  ...SCENES.flatMap((s) => BANDS.map((b) => `${s}-${b}.png`)),
]

const failures = []
const pass = (msg) => console.log(`[PASS] ${msg}`)
const fail = (msg) => {
  failures.push(msg)
  console.error(`[FAIL] ${msg}`)
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function main() {
  const root = resolve(process.cwd())
  const outfitsDir = join(root, 'public/illustrations/outfits-male')
  const manifestPath = join(outfitsDir, 'manifest.json')

  if (!existsSync(manifestPath)) {
    fail(`缺少男性整套图 manifest：${manifestPath}`)
    process.exit(1)
  }

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const spec = manifest.spec || {}
  if (spec.width !== 512 || spec.height !== 512) fail(`spec 尺寸必须 512×512，实际 ${spec.width}×${spec.height}`)
  if (spec.format !== 'png') fail(`spec.format 必须 png，实际 ${spec.format}`)
  if (spec.lossless !== true) fail('spec.lossless 必须为 true')
  if (!spec.maxBytes || spec.maxBytes > 300 * 1024) fail('spec.maxBytes 必须 ≤300KB')
  if (!manifest.anchor || manifest.anchor.id !== 'anchor-male-v1') fail('manifest.anchor.id 必须是 anchor-male-v1')

  const outfits = Array.isArray(manifest.outfits) ? manifest.outfits : []
  const names = outfits.map((item) => item.file)
  if (names.length !== EXPECTED.length) fail(`manifest 条目数 ${names.length} ≠ 期望 ${EXPECTED.length}`)
  const dup = names.filter((name, i) => names.indexOf(name) !== i)
  if (dup.length) fail(`manifest 重复文件：${[...new Set(dup)].join(', ')}`)
  const missing = EXPECTED.filter((name) => !names.includes(name))
  const extra = names.filter((name) => !EXPECTED.includes(name))
  if (missing.length) fail(`manifest 缺文件：${missing.join(', ')}`)
  if (extra.length) fail(`manifest 多文件：${extra.join(', ')}`)

  const filesOnDisk = (await readdir(outfitsDir)).filter((n) => n.toLowerCase().endsWith('.png'))
  const unexpected = filesOnDisk.filter((n) => !names.includes(n))
  if (unexpected.length) fail(`目录内有多余 PNG：${unexpected.join(', ')}`)

  let checked = 0
  for (const item of outfits) {
    if (!item || !EXPECTED.includes(item.file)) continue
    const file = join(outfitsDir, item.file)
    if (!existsSync(file)) {
      fail(`整套图缺失：${item.file}`)
      continue
    }
    const buf = await readFile(file)
    const info = await sharp(buf).metadata()
    if (info.width !== 512 || info.height !== 512) fail(`${item.file} 尺寸 ${info.width}×${info.height} ≠ 512×512`)
    if (buf.length > (spec.maxBytes || 300 * 1024)) fail(`${item.file} ${buf.length}B 超过 ${spec.maxBytes}B`)
    if (sha256(buf) !== item.sha256) fail(`${item.file} SHA-256 与 manifest 不一致`)
    if (typeof item.bytes === 'number' && item.bytes !== buf.length) fail(`${item.file} bytes 与 manifest 不一致`)
    checked += 1
  }

  if (failures.length === 0) pass(`男性整套图 ${checked}/${EXPECTED.length} 张：存在、512×512、≤300KB、SHA-256 一致`)
  else console.error(`\n校验失败：${failures.length} 项`)
  process.exit(failures.length ? 1 : 0)
}

main().catch((error) => {
  console.error(`[FATAL] ${error.message}`)
  process.exit(1)
})
