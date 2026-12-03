#!/usr/bin/env node
/**
 * 批五 v1 构建期校验：只做「存在性 + manifest 哈希」，不联网、不调生图、不读 Key。
 *
 * 检查：
 * 1) public/illustrations/manifest.json 的单品资产（数量以 manifest 实数为准，不写死 22/23）逐个存在；
 * 2) public/illustrations/outfits/manifest.json 的 6/30 张整套图：
 *    文件名集合、512×512 PNG、≤300KB、SHA-256 与 manifest 一致；
 * 3) 目录内无 manifest 之外的 outfits PNG。
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import sharp from 'sharp'
import { ALL_FILES, DEFAULT_FILES } from './outfit-selection.mjs'

const failures = []
const pass = (msg) => console.log(`[PASS] ${msg}`)
const fail = (msg) => {
  failures.push(msg)
  console.error(`[FAIL] ${msg}`)
}

function parseArgs(argv) {
  const opts = { root: process.cwd(), outfits: '', manifest: '', single: '' }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--root') opts.root = argv[++i]
    else if (arg === '--outfits') opts.outfits = argv[++i]
    else if (arg === '--manifest') opts.manifest = argv[++i]
    else if (arg === '--single') opts.single = argv[++i]
    else throw new Error(`未知参数：${arg}`)
  }
  return opts
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  const root = resolve(opts.root)
  const singlePath = resolve(opts.single || join(root, 'public/illustrations/manifest.json'))
  const outfitsDir = resolve(opts.outfits || join(root, 'public/illustrations/outfits'))
  const manifestPath = resolve(opts.manifest || join(outfitsDir, 'manifest.json'))

  if (!existsSync(singlePath)) {
    fail(`缺少单品 manifest：${singlePath}`)
  } else {
    const single = JSON.parse(await readFile(singlePath, 'utf8'))
    const assets = Array.isArray(single.assets) ? single.assets : []
    if (assets.length === 0) fail('单品 manifest.assets 为空')
    let missing = 0
    for (const asset of assets) {
      // 资产名可能带路径；统一以 public/illustrations 为根
      const file = join(root, 'public/illustrations', `${asset}.png`)
      if (!existsSync(file)) {
        missing += 1
        fail(`单品资产缺失：${asset}.png`)
      }
    }
    if (missing === 0) pass(`单品 manifest ${assets.length} 项全部存在（数量按 manifest 实数）`)
  }

  if (!existsSync(manifestPath)) {
    fail(`缺少整套图 manifest：${manifestPath}`)
    console.error('\n构建期校验失败')
    process.exit(1)
  }

  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
  const set = manifest.set
  if (set !== 6 && set !== 30) {
    fail(`manifest.set 必须是 6 或 30，实际 ${set}`)
    process.exit(1)
  }
  const expected = set === 6 ? DEFAULT_FILES : ALL_FILES
  const spec = manifest.spec || {}
  if (spec.width !== 512 || spec.height !== 512) fail(`spec 尺寸必须 512×512，实际 ${spec.width}×${spec.height}`)
  if (spec.format !== 'png') fail(`spec.format 必须 png，实际 ${spec.format}`)
  if (spec.lossless !== true) fail('spec.lossless 必须为 true（禁止 palette/有损压缩）')
  if (!spec.maxBytes || spec.maxBytes > 300 * 1024) fail('spec.maxBytes 必须 ≤300KB')
  if (!manifest.anchor || manifest.anchor.id !== 'anchor-v1.1') fail('manifest.anchor.id 必须是 anchor-v1.1')

  const outfits = Array.isArray(manifest.outfits) ? manifest.outfits : []
  const names = outfits.map((item) => item.file)
  if (names.length !== expected.length) fail(`manifest 条目数 ${names.length} ≠ 期望 ${expected.length}`)
  const dup = names.filter((name, index) => names.indexOf(name) !== index)
  if (dup.length) fail(`manifest 重复文件：${[...new Set(dup)].join(', ')}`)
  const missing = expected.filter((name) => !names.includes(name))
  const extra = names.filter((name) => !expected.includes(name))
  if (missing.length) fail(`manifest 缺文件：${missing.join(', ')}`)
  if (extra.length) fail(`manifest 多文件：${extra.join(', ')}`)

  const filesOnDisk = (await readdir(outfitsDir)).filter((name) => name.toLowerCase().endsWith('.png'))
  const unexpected = filesOnDisk.filter((name) => !names.includes(name))
  if (unexpected.length) fail(`目录内有多余 PNG：${unexpected.join(', ')}`)

  let checked = 0
  for (const item of outfits) {
    if (!item || !expected.includes(item.file)) continue
    const file = join(outfitsDir, item.file)
    if (!existsSync(file)) {
      fail(`整套图缺失：${item.file}`)
      continue
    }
    const buf = await readFile(file)
    const info = await sharp(buf).metadata()
    if (info.width !== 512 || info.height !== 512) fail(`${item.file} 尺寸 ${info.width}×${info.height} ≠ 512×512`)
    if (buf.length > (spec.maxBytes || 300 * 1024)) fail(`${item.file} ${buf.length}B 超过 ${spec.maxBytes}B`)
    const hash = sha256(buf)
    if (hash !== item.sha256) fail(`${item.file} SHA-256 与 manifest 不一致`)
    if (typeof item.bytes === 'number' && item.bytes !== buf.length) fail(`${item.file} bytes 与 manifest 不一致`)
    checked += 1
  }
  if (failures.length === 0) pass(`整套图 ${checked}/${expected.length} 张：存在、512×512、≤300KB、SHA-256 一致`)
  else console.error(`\n构建期校验失败：${failures.length} 项`)
  process.exit(failures.length ? 1 : 0)
}

main().catch((error) => {
  console.error(`[FATAL] ${error.message}`)
  process.exit(1)
})
