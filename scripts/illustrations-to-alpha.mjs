/**
 * 构建期插画去底 + 压缩脚本（纯本地 Node，不触运行时红线）。
 *
 * 口径：
 * - 输入 `scripts/illustrations/raw/*.jpg`（白底水彩单品 / 米白纸底素体，自有资产）；
 * - 单品：从四边泛洪连通的中性高白背景置 alpha=0；被描边包围的衣物内部保留；
 * - 素体（`mannequin-*`）：保留米白纸底不抠透明，仅把偏淡的褐色描边压深一档；
 * - 去底后做内部孔洞校验：被衣物包围、不连通边缘的透明块占包围盒比例超阈值，判泄漏回人工；
 * - 缩放到最长边 512，输出 PNG 到 `public/illustrations/<name>.png`；
 * - 写 `manifest.json`：资产名 + 每件透明占比 / 最大内部孔洞占比，供目检复核。
 *
 * 运行时不调 AI、不联网；本脚本只在构建/入库前跑一次：`node scripts/illustrations-to-alpha.mjs`。
 * 注意：叠图测试必须用本脚本输出的 manifest 入库件，不能用 raw 白底原图（否则测不到去底泄漏）。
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

/** 内部孔洞（被衣物围住、与边缘不连通的透明块）占包围盒比例上限，超此判泄漏回人工 */
const HOLE_RATIO_LIMIT = 0.08

/** 实体判定 alpha 阈值：高于此才算衣物实体；以下作纸纹残边清透明 */
const ALPHA_SOLID = 80

/** 实体连通域小于该面积（画布占比）视为孤立残片清掉；鞋带 / 链条与主体连通，不会被误删 */
const DENoise_RATIO = 0.004

/** 镂空白名单：链条 / 项链围成的内部圈本就该透明，孔洞占比大属设计，不计泄漏阻断 */
const HOLE_WHITELIST = ['accessory-bag-white-chain', 'accessory-necklace-gold']

/**
 * 单品版型 / 连体标记（构建期手工登记，重跑脚本保留进 manifest）：
 * - extent=long：长风衣，按自身长度渲染，不开新槽；
 * - type=full：连衣裙，整件套；v1 仅图鉴登记，裙装叠穿模式 v2。
 */
const ITEM_META = {
  'trench-beige': { extent: 'long' },
  'dress-floral': { type: 'full' },
}


/**
 * 中性高白背景判定：高亮度 + 低饱和（接近中性白）。
 * 收紧容差：暖米 / 卡其 / 浅灰针织等面料 r−b 偏大、饱和略高，不判背景，避免描边缺口灌入。
 */
function isBackground(r, g, b) {
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  return r >= 242 && g >= 239 && b >= 233 && max - min <= 12
}

/** 泛洪去底：四边入队，连通的背景置透明；visited 同时标记「与边缘连通」的外部像素 */
function floodBackground(data, w, h, ch) {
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

  for (let x = 0; x < w; x += 1) {
    push(x)
    push((h - 1) * w + x)
  }
  for (let y = 0; y < h; y += 1) {
    push(y * w)
    push(y * w + (w - 1))
  }

  while (qHead < qTail) {
    const idx = queue[qHead++]
    const i = idx * ch
    if (!isBackground(data[i], data[i + 1], data[i + 2])) continue
    data[i + 3] = 0
    const x = idx % w
    const y = (idx / w) | 0
    if (x > 0) push(idx - 1)
    if (x < w - 1) push(idx + 1)
    if (y > 0) push(idx - w)
    if (y < h - 1) push(idx + w)
  }
  return visited
}

/**
 * 实体连通域去噪：alpha>ALPHA_SOLID 视为实体，4 邻域连通；
 * 面积过小的孤立残片（纸纹噪点、脱描边碎块）置透明。两只鞋 / 成对件各成域但面积达标，保留。
 */
function denoiseEntities(data, w, h, ch) {
  const px = w * h
  const seen = new Uint8Array(px)
  const minArea = Math.max(24, Math.floor(px * DENoise_RATIO))
  for (let start = 0; start < px; start += 1) {
    if (seen[start] || data[start * ch + 3] <= ALPHA_SOLID) continue
    const stack = [start]
    seen[start] = 1
    const members = []
    while (stack.length) {
      const cur = stack.pop()
      members.push(cur)
      const neighbors = [cur - 1, cur + 1, cur - w, cur + w]
      for (const nxt of neighbors) {
        if (nxt < 0 || nxt >= px || seen[nxt]) continue
        if (data[nxt * ch + 3] <= ALPHA_SOLID) continue
        seen[nxt] = 1
        stack.push(nxt)
      }
    }
    if (members.length < minArea) {
      for (const m of members) data[m * ch + 3] = 0
    }
  }
}

/**
 * 内部孔洞校验：未被外部泛洪触及、却已是透明的像素 = 被衣物围住的误透明。
 * 返回透明占比、最大内部孔洞占包围盒比例。
 */
function inspectHoles(data, w, h, ch, visited) {
  const px = w * h
  let transparent = 0
  let hasOpaque = false
  let minX = w, minY = h, maxX = 0, maxY = 0

  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x
      const i = idx * ch
      if (data[i + 3] <= ALPHA_SOLID) {
        transparent += 1
      } else {
        hasOpaque = true
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  const transparentRatio = transparent / px
  if (!hasOpaque) return { transparentRatio, holeRatio: 1, opaque: false, bbox: null }

  const bw = maxX - minX + 1
  const bh = maxY - minY + 1
  const bboxArea = bw * bh

  // 内部孔洞：alpha=0 且未被外部泛洪 visited 触及
  const seen = new Uint8Array(px)
  let maxHole = 0
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const idx = y * w + x
      if (seen[idx] || visited[idx]) continue
      const i = idx * ch
      if (data[i + 3] > ALPHA_SOLID) continue
      // 连通域计数
      const stack = [idx]
      seen[idx] = 1
      let area = 0
      while (stack.length) {
        const cur = stack.pop()
        area += 1
        const neighbors = [cur - 1, cur + 1, cur - w, cur + w]
        for (const nxt of neighbors) {
          if (nxt < 0 || nxt >= px || seen[nxt] || visited[nxt]) continue
          const ni = nxt * ch
          if (data[ni + 3] <= ALPHA_SOLID) {
            seen[nxt] = 1
            stack.push(nxt)
          }
        }
      }
      if (area > maxHole) maxHole = area
    }
  }

  return { transparentRatio, holeRatio: maxHole / bboxArea, opaque: true, bbox: { minX, minY, maxX, maxY } }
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

  const visited = floodBackground(data, w, h, ch)

  // 描边围住、未与边缘连通的内部背景白：仅配饰镂空件（项链圈、包链圈）置透明；
  // 服装上衣 / 下装本体近白，不能按背景抠，否则白衣身会被挖穿
  const isAccessory = name.startsWith('accessory-')
  if (isAccessory) {
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x
        if (visited[idx]) continue
        const i = idx * ch
        if (isBackground(data[i], data[i + 1], data[i + 2])) data[i + 3] = 0
      }
    }
  }

  // 实体连通域去孤立残片，再把低于实体阈值的半透明纸纹过渡像素一并置透明
  denoiseEntities(data, w, h, ch)
  for (let i = 3; i < data.length; i += ch) {
    if (data[i] < ALPHA_SOLID) data[i] = 0
  }

  const stats = inspectHoles(data, w, h, ch, visited)

  // 按 alpha 不透明包围盒在 raw 像素层裁掉四周透明边距，再缩放到最长边 512；
  // 入库件本身紧贴主体，前端/分享图/回归脚本 contain 进槽位框不再被透明留白压缩。
  let out = data
  let ow = w
  let oh = h
  if (stats.bbox) {
    const { minX, minY, maxX, maxY } = stats.bbox
    ow = maxX - minX + 1
    oh = maxY - minY + 1
    out = Buffer.alloc(ow * oh * ch)
    for (let y = minY; y <= maxY; y += 1) {
      for (let x = minX; x <= maxX; x += 1) {
        const si = (y * w + x) * ch
        const di = ((y - minY) * ow + (x - minX)) * ch
        out[di] = data[si]
        out[di + 1] = data[si + 1]
        out[di + 2] = data[si + 2]
        out[di + 3] = data[si + 3]
      }
    }
  }
  await sharp(out, { raw: { width: ow, height: oh, channels: ch } })
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .png({ compressionLevel: 9, palette: true })
    .toFile(join(OUT_DIR, `${name}.png`))

  return { name, ...stats }
}

/** 按亮度分层压深褐色描边：暗像素（描边/发影）压深偏褐，亮像素（皮肤/纸底）不动 */
function darkenOutline(data, info) {
  const ch = info.channels
  for (let i = 0; i < data.length; i += ch) {
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const luma = 0.299 * r + 0.587 * g + 0.114 * b
    if (luma < 170) {
      data[i] = Math.round(r * 0.8)
      data[i + 1] = Math.round(g * 0.75)
      data[i + 2] = Math.round(b * 0.66)
    } else if (luma < 210) {
      data[i] = Math.round(r * 0.93)
      data[i + 1] = Math.round(g * 0.91)
      data[i + 2] = Math.round(b * 0.88)
    }
  }
}

/** 素体底图：保留米白纸底，不抠透明，仅压深描边 */
async function processMannequin(srcPath, name) {
  const { data, info } = await sharp(srcPath)
    .ensureAlpha()
    .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
    .raw()
    .toBuffer({ resolveWithObject: true })

  darkenOutline(data, info)

  await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
    .png({ compressionLevel: 9, palette: true })
    .toFile(join(OUT_DIR, `${name}.png`))

  return { name, transparentRatio: 0, holeRatio: 0, opaque: true, mannequin: true }
}

async function main() {
  await rm(OUT_DIR, { recursive: true, force: true })
  await mkdir(OUT_DIR, { recursive: true })

  const files = (await readdir(RAW_DIR)).filter((f) => /\.(jpe?g|png)$/i.test(f))
  const items = []
  const failures = []

  for (const file of files) {
    const name = basename(file, extname(file))
    const item = name.startsWith('mannequin-')
      ? await processMannequin(join(RAW_DIR, file), name)
      : await processOne(join(RAW_DIR, file), name)
    items.push(item)
    const hole = (item.holeRatio * 100).toFixed(1)
    const trans = (item.transparentRatio * 100).toFixed(1)
    const flag = item.holeRatio > HOLE_RATIO_LIMIT && !HOLE_WHITELIST.includes(name) ? '  ⚠ HOLE' : ''
    console.log(`✓ ${name}.png  透明 ${trans}%  孔洞 ${hole}%${flag}`)
    if (item.holeRatio > HOLE_RATIO_LIMIT && !HOLE_WHITELIST.includes(name)) failures.push(name)
  }

  const assets = items.map((it) => it.name).sort()
  await writeFile(
    join(OUT_DIR, 'manifest.json'),
    JSON.stringify(
      {
        assets,
        holeLimit: HOLE_RATIO_LIMIT,
        items: Object.fromEntries(
          items.map((it) => [
            it.name,
            {
              transparent: Number(it.transparentRatio.toFixed(3)),
              hole: Number(it.holeRatio.toFixed(3)),
              ...(ITEM_META[it.name] ?? {}),
            },
          ]),
        ),
      },
      null,
      2,
    ),
  )

  console.log(`\n共 ${items.length} 件，已写入 ${OUT_DIR}`)
  if (failures.length) {
    console.error(`\n⚠ ${failures.length} 件内部孔洞超阈值，需回人工目检 / 重生成：\n - ${failures.join('\n - ')}`)
    process.exit(2)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
