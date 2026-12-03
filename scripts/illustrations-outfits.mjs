/**
 * 构建期整套搭配合成脚本（纯本地 Node，不触运行时红线）。
 *
 * 口径：
 * - 读 `public/illustrations/` 已去底的单品透明 PNG + 5 头身素体底图；
 * - 按温度档公式把单品图层叠进 512 系槽位框（水平居中、顶边对齐槽位顶线）；
 * - 输出整套静态 PNG 到 `public/illustrations/outfits/<band>.png`，同单品压缩规格（palette / 9 级）；
 * - 运行时人偶视图默认加载这套静态图，「换一件试试」才走分层叠穿；本脚本不调 AI、不联网、不生成新图。
 *
 * 重跑：`node scripts/illustrations-outfits.mjs`。
 */
import sharp from 'sharp'
import { mkdir, rm, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { dirname } from 'node:path'

const __dirname = dirname(fileURLToPath(import.meta.url))
const SRC_DIR = join(__dirname, '..', 'public', 'illustrations')
const OUT_DIR = join(SRC_DIR, 'outfits')

/** 512 系槽位框（与 MannequinView / share-card 对齐） */
const SLOT_BOX = {
  TOP: { x: 192, y: 112, w: 128, h: 116 },
  BOTTOM: { x: 204, y: 214, w: 104, h: 242 },
  OUTER: { x: 182, y: 102, w: 148, h: 150 },
  SHOES: { x: 196, y: 446, w: 120, h: 46 },
  ACCESSORY: { x: 206, y: 96, w: 100, h: 150 },
}

const ORDER = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']

/** 各温度档槽位 → 单品资产名（不含扩展名）；与 src/lib/illustrations.ts 的 MAP 保持一致 */
const BAND_MAP = {
  HOT: {
    TOP: 'top-tee-white-cropped',
    BOTTOM: 'shorts-cotton',
    SHOES: 'sandals',
    ACCESSORY: 'accessory-necklace-gold',
  },
  WARM: {
    TOP: 'top-tee-white-cropped',
    BOTTOM: 'bottom-jeans-wide-blue',
    SHOES: 'sneakers-white',
    ACCESSORY: 'accessory-bag-white-chain',
  },
  MILD: {
    TOP: 'shirt-chambray',
    BOTTOM: 'pants-straight',
    OUTER: 'knit-cardigan',
    SHOES: 'loafers-casual',
  },
  COOL: {
    TOP: 'knit-sweater',
    BOTTOM: 'pants-straight',
    OUTER: 'jacket-olive',
    SHOES: 'loafers-casual',
  },
  CHILLY: {
    TOP: 'knit-sweater',
    BOTTOM: 'pants-straight',
    OUTER: 'jacket-padded',
    SHOES: 'boots-ankle',
    ACCESSORY: 'accessory-necklace-gold',
  },
  FREEZING: {
    TOP: 'knit-sweater',
    BOTTOM: 'pants-straight',
    OUTER: 'down-light',
    SHOES: 'boots-ankle',
    ACCESSORY: 'accessory-necklace-gold',
  },
}

/** 裁到高 alpha（>100）主体包围盒，排除浅纸纹残边；返回裁剪后 buffer 与宽高 */
async function cropToBody(path) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const w = info.width, h = info.height, ch = info.channels
  let minX = w, minY = h, maxX = 0, maxY = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * ch
      if (data[i + 3] > 100) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX === 0) return { buf: await sharp(path).png().toBuffer(), w, h }
  const cw = maxX - minX + 1, chh = maxY - minY + 1
  const out = Buffer.alloc(cw * chh * ch)
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      const si = (y * w + x) * ch
      const di = ((y - minY) * cw + (x - minX)) * ch
      out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = data[si + 3]
    }
  }
  const buf = await sharp(out, { raw: { width: cw, height: chh, channels: ch } }).png().toBuffer()
  return { buf, w: cw, h: chh }
}

/** 单品等比 contain 进槽位框：水平居中、顶边贴槽位顶线，返回 composite 落点 */
async function fit(asset, box) {
  const path = join(SRC_DIR, `${asset}.png`)
  const { buf, w: bw, h: bh } = await cropToBody(path)
  const ratio = bw / bh
  const boxRatio = box.w / box.h
  let dw = box.w
  let dh = box.h
  if (ratio > boxRatio) dh = box.w / ratio
  else dw = box.h * ratio
  const out = await sharp(buf)
    .resize(Math.round(dw), Math.round(dh), { fit: 'fill', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  return {
    input: out,
    left: Math.round(box.x + (box.w - dw) / 2),
    top: box.y,
  }
}

async function composeBand(band) {
  const man = await sharp(join(SRC_DIR, 'mannequin-base-female.png'))
    .resize(512, 512, { fit: 'contain', background: '#f7f3ea' })
    .png()
    .toBuffer()
  const layers = [{ input: man, left: 0, top: 0 }]

  for (const slot of ORDER) {
    const asset = BAND_MAP[band][slot]
    if (!asset) continue
    layers.push(await fit(asset, SLOT_BOX[slot]))
  }

  await sharp({
    create: { width: 512, height: 512, channels: 4, background: '#f7f3ea' },
  })
    .composite(layers)
    .png({ compressionLevel: 9, palette: true })
    .toFile(join(OUT_DIR, `${band}.png`))
  console.log(`✓ outfits/${band}.png`)
}

async function main() {
  await rm(OUT_DIR, { recursive: true, force: true })
  await mkdir(OUT_DIR, { recursive: true })
  for (const band of Object.keys(BAND_MAP)) await composeBand(band)
  const files = (await readdir(OUT_DIR)).filter((f) => f.endsWith('.png'))
  console.log(`\n共 ${files.length} 张整套图，已写入 ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(2)
})
