#!/usr/bin/env node
/**
 * 批五 v1 离线入库加工（不联网、不调生图 API、不读 Key）。
 *
 * 输入：用户/小爱按 anchor-v1.0 生成的整图（允许 jpg/png/webp，方图，短边 >=1024）
 * 工序：预检 → 左上水印白底覆盖校验 → 512 无损 PNG（palette=false）→ SHA-256 → manifest
 * 输出：只写 staging 目录，不写 public/；审后由发布步骤搬入。
 *
 * 用法：
 *   node scripts/ingest-outfits.mjs --input incoming/default6 --out incoming/processed6 --set 6
 *   node scripts/ingest-outfits.mjs --input incoming/all30 --out incoming/processed30 --set 30
 *
 * 红线：
 * - 水印只允许纯白底覆盖；人物/服装压到水印区一律拒绝，不修补。
 * - 体积目标 300KB；只做无损 PNG（不 palette、不 JPEG），超限单列拒绝，不偷偷量化。
 * - 只缩放，不裁切/平移/拼图层。
 */

import sharp from 'sharp'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, readdir, rename, writeFile } from 'node:fs/promises'
import { basename, extname, join, resolve } from 'node:path'
import { ALL_FILES, DEFAULT_FILES } from './outfit-selection.mjs'

const MAX_BYTES = 300 * 1024
const MIN_EDGE = 1024
const NON_WHITE = 210
/** 水印 ROI（相对原图比例；取 6 张样图左上角「超级小爱 AI 生成」水印并集 + 余量） */
const WATERMARK_ROI = { x: 0, y: 0, w: 0.38, h: 0.1 }
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp'])

const SPEC = {
  width: 512,
  height: 512,
  format: 'png',
  lossless: true,
  maxBytes: MAX_BYTES,
  background: '#FFFFFF',
}

function usage() {
  return [
    '用法：node scripts/ingest-outfits.mjs --input <dir> --out <dir> [--set 6|30] [--manifest <file>] [--report <file>] [--anchor-sha <sha>]',
    '',
    '  --input       交付原图目录（jpg/png/webp，方图，短边 >=1024）',
    '  --out         staging 输出目录（只写这里，不写 public/）',
    '  --set         6=默认档，30=默认+场景（默认 6）',
    '  --manifest    manifest 输出路径（默认 <out>/manifest.json）',
    '  --report      加工报告路径（默认 <out>/ingest-report.json）',
    '  --anchor-sha  附录 A 锚点 prompt 的 SHA-256（记录来源）',
    '  --anchor-id   锚点版本（默认 anchor-v1.1；首轮基线参考可用 anchor-v1.0-reference）',
    '  --help        显示帮助',
  ].join('\n')
}

function parseArgs(argv) {
  const opts = { input: '', out: '', set: 6, manifest: '', report: '', anchorSha: '', anchorId: 'anchor-v1.1', help: false }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--input') opts.input = argv[++i]
    else if (arg === '--out') opts.out = argv[++i]
    else if (arg === '--set') opts.set = Number(argv[++i])
    else if (arg === '--manifest') opts.manifest = argv[++i]
    else if (arg === '--report') opts.report = argv[++i]
    else if (arg === '--anchor-sha') opts.anchorSha = argv[++i]
    else if (arg === '--anchor-id') opts.anchorId = argv[++i]
    else throw new Error(`未知参数：${arg}`)
  }
  return opts
}

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function splitName(file) {
  const parts = file.replace(/\.png$/, '').split('-')
  if (parts.length === 1) return { band: parts[0], scene: null }
  return { band: parts[1], scene: parts[0] }
}

/** 在 input 目录里按 basename 找交付文件（允许 jpg/png/webp；同 basename 多个扩展名视为冲突） */
async function locateInputs(inputDir, expected) {
  const entries = await readdir(inputDir, { withFileTypes: true })
  const byBase = new Map()
  const extras = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    const ext = extname(entry.name).toLowerCase()
    if (!IMAGE_EXTS.has(ext)) continue
    const base = entry.name.slice(0, -extname(entry.name).length)
    if (byBase.has(base)) throw new Error(`同名多扩展名：${base}`)
    byBase.set(base, entry.name)
    if (!expected.includes(`${base}.png`)) extras.push(entry.name)
  }
  const missing = expected.filter((name) => !byBase.has(name.replace(/\.png$/, '')))
  if (missing.length || extras.length) {
    throw new Error(`交付文件与 --set ${expected.length / 6 === 1 ? 6 : 30} 不一致；缺：${missing.join(', ') || '无'}；多：${extras.join(', ') || '无'}`)
  }
  return expected.map((name) => join(inputDir, byBase.get(name.replace(/\.png$/, ''))))
}

/**
 * 判断水印 ROI 是否压到人物/服装：只把「与 ROI 内暗像素连通的暗像素」当作主体侵入；
 * 不能只用 bbox（人物左臂 + 头发两点会把矩形撑进 ROI，造成误判）。
 * 返回 ROI 内暗像素数、连通域是否越出 ROI、ROI 内连通域像素数。
 */
function analyzeRoi(data, w, h, ch, roi) {
  const rx1 = Math.floor(w * roi.w)
  const ry1 = Math.floor(h * roi.h)
  const px = w * h
  const dark = new Uint8Array(px)
  let roiNonWhite = 0
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x
      const i = idx * ch
      if (data[i] < NON_WHITE || data[i + 1] < NON_WHITE || data[i + 2] < NON_WHITE) {
        dark[idx] = 1
        if (x < rx1 && y < ry1) roiNonWhite += 1
      }
    }
  }

  // 从 ROI 内所有暗像素出发做 4 邻域 BFS；越出 ROI 即人物/服装压到水印区
  const seen = new Uint8Array(px)
  const queue = []
  for (let y = 0; y < ry1; y += 1) {
    for (let x = 0; x < rx1; x += 1) {
      const idx = y * w + x
      if (dark[idx] && !seen[idx]) {
        seen[idx] = 1
        queue.push(idx)
      }
    }
  }
  let reachedOutside = false
  let insideCount = 0
  for (let head = 0; head < queue.length; head += 1) {
    const idx = queue[head]
    const x = idx % w
    const y = (idx / w) | 0
    if (x < rx1 && y < ry1) insideCount += 1
    else {
      reachedOutside = true
      break
    }
    for (const nxt of [idx - 1, idx + 1, idx - w, idx + w]) {
      if (nxt < 0 || nxt >= px || seen[nxt] || !dark[nxt]) continue
      const nx = nxt % w
      if (Math.abs(nx - x) > 1) continue
      seen[nxt] = 1
      queue.push(nxt)
    }
  }
  return { roiNonWhite, reachedOutside, insideCount }
}

async function processOne(file, expectedName) {
  const input = await readFile(file)
  const meta = await sharp(input).metadata()
  if (!['jpeg', 'png', 'webp'].includes(meta.format || '')) {
    throw new Error(`格式不支持：${meta.format}`)
  }
  if (!meta.width || !meta.height || meta.width !== meta.height) {
    throw new Error(`必须是方图：${meta.width}×${meta.height}`)
  }
  if (Math.min(meta.width, meta.height) < MIN_EDGE) {
    throw new Error(`短边需 >=${MIN_EDGE}：${meta.width}×${meta.height}`)
  }

  // 自动 EXIF 方向 + 白底 flatten；后续只基于 raw 处理
  const { data, info } = await sharp(input)
    .rotate()
    .flatten({ background: '#FFFFFF' })
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width: w, height: h, channels: ch } = info
  if (w !== h) throw new Error(`旋转后方图校验失败：${w}×${h}`)

  const roi = analyzeRoi(data, w, h, ch, WATERMARK_ROI)
  const rx1 = Math.floor(w * WATERMARK_ROI.w)
  const ry1 = Math.floor(h * WATERMARK_ROI.h)
  // 水印区与人物/服装连通，或 ROI 内出现远超水印面积的大连通块 → 退回重生
  if (roi.roiNonWhite > 0 && (roi.reachedOutside || roi.insideCount > 2000)) {
    throw new Error('水印区与人物/服装重叠，拒绝；请退回重生（不修补遮盖）')
  }

  let watermark = 'none'
  if (roi.roiNonWhite > 0) {
    watermark = 'removed'
    for (let y = 0; y < ry1; y += 1) {
      for (let x = 0; x < rx1; x += 1) {
        const i = (y * w + x) * ch
        data[i] = 255
        data[i + 1] = 255
        data[i + 2] = 255
      }
    }
    // 只有执行过白底覆盖才复检 ROI 纯白；无水印图保留原纸底纹理，不强行抹白
    for (let y = 0; y < ry1; y += 1) {
      for (let x = 0; x < rx1; x += 1) {
        const i = (y * w + x) * ch
        if (data[i] !== 255 || data[i + 1] !== 255 || data[i + 2] !== 255) {
          throw new Error('去水印后 ROI 非纯白，拒绝')
        }
      }
    }
  }

  const png = await sharp(Buffer.from(data), { raw: { width: w, height: h, channels: 3 } })
    .resize(SPEC.width, SPEC.height, { fit: 'fill', kernel: 'lanczos3' })
    .png({ compressionLevel: 9, palette: false, adaptiveFiltering: true })
    .toBuffer()
  if (png.length > MAX_BYTES) {
    throw new Error(`OVERSIZE：无损 PNG ${png.length}B > ${MAX_BYTES}B，需单独裁决（禁止量化/有损凑数）`)
  }
  const { band, scene } = splitName(expectedName)
  return {
    file: expectedName,
    band,
    scene,
    buffer: png,
    bytes: png.length,
    sha256: sha256(png),
    watermark,
    roiNonWhite: roi.roiNonWhite,
    source: basename(file),
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (opts.help) {
    console.log(usage())
    return
  }
  if (!opts.input || !opts.out) throw new Error('缺少 --input / --out')
  if (opts.set !== 6 && opts.set !== 30) throw new Error('--set 只支持 6 或 30')
  const inputDir = resolve(opts.input)
  const outDir = resolve(opts.out)
  const manifestPath = resolve(opts.manifest || join(outDir, 'manifest.json'))
  const reportPath = resolve(opts.report || join(outDir, 'ingest-report.json'))
  if (!existsSync(inputDir)) throw new Error(`input 不存在：${inputDir}`)

  const expected = opts.set === 6 ? DEFAULT_FILES : ALL_FILES
  const files = await locateInputs(inputDir, expected)
  const successes = []
  const failures = []
  for (let i = 0; i < files.length; i += 1) {
    try {
      const result = await processOne(files[i], expected[i])
      successes.push(result)
      console.log(`✓ ${result.file} ${result.bytes}B sha=${result.sha256.slice(0, 12)} watermark=${result.watermark}`)
    } catch (error) {
      failures.push({ file: expected[i], source: basename(files[i]), error: error.message })
      console.error(`✗ ${expected[i]} ${error.message}`)
    }
  }

  const report = {
    ok: failures.length === 0,
    set: opts.set,
    input: inputDir,
    out: outDir,
    processed: successes.map(({ buffer: _buffer, ...rest }) => rest),
    failures,
  }
  await mkdir(outDir, { recursive: true })
  await writeFile(reportPath, JSON.stringify(report, null, 2), 'utf8')

  if (failures.length) {
    console.error(`\n入库失败：${failures.length} 张未通过；未写 manifest。报告：${reportPath}`)
    process.exitCode = 1
    return
  }

  for (const item of successes) {
    await writeFile(join(outDir, item.file), item.buffer)
  }
  const manifest = {
    schemaVersion: 1,
    set: opts.set,
    anchor: {
      id: opts.anchorId,
      promptSha256: opts.anchorSha || null,
      source: 'docs/notes.md',
    },
    spec: SPEC,
    outfits: successes.map(({ buffer: _buffer, ...rest }) => rest),
  }
  const tmp = `${manifestPath}.tmp`
  await writeFile(tmp, JSON.stringify(manifest, null, 2), 'utf8')
  await rename(tmp, manifestPath)
  console.log(`\n入库完成：${successes.length} 张；manifest=${manifestPath}`)
}

main().catch((error) => {
  console.error(`[FATAL] ${error.message}`)
  process.exitCode = 1
})
