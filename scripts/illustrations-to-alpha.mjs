/**
 * 构建期插画去底 + 压缩脚本（纯本地 Node，不触运行时红线）。
 *
 * 口径：
 * - 输入 `scripts/illustrations/raw/*.jpg`（白底水彩单品，自有资产）；
 * - 从图像四边泛洪连通的近白背景，置 alpha=0；被描边包围的衣物内部白色保留；
 * - 缩放到最长边 512，输出真实 alpha 的 PNG 到 `public/illustrations/<name>.png`；
 * - 同时写 `public/illustrations/manifest.json`，列出已就位资产名，供前端映射校验。
 *
 * 运行时不调 AI、不联网；本脚本只在构建/入库前跑一次：`node scripts/illustrations-to-alpha.mjs`。
 */
import sharp from 'sharp'
import { readdir, mkdir, writeFile, rm } from 'node:fs/promises'
import { join, basename, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const RAW_DIR = join(__dirname, 'illustrations', 'raw')
const OUT_DIR = join(__dirname, '..', 'public', 'illustrations')
const MAX_EDGE = 512

/** 近白 / 米白背景判定：高亮度 + 低饱和 */
function isBackground(r, g, b) {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return r >= 226 && g >= 223 && b >= 216 && max - min <= 20
}

async function processOne(srcPath, name) {
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })

  const w = info.width
  const h = info.height
  const ch = info.channels
  const px = w * h
  const visited = new Uint8Array(px)
  const queue = new Int32Array(px)
  let qHead = 0
  let qTail = 0

  const push = (idx) => {
    if (idx < 0 || idx >= px || visited[idx]) return
    visited[idx] = 1
    queue[qTail++] = idx
  }

  // 四边背景像素入队
  for (let x = 0; x < w; x += 1) {
    push(x) // top
    push((h - 1) * w + x) // bottom
  }
  for (let y = 0; y < h; y += 1) {
    push(y * w) // left
    push(y * w + (w - 1)) // right
  }

  while (qHead < qTail) {
    const idx = queue[qHead++]
    const i = idx * ch
    if (!isBackground(data[i], data[i + 1], data[i + 2])) continue
    data[i + 3] = 0 // 背景透明
    const x = idx % w
    const y = (idx / w) | 0
    if (x > 0) push(idx - 1)
    if (x < w - 1) push(idx + 1)
    if (y > 0) push(idx - w)
    if (y < h - 1) push(idx + w)
  }

  await sharp(data, { raw: { width: w, height: h, channels: ch } })
    .png({ compressionLevel: 9, palette: true })
    .toFile(join(OUT_DIR, `${name}.png`))

  return name
}

async function main() {
  await rm(OUT_DIR, { recursive: true, force: true })
  await mkdir(OUT_DIR, { recursive: true })

  const files = (await readdir(RAW_DIR)).filter((f) => /\.(jpe?g|png)$/i.test(f))
  const names = []
  for (const file of files) {
    const name = basename(file, extname(file))
    await processOne(join(RAW_DIR, file), name)
    names.push(name)
    console.log(`✓ ${name}.png`)
  }

  await writeFile(join(OUT_DIR, 'manifest.json'), JSON.stringify({ assets: names.sort() }, null, 2))
  console.log(`\n共 ${names.length} 件，已写入 ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
