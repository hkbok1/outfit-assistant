/**
 * 构建期整套搭配合成脚本（纯本地 Node，不触运行时红线）。
 *
 * 口径：
 * - 读 `public/illustrations/` 已去底的单品透明 PNG + 5 头身素体底图；
 * - 按温度档公式把单品图层叠进 512 系槽位框（水平居中；上衣/下装/外套顶对齐肩腰，鞋底对齐脚底，配饰按项链领口 / 包胯侧分流）；
 * - 输出两套静态 PNG：
 *   · 默认档 `outfits/<BAND>.png`（无场景回落图）；
 *   · 场景图 `outfits/<SCENE>-<BAND>.png`（4 场景 × 6 档 = 24 张）；
 * - 运行时人偶视图 / 分享图优先场景图，缺失回落默认档图；本脚本不调 AI、不联网、不生成新图。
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

/** 512 系槽位框（与 MannequinView / share-card 对齐；按素体行投影重校：肩线 y140、腰 y246、脚底 y486） */
const SLOT_BOX = {
  TOP: { x: 190, y: 127, w: 132, h: 110, anchor: 'top' },
  BOTTOM: { x: 206, y: 246, w: 100, h: 186, anchor: 'top' },
  OUTER: { x: 176, y: 128, w: 160, h: 162, anchor: 'top' },
  SHOES: { x: 198, y: 432, w: 116, h: 54, anchor: 'bottom' },
  ACCESSORY_NECKLACE: { x: 216, y: 152, w: 80, h: 76, anchor: 'top' },
  ACCESSORY_BAG: { x: 262, y: 300, w: 120, h: 88, anchor: 'bottom' },
}

const ORDER = ['BOTTOM', 'TOP', 'OUTER', 'ACCESSORY', 'SHOES']

/**
 * 素体肩线（512 系）。上装/外套不再共用 SLOT_BOX.y：
 * 各素材裁切后「肩缝到画布顶部」占自身高度比例不同，统一把肩缝对齐到这条线。
 * 这是逐素材归一，不是全局 y；新增 TOP/OUTER 资产必须登记比例，否则 build 直接报错。
 */
const SHOULDER_Y = 140

/** 逐素材宽度补偿：衬衫/毛衣肩宽需覆盖素体肩点，白 T 维持原比例 */
const ASSET_SCALE = {
  'shirt-chambray': 1.14,
  'knit-sweater': 1.12,
}

/** 逐素材肩缝比例（肩缝 y / 裁切后素材高），按 512 素材目测 + 渲染回归校准 */
const ASSET_SHOULDER_RATIO = {
  'top-tee-white-cropped': 0.15,
  'shirt-chambray': 0.22,
  'knit-sweater': 0.2,
  'knit-cardigan': 0.28,
  'jacket-olive': 0.22,
  'jacket-padded': 0.25,
  'down-light': 0.28,
  'outer-tweed-beige': 0.2,
  'trench-beige': 0.2,
}

/** 配饰按资产名分流：包挂胯侧，项链落领口 */
function accessoryBox(asset) {
  return asset.includes('bag') ? SLOT_BOX.ACCESSORY_BAG : SLOT_BOX.ACCESSORY_NECKLACE
}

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

/** 场景 → 档 → 槽位覆盖单品；未覆盖的槽回落到默认 BAND_MAP。空字符串表示该槽位不出件。
 *  选品差异硬要求：同档 5 套（默认 + 四场景）两两不同；INTERVIEW 正装向（衬衫 / 西裤 / 正装鞋，
 *  禁运动鞋 / 凉鞋 / 短裤），COMMUTE 可保留休闲鞋与牛仔，二者同档至少 1 槽不同单品。 */
const SCENE_BAND_MAP = {
  COMMUTE: {
    HOT: { TOP: 'shirt-chambray', BOTTOM: 'bottom-jeans-wide-blue', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    WARM: { TOP: 'shirt-chambray', BOTTOM: 'bottom-jeans-wide-blue', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    MILD: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'knit-cardigan', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    COOL: { TOP: 'knit-sweater', BOTTOM: 'bottom-jeans-wide-blue', OUTER: 'jacket-olive', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    CHILLY: { TOP: 'knit-sweater', BOTTOM: 'bottom-jeans-wide-blue', OUTER: 'jacket-padded', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
    FREEZING: { TOP: 'knit-sweater', BOTTOM: 'bottom-jeans-wide-blue', OUTER: 'down-light', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
  },
  INTERVIEW: {
    HOT: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-bag-white-chain' },
    WARM: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-bag-white-chain' },
    MILD: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'outer-tweed-beige', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    COOL: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'outer-tweed-beige', SHOES: 'loafers-casual', ACCESSORY: 'accessory-bag-white-chain' },
    CHILLY: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'outer-tweed-beige', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
    FREEZING: { TOP: 'shirt-chambray', BOTTOM: 'pants-straight', OUTER: 'down-light', SHOES: 'boots-ankle', ACCESSORY: 'accessory-bag-white-chain' },
  },
  DATE: {
    HOT: { TOP: 'top-tee-white-cropped', BOTTOM: 'skirt-pleated', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    WARM: { TOP: 'top-tee-white-cropped', BOTTOM: 'skirt-pleated', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    MILD: { TOP: 'shirt-chambray', BOTTOM: 'skirt-pleated', OUTER: 'knit-cardigan', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    COOL: { TOP: 'knit-sweater', BOTTOM: 'skirt-pleated', OUTER: 'outer-tweed-beige', SHOES: 'shoes-flats-white', ACCESSORY: 'accessory-necklace-gold' },
    CHILLY: { TOP: 'knit-sweater', BOTTOM: 'skirt-pleated', OUTER: 'jacket-padded', SHOES: 'boots-ankle', ACCESSORY: 'accessory-necklace-gold' },
    FREEZING: { TOP: 'knit-sweater', BOTTOM: 'skirt-pleated', OUTER: 'down-light', SHOES: 'boots-ankle', ACCESSORY: 'accessory-necklace-gold' },
  },
  SPORT: {
    HOT: { TOP: 'top-tee-white-cropped', BOTTOM: 'shorts-cotton', SHOES: 'sneakers-white', ACCESSORY: '' },
    WARM: { TOP: 'top-tee-white-cropped', BOTTOM: 'shorts-cotton', SHOES: 'sneakers-white', ACCESSORY: '' },
    MILD: { TOP: 'top-tee-white-cropped', BOTTOM: 'shorts-khaki', OUTER: 'knit-cardigan', SHOES: 'sneakers-white' },
    COOL: { TOP: 'knit-sweater', BOTTOM: 'pants-straight', OUTER: 'jacket-olive', SHOES: 'sneakers-white' },
    CHILLY: { TOP: 'knit-sweater', BOTTOM: 'pants-straight', OUTER: 'jacket-padded', SHOES: 'sneakers-white' },
    FREEZING: { TOP: 'knit-sweater', BOTTOM: 'pants-straight', OUTER: 'down-light', SHOES: 'sneakers-white' },
  },
}

/** 场景合规红线：面试禁运动鞋 / 凉鞋 / 短裤；运动必须运动鞋 */
const SCENE_RULES = {
  INTERVIEW: { deny: ['sneakers-white', 'sandals', 'shorts-cotton', 'shorts-khaki'] },
  SPORT: { requireShoes: 'sneakers-white' },
}

/** 合并默认档与场景覆盖；覆盖值为空串表示该槽不出件 */
function resolveSlots(band, sceneKey) {
  const base = { ...BAND_MAP[band] }
  if (!sceneKey) return base
  const overlay = SCENE_BAND_MAP[sceneKey]?.[band] ?? {}
  for (const [slot, asset] of Object.entries(overlay)) {
    if (asset === '') delete base[slot]
    else base[slot] = asset
  }
  return base
}

/** 裁到实体主体包围盒（sharp 原生 trim 透明边，避免手工 raw 拷贝通道错乱）；返回 buffer 与宽高 */
async function cropToBody(path) {
  const { data, info } = await sharp(path)
    .ensureAlpha()
    .trim({ threshold: 10 })
    .png()
    .toBuffer({ resolveWithObject: true })
  return { buf: data, w: info.width, h: info.height }
}

/** 单品等比 contain 进槽位框：水平居中；anchor=top 顶贴槽位顶线，anchor=bottom 底贴槽位底线 */
async function fit(asset, box, slot) {
  const path = join(SRC_DIR, `${asset}.png`)
  const { buf, w: bw, h: bh } = await cropToBody(path)
  const ratio = bw / bh
  const boxRatio = box.w / box.h
  let dw = box.w
  let dh = box.h
  if (ratio > boxRatio) dh = box.w / ratio
  else dw = box.h * ratio
  const assetScale = ASSET_SCALE[asset] ?? 1
  dw *= assetScale
  dh *= assetScale
  const out = await sharp(buf)
    .resize(Math.round(dw), Math.round(dh), { fit: 'fill', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer()
  const left = Math.round(box.x + (box.w - dw) / 2)

  const shoulderRatio = ASSET_SHOULDER_RATIO[asset]
  if ((slot === 'TOP' || slot === 'OUTER') && shoulderRatio === undefined) {
    throw new Error(`TOP/OUTER 素材 ${asset} 未登记 ASSET_SHOULDER_RATIO`)
  }
  // 上装/外套：以肩缝对齐素体肩线，忽略槽位 y；其余槽位保持原 anchor 逻辑
  const top = shoulderRatio !== undefined
    ? Math.round(SHOULDER_Y - shoulderRatio * dh)
    : box.anchor === 'bottom'
      ? Math.round(box.y + box.h - dh)
      : box.y
  return { input: out, left, top }
}

function slotBox(slot, asset) {
  if (slot === 'ACCESSORY') return accessoryBox(asset)
  return SLOT_BOX[slot]
}

async function compose(slots, outFile) {
  const man = await sharp(join(SRC_DIR, 'mannequin-base-female.png'))
    .resize(512, 512, { fit: 'contain', background: '#f7f3ea' })
    .png()
    .toBuffer()
  const layers = [{ input: man, left: 0, top: 0 }]

  for (const slot of ORDER) {
    const asset = slots[slot]
    if (!asset) continue
    layers.push(await fit(asset, slotBox(slot, asset), slot))
  }

  await sharp({
    create: { width: 512, height: 512, channels: 4, background: '#f7f3ea' },
  })
    .composite(layers)
    .png({ compressionLevel: 9, palette: true })
    .toFile(outFile)
}

function audit(sceneKey, band, slots) {
  const rule = SCENE_RULES[sceneKey]
  if (!rule) return
  const assets = Object.values(slots)
  if (rule.deny) {
    for (const bad of rule.deny) {
      if (assets.includes(bad)) throw new Error(`${sceneKey}/${band} 违规出现禁用单品 ${bad}`)
    }
  }
  if (rule.requireShoes && slots.SHOES !== rule.requireShoes) {
    throw new Error(`${sceneKey}/${band} 运动鞋缺失：${slots.SHOES ?? '无'}`)
  }
}

async function main() {
  await rm(OUT_DIR, { recursive: true, force: true })
  await mkdir(OUT_DIR, { recursive: true })
  const bands = Object.keys(BAND_MAP)

  for (const band of bands) {
    const slots = resolveSlots(band)
    await compose(slots, join(OUT_DIR, `${band}.png`))
    console.log(`✓ outfits/${band}.png`)
  }

  for (const sceneKey of Object.keys(SCENE_BAND_MAP)) {
    for (const band of bands) {
      const slots = resolveSlots(band, sceneKey)
      audit(sceneKey, band, slots)
      await compose(slots, join(OUT_DIR, `${sceneKey}-${band}.png`))
      console.log(`✓ outfits/${sceneKey}-${band}.png`)
    }
  }

  const files = (await readdir(OUT_DIR)).filter((f) => f.endsWith('.png'))
  console.log(`\n共 ${files.length} 张整套图（6 默认 + ${Object.keys(SCENE_BAND_MAP).length}×${bands.length} 场景），已写入 ${OUT_DIR}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(2)
})
