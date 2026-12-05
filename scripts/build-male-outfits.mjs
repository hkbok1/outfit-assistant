/**
 * 男性整套穿搭立绘入库脚本（一次性/可复用）。
 *
 * 口径对齐女性 outfits 集：
 * - 输入 `scripts/illustrations/raw-male/*.jpg`（淡彩水彩线稿男装全身立绘，自有资产）；
 * - 缩放到 512×512，输出 PNG（palette、lossless）到 `public/illustrations/outfits-male/`；
 * - 写 `manifest.json`：文件名 / 温度档 / 场景 / 字节数 / SHA-256 / 非白像素数，供构建期校验。
 *
 * 命名：`<BAND>.jpg` 默认档；`<SCENE>-<BAND>.jpg` 场景图（SCENE ∈ COMMUTE/DATE/INTERVIEW/SPORT）。
 * 运行时不调 AI、不联网；本脚本只在素材入库前跑一次。
 */
import sharp from 'sharp'
import { readdir, mkdir, writeFile, readFile } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RAW_DIR = join(__dirname, 'illustrations', 'raw-male')
const OUT_DIR = join(__dirname, '..', 'public', 'illustrations', 'outfits-male')
const MAX_EDGE = 512

const BANDS = ['HOT', 'WARM', 'MILD', 'COOL', 'CHILLY', 'FREEZING']
const SCENES = ['COMMUTE', 'DATE', 'INTERVIEW', 'SPORT']

/** 统计非白像素数（任一通道 <245），对齐女性 manifest 的 roiNonWhite 字段 */
async function countNonWhite(path) {
  const { data, info } = await sharp(path).raw().toBuffer({ resolveWithObject: true })
  const ch = info.channels
  let nonWhite = 0
  for (let i = 0; i < data.length; i += ch) {
    if (data[i] < 245 || data[i + 1] < 245 || data[i + 2] < 245) nonWhite += 1
  }
  return nonWhite
}

/** 解析文件名 → { band, scene }；非约定命名返回 null */
function parseStem(stem) {
  if (BANDS.includes(stem)) return { band: stem, scene: null }
  const idx = stem.lastIndexOf('-')
  if (idx < 0) return null
  const scene = stem.slice(0, idx)
  const band = stem.slice(idx + 1)
  if (!BANDS.includes(band) || !SCENES.includes(scene)) return null
  return { band, scene }
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true })
  const files = (await readdir(RAW_DIR)).filter((f) => /\.(jpe?g|png)$/i.test(f))
  const outfits = []

  for (const file of files) {
    const stem = basename(file, extname(file))
    const parsed = parseStem(stem)
    if (!parsed) continue
    const { band, scene } = parsed
    const src = join(RAW_DIR, file)
    const outFile = scene ? `${scene}-${band}.png` : `${band}.png`
    await sharp(src)
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .png({ compressionLevel: 9, palette: true })
      .toFile(join(OUT_DIR, outFile))

    const buf = await readFile(join(OUT_DIR, outFile))
    const sha256 = createHash('sha256').update(buf).digest('hex')
    const roiNonWhite = await countNonWhite(src)
    outfits.push({
      file: outFile,
      band,
      scene,
      bytes: buf.length,
      sha256,
      watermark: 'removed',
      roiNonWhite,
      source: file,
    })
    console.log(`✓ ${outFile}  ${(buf.length / 1024).toFixed(1)}KB  非白 ${roiNonWhite}`)
  }

  const bandOrder = (x) => BANDS.indexOf(x.band)
  outfits.sort((a, b) => {
    if ((a.scene ?? '') !== (b.scene ?? '')) return (a.scene ?? '').localeCompare(b.scene ?? '')
    return bandOrder(a) - bandOrder(b)
  })

  const manifest = {
    schemaVersion: 1,
    set: outfits.length,
    anchor: { id: 'anchor-male-v1', promptSha256: null, source: 'docs/notes.md' },
    spec: {
      width: MAX_EDGE,
      height: MAX_EDGE,
      format: 'png',
      lossless: true,
      maxBytes: 307200,
      background: '#FFFFFF',
    },
    outfits,
  }
  await writeFile(join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2))
  console.log(`\n共 ${outfits.length} 张男性整套立绘，已写入 ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
