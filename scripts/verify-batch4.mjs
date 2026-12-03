#!/usr/bin/env node
/**
 * hkb-outfit 批四返工独立验收脚本（验证方）
 *
 * 覆盖四道闸：
 *  1) 30 张整套图：6 张默认档 `<BAND>.png` + 4 场景 × 6 档 `<SCENE>-<BAND>.png`
 *     —— 存在、非空、PNG 尺寸一致；本地（public / dist）与线上（HTTP 200）两种模式；
 *  2) 场景差异：同档「默认档 + 4 场景」五图两两 SHA-256 不同
 *     （6 档 × C(5,2)=10 对 = 60 对），任一对相同即硬 FAIL；
 *     场景图 = 同档默认图也判 FAIL（点了场景图没变，与场景间重复同类），
 *     只卡 COMMUTE≠SPORT 拦不住 COMMUTE=INTERVIEW 这类重复；
 *  3) 代码级取图：整套图路径助手（构建后通常压缩成 Ea 一类短名）/ MannequinView（Po）
 *     / 分享卡取图三处，都必须带场景 key，且无场景时回落裸档名；
 *  4) Bundle 敏感词扫描：sk- / api.deepseek.com / Bearer / VITE_AI_API_KEY / ghp_ / workers.dev 全 0。
 *
 * 用法（在仓库根目录）：
 *   node scripts/verify-batch4.mjs                 # 本地资产 + 代码 + dist 扫描
 *   node scripts/verify-batch4.mjs --online        # 追加线上 30 张 200 / 内容哈希 / 核心资源
 *   node scripts/verify-batch4.mjs --online --actions  # 追加 GitHub Actions success（HEAD）
 *   node scripts/verify-batch4.mjs --root <dir> --base <url> --json --verbose
 *
 * 退出码：0 全 PASS；1 有 FAIL；2 参数 / 环境错误。
 * 本脚本只用 Node 内置模块，无第三方依赖，可重复跑。
 */

import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, readdir, stat } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

// ---------------------------------------------------------------------------
// 常量
// ---------------------------------------------------------------------------

const SCENES = ['COMMUTE', 'DATE', 'INTERVIEW', 'SPORT']
const BANDS = ['HOT', 'WARM', 'MILD', 'COOL', 'CHILLY', 'FREEZING']
/** 同档参与两两比对的 5 张图：默认档 + 4 场景；10 个无序对 */
const COMPARE_KEYS = ['DEFAULT', ...SCENES]
const COMPARE_PAIRS = COMPARE_KEYS.flatMap((key, index) =>
  COMPARE_KEYS.slice(index + 1).map((other) => [key, other]),
)
const compareLabel = (key) => (key === 'DEFAULT' ? '默认' : key)
const assetNameOf = (key, band) => (key === 'DEFAULT' ? `${band}.png` : `${key}-${band}.png`)
const DEFAULT_ASSETS = BANDS.map((band) => `${band}.png`)
const SCENE_ASSETS = SCENES.flatMap((scene) => BANDS.map((band) => `${scene}-${band}.png`))
const EXPECTED_ASSETS = [...DEFAULT_ASSETS, ...SCENE_ASSETS] // 6 + 24 = 30
const EXPECTED_DIM = 512 // 构建期合成规格；仅作 INFO，硬断言是「30 张彼此一致」

const SENSITIVE_TERMS = [
  // 注意：不能裸扫 `sk-`——CSS 的 mask-type / 普通词 task- 都会误报；按密钥形态扫，
  // 与仓库既有口径 sk-[a-z0-9]{20,} 对齐，并放宽到大小写 / 下划线。
  { key: 'sk-', label: 'sk- 密钥形态', pattern: /(?<![A-Za-z0-9])sk-[A-Za-z0-9_-]{16,}/g },
  { key: 'api.deepseek.com', label: '直连域名 api.deepseek.com' },
  { key: 'Bearer', label: 'Bearer' },
  { key: 'VITE_AI_API_KEY', label: 'VITE_AI_API_KEY' },
  { key: 'ghp_', label: 'ghp_' },
  { key: 'workers.dev', label: 'workers.dev' },
]

const TEXT_EXTS = [
  '.js', '.mjs', '.cjs', '.css', '.html', '.json', '.webmanifest',
  '.txt', '.xml', '.svg', '.map', '.ts', '.tsx',
]

// ---------------------------------------------------------------------------
// 参数与上下文
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  const opts = {
    root: process.cwd(),
    base: 'https://hkb-outfit.surge.sh',
    online: false,
    actions: false,
    sha: '',
    json: false,
    verbose: false,
    help: false,
  }
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (arg === '--online') opts.online = true
    else if (arg === '--actions') opts.actions = true
    else if (arg === '--sha') opts.sha = argv[++i]
    else if (arg === '--json') opts.json = true
    else if (arg === '--verbose' || arg === '-v') opts.verbose = true
    else if (arg === '--help' || arg === '-h') opts.help = true
    else if (arg === '--root') opts.root = argv[++i]
    else if (arg === '--base') opts.base = argv[++i]
    else throw new Error(`未知参数：${arg}`)
  }
  return opts
}

function usage() {
  return [
    '用法：node scripts/verify-batch4.mjs [选项]',
    '',
    '  --online        追加线上检查：30 张 PNG 200 / 尺寸 / 与本地哈希一致 + 首页核心资源 200',
    '  --actions       追加 GitHub Actions 检查：HEAD 的最新 run 必须 success（可单独用）',
    '  --sha <sha>     配合 --actions：检查指定远端 commit 的 run（默认本地 HEAD）',
    '  --root <dir>    仓库根目录（默认当前目录）',
    '  --base <url>    线上基地址（默认 https://hkb-outfit.surge.sh）',
    '  --json          以 JSON 输出结果（不打印逐条文本）',
    '  --verbose       打印代码扫描命中的文件与片段',
    '  --help          显示本帮助',
    '',
    '退出码：0 全 PASS；1 有 FAIL；2 参数 / 环境错误。',
  ].join('\n')
}

const opts = parseArgs(process.argv.slice(2))
if (opts.help) {
  console.log(usage())
  process.exit(0)
}

const ROOT = resolve(opts.root)
const BASE = opts.base.replace(/\/+$/, '')
const OUT_DIR = join(ROOT, 'public', 'illustrations', 'outfits')
const DIST_OUT_DIR = join(ROOT, 'dist', 'illustrations', 'outfits')
const DIST_DIR = join(ROOT, 'dist')

const results = []
let currentGroup = ''

function group(name) {
  currentGroup = name
  if (!opts.json) console.log(`\n== ${name} ==`)
}

function record(name, status, detail = '') {
  results.push({ group: currentGroup, name, status, detail })
  if (!opts.json) {
    const suffix = detail ? ` — ${detail}` : ''
    console.log(`[${status}] ${name}${suffix}`)
  }
}

function pass(name, detail) { record(name, 'PASS', detail) }
function fail(name, detail) { record(name, 'FAIL', detail) }
function warn(name, detail) { record(name, 'WARN', detail) }
function skip(name, detail) { record(name, 'SKIP', detail) }

// ---------------------------------------------------------------------------
// 基础工具
// ---------------------------------------------------------------------------

function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

async function walkFiles(dir, exts) {
  const out = []
  async function rec(current) {
    let entries
    try {
      entries = await readdir(current, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(current, entry.name)
      if (entry.isDirectory()) await rec(full)
      else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full)
    }
  }
  await rec(dir)
  return out
}

/** 读取 PNG 头：签名 + IHDR 宽高；非 PNG 返回 null */
function parsePng(buf) {
  if (buf.length < 24) return null
  const signature = buf.subarray(0, 8)
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  if (!signature.equals(pngSig)) return null
  const width = buf.readUInt32BE(16)
  const height = buf.readUInt32BE(20)
  if (!width || !height) return null
  return { width, height }
}

/** 检查单个本地 PNG：存在、非空、PNG 头 */
async function inspectLocalPng(path) {
  const buf = await readFile(path)
  if (buf.length === 0) throw new Error('文件为空')
  const dim = parsePng(buf)
  if (!dim) throw new Error('不是合法 PNG（签名 / IHDR 异常）')
  return { size: buf.length, width: dim.width, height: dim.height, sha256: sha256(buf) }
}

async function mapLimit(items, limit, fn) {
  const out = Array.from({ length: items.length })
  let cursor = 0
  async function worker() {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      out[index] = await fn(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()))
  return out
}

async function fetchBuffer(url) {
  const res = await fetch(url, {
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
    headers: { 'user-agent': 'hkb-outfit-batch4-verify' },
  })
  const buf = Buffer.from(await res.arrayBuffer())
  return {
    status: res.status,
    contentType: res.headers.get('content-type') || '',
    buf,
  }
}

// ---------------------------------------------------------------------------
// 1. 本地资产：public 30 张 + 尺寸一致
// ---------------------------------------------------------------------------

async function checkLocalAssets() {
  const infos = new Map()
  group('本地资产（public/illustrations/outfits）')

  if (!existsSync(OUT_DIR)) {
    fail('目录存在', `缺少 ${relative(ROOT, OUT_DIR)}`)
    return infos
  }

  for (const name of EXPECTED_ASSETS) {
    const file = join(OUT_DIR, name)
    try {
      const info = await inspectLocalPng(file)
      infos.set(name, info)
      pass(name, `${info.width}×${info.height} ${info.size}B`)
    } catch (error) {
      fail(name, error.message)
    }
  }

  group('尺寸一致性')
  const dims = new Set([...infos.values()].map((info) => `${info.width}×${info.height}`))
  if (infos.size !== EXPECTED_ASSETS.length) {
    fail('30 张全部可读', `仅 ${infos.size}/${EXPECTED_ASSETS.length} 可读，无法做尺寸一致性判定`)
  } else if (dims.size !== 1) {
    fail('30 张尺寸一致', `发现 ${dims.size} 种尺寸：${[...dims].join(' / ')}`)
  } else {
    const dim = [...dims][0]
    pass('30 张尺寸一致', `${dim} × ${infos.size} 张`)
    if (dim !== `${EXPECTED_DIM}×${EXPECTED_DIM}`) {
      warn('构建规格 512×512', `实际 ${dim}（一致性通过，但与构建脚本规格不同，请确认是否有意）`)
    }
  }

  return infos
}

// ---------------------------------------------------------------------------
// 2. 场景差异：同档「默认 + 四场景」五图两两 SHA-256 不同（硬断言，60 对）
// ---------------------------------------------------------------------------

function checkScenePairwise(infos) {
  group('场景差异（同档默认+四场景五图两两 SHA-256，硬 FAIL）')
  const expected = COMPARE_PAIRS.length * BANDS.length
  let compared = 0
  let duplicated = 0

  for (const band of BANDS) {
    const missing = COMPARE_KEYS.filter((key) => !infos.has(assetNameOf(key, band)))
    if (missing.length) {
      compared += COMPARE_PAIRS.length
      duplicated += COMPARE_PAIRS.length
      fail(`${band}`, `缺少 ${missing.map(compareLabel).join(' / ')}，无法两两比较`)
      continue
    }
    const samePairs = []
    for (const [left, right] of COMPARE_PAIRS) {
      const a = infos.get(assetNameOf(left, band))
      const b = infos.get(assetNameOf(right, band))
      if (a.sha256 === b.sha256) {
        samePairs.push(`${compareLabel(left)}=${compareLabel(right)}`)
      }
    }
    compared += COMPARE_PAIRS.length
    if (samePairs.length) {
      duplicated += samePairs.length
      fail(
        `${band}`,
        `${COMPARE_PAIRS.length - samePairs.length}/${COMPARE_PAIRS.length} 对不同；重复：${samePairs.join('；')}`,
      )
    } else {
      pass(`${band}`, `${COMPARE_PAIRS.length}/${COMPARE_PAIRS.length} 对 SHA-256 均不同`)
    }
  }

  if (duplicated === 0 && compared === expected) {
    pass('合计', `${expected}/${expected} 对全不同（6 档 × 10 对：默认 + 4 场景两两）`)
  } else {
    fail('合计', `${expected - duplicated}/${expected} 对不同`)
  }
}

// ---------------------------------------------------------------------------
// 3. 代码级取图：Ea（路径助手）/ Po（MannequinView）/ 分享卡
// ---------------------------------------------------------------------------

/** 找到包含指定下标的最近函数体（function 声明），用于避免跨函数误判 */
function enclosingFunction(text, index) {
  // 允许 TypeScript 返回类型：function foo(...): string {
  const re = /(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]+)?\{/g
  let match
  let last = null
  while ((match = re.exec(text)) !== null && match.index < index) last = match
  if (!last) return null
  const open = last.index + last[0].length - 1
  let depth = 0
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1
    else if (text[i] === '}') {
      depth -= 1
      if (depth === 0) {
        return { name: last[1], start: last.index, end: i + 1, body: text.slice(last.index, i + 1) }
      }
    }
  }
  return null
}

/** 显式默认档回退函数（如 bandImageSrc）不算「漏改」 */
function isFallbackFunction(name) {
  return /^(?:band|fallback|default)/i.test(name || '')
}

/** 粗略定位 `outfits/` 出现点，截取前后文供启发式判定 */
function collectOutfitRefs(sources) {
  const refs = []
  for (const [file, text] of sources) {
    const re = /outfits\//g
    let match
    while ((match = re.exec(text)) !== null) {
      const line = text.slice(0, match.index).split('\n').length
      const start = Math.max(0, match.index - 700)
      const end = Math.min(text.length, match.index + 700)
      refs.push({
        file,
        line,
        index: match.index,
        ctx: text.slice(start, end),
        text,
        fn: enclosingFunction(text, match.index),
      })
    }
  }
  return refs
}

/** 判定某个 outfits/ 出现点是否带场景维度与裸档回退 */
function analyzeRef(ref) {
  const ctx = ref.fn ? ref.fn.body : ref.ctx
  const scene = /scene/i.test(ctx)
  const band = /band/i.test(ctx)
  // 场景条件：三元 / if / 逻辑与或 / 空值合并（允许 map 查表 + ?? 回退写法）
  const conditional =
    /\bscene\w*\s*\?/.test(ctx) ||
    /if\s*\(\s*!?\s*scene\w*/i.test(ctx) ||
    /\bscene\w*\s*(?:&&|\|\|)/.test(ctx) ||
    /\?\?/.test(ctx)
  // outfits/ 模板里带 band
  const bandInPath = /outfits\/[^`]{0,140}band/.test(ctx)
  // 无场景回落：空串前缀 / ?? '' / || ''，或显式裸档模板
  const emptyFallback =
    /(?:scene\w*\s*\?|\?\?|\|\|)[^;]{0,120}?:\s*(''|``)/.test(ctx) ||
    /(?:\?\?|\|\|)\s*(''|``)/.test(ctx)
  const bareTemplate = /outfits\/\$\{[^}]{0,80}band[^}]{0,20}\}\.png/.test(ctx) ||
    /outfits\/[^`]{0,120}\$\{[^}]{0,80}band[^}]{0,20}\}\.png/.test(ctx)
  const sceneInPath = /outfits\/[^`]{0,140}(scene|sceneKey|SCENE)/.test(ctx)
  return { scene, band, conditional, bandInPath, emptyFallback, bareTemplate, sceneInPath }
}

async function checkCode() {
  group('代码级取图（Ea / Po / 分享卡）')
  const srcDir = join(ROOT, 'src')
  if (!existsSync(srcDir)) {
    fail('src 目录存在', `缺少 ${relative(ROOT, srcDir)}`)
    return
  }
  const files = await walkFiles(srcDir, ['.ts', '.tsx'])
  const sources = new Map()
  for (const file of files) sources.set(file, await readFile(file, 'utf8'))
  const refs = collectOutfitRefs(sources)

  if (opts.verbose && !opts.json) {
    for (const ref of refs) {
      console.log(`  · ${relative(ROOT, ref.file)}:${ref.line}`)
      console.log(ref.ctx.replace(/\s+/g, ' ').slice(0, 320))
    }
  }

  if (refs.length === 0) {
    fail('存在 outfits/ 取图点', 'src 内未找到 outfits/ 路径构造，取图逻辑可能改名或缺失')
    return
  }

  // Ea：路径助手——带 scene 参数、条件、band 模板、无场景回退。
  // 同一函数内的多个 outfits/ 点只算一个助手；bandImageSrc 这类显式回退不算。
  const helperCandidates = refs
    .map((ref) => ({ ref, ...analyzeRef(ref) }))
    .filter((item) => item.scene && item.band && item.conditional && item.bandInPath &&
      (item.sceneInPath || item.emptyFallback || item.bareTemplate))

  const helperByFunction = new Map()
  for (const item of helperCandidates) {
    const key = item.ref.fn ? `${item.ref.file}:${item.ref.fn.start}` : `${item.ref.file}:${item.ref.line}`
    if (!helperByFunction.has(key)) helperByFunction.set(key, item)
  }
  const helpers = [...helperByFunction.values()]

  if (helpers.length === 0) {
    fail('Ea·整套图路径助手带场景 key', '未找到同时满足「scene 条件 + band 模板 + 无场景回退」的取图点')
    if (!opts.json) {
      for (const ref of refs) {
        const a = analyzeRef(ref)
        console.log(`   候选 ${relative(ROOT, ref.file)}:${ref.line} fn=${ref.fn?.name ?? '-'} scene=${a.scene} band=${a.band} cond=${a.conditional} path=${a.bandInPath} fallback=${a.emptyFallback || a.bareTemplate}`)
      }
    }
  } else {
    for (const item of helpers) {
      const where = item.ref.fn ? `${item.ref.fn.name} @ ${relative(ROOT, item.ref.file)}:${item.ref.line}` : `${relative(ROOT, item.ref.file)}:${item.ref.line}`
      pass('Ea·路径助手', where)
    }
  }

  const helperNames = new Set()
  for (const item of helpers) {
    if (item.ref.fn?.name) helperNames.add(item.ref.fn.name)
    const text = item.ref.text
    const around = text.slice(Math.max(0, item.ref.index - 1200), item.ref.index + 200)
    for (const m of around.matchAll(/(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/g)) {
      helperNames.add(m[1])
    }
  }
  if (opts.verbose && !opts.json && helperNames.size) {
    console.log(`  路径助手候选名：${[...helperNames].join(', ')}`)
  }

  // Po：MannequinView 取整套图
  const poFile = files.find((file) => file.endsWith('MannequinView.tsx') || file.endsWith('MannequinView.ts'))
  if (!poFile) {
    fail('Po·MannequinView 存在', '未找到 MannequinView 组件')
  } else {
    const text = sources.get(poFile)
    const hasScene = /\bscene(Key)?\b/i.test(text)
    const hasOutfitPath = /outfits\//.test(text)
    const callsHelper = helperNames.size > 0 && [...helperNames].some((name) => new RegExp(`\\b${name}\\s*\\(`).test(text))
    if (hasScene && (hasOutfitPath || callsHelper)) {
      pass('Po·MannequinView 取图带场景 key', callsHelper ? '经路径助手取图' : '直接构造 outfits/ 路径')
    } else {
      fail('Po·MannequinView 取图带场景 key', `scene=${hasScene} outfits=${hasOutfitPath} helperCall=${callsHelper}`)
    }

    // 上游必须把场景 key 传进 MannequinView
    const cardFile = files.find((file) => file.endsWith('FormulaOutfitCard.tsx'))
    if (!cardFile) {
      fail('Po·上游传入 sceneKey', '未找到 FormulaOutfitCard')
    } else {
      const cardText = sources.get(cardFile)
      const usage = cardText.match(/<MannequinView[\s\S]{0,300}?\/?>/)
      if (!usage) {
        fail('Po·上游传入 sceneKey', '未找到 <MannequinView /> 使用点')
      } else if (/sceneKey/.test(usage[0])) {
        pass('Po·上游传入 sceneKey', 'FormulaOutfitCard → MannequinView')
      } else {
        fail('Po·上游传入 sceneKey', `<MannequinView /> 未传 sceneKey：${usage[0].replace(/\s+/g, ' ').slice(0, 160)}`)
      }
    }
  }

  // 分享卡取图
  const shareFile = files.find((file) => file.endsWith('share-card.ts'))
  if (!shareFile) {
    fail('分享卡·取图带场景 key', '未找到 share-card.ts')
  } else {
    const text = sources.get(shareFile)
    const hasScene = /\bscene(Key)?\b/i.test(text)
    const hasOutfitPath = /outfits\//.test(text)
    const callsHelper = helperNames.size > 0 && [...helperNames].some((name) => new RegExp(`\\b${name}\\s*\\(`).test(text))
    if (hasScene && (hasOutfitPath || callsHelper)) {
      pass('分享卡·取图带场景 key', callsHelper ? '经路径助手取图' : '直接构造 outfits/ 路径')
    } else {
      fail('分享卡·取图带场景 key', `scene=${hasScene} outfits=${hasOutfitPath} helperCall=${callsHelper}`)
    }
  }

  // 兜底：src 内所有 outfits/ 路径点要么带 scene，要么是显式默认档回退函数（如 bandImageSrc）
  const nonSceneRefs = refs.filter((ref) => !analyzeRef(ref).scene)
  const fallbackRefs = nonSceneRefs.filter((ref) => ref.fn && isFallbackFunction(ref.fn.name))
  const unscoped = nonSceneRefs.filter((ref) => !(ref.fn && isFallbackFunction(ref.fn.name)))
  if (unscoped.length) {
    fail('无遗漏的裸档取图点', unscoped.map((ref) => `${relative(ROOT, ref.file)}:${ref.line}`).join('；'))
  } else {
    const fallbackText = fallbackRefs.length
      ? `；${fallbackRefs.length} 处显式默认档回退（${[...new Set(fallbackRefs.map((ref) => ref.fn.name))].join(', ')}）`
      : ''
    pass('无遗漏的裸档取图点', `${refs.length} 处 outfits/：${refs.length - fallbackRefs.length} 处带 scene${fallbackText}`)
  }
}

// ---------------------------------------------------------------------------
// 4. dist 资产 + Bundle 敏感词扫描
// ---------------------------------------------------------------------------

async function checkDistAssets() {
  group('dist 资产（构建产物 30 张）')
  if (!existsSync(DIST_DIR)) {
    fail('dist 存在', '缺少 dist，请先 npm run build')
    return
  }
  if (!existsSync(DIST_OUT_DIR)) {
    fail('dist/illustrations/outfits 存在', '构建产物缺少整套图目录')
    return
  }
  const missing = []
  const dims = new Set()
  let sizeTotal = 0
  for (const name of EXPECTED_ASSETS) {
    try {
      const info = await inspectLocalPng(join(DIST_OUT_DIR, name))
      sizeTotal += info.size
      dims.add(`${info.width}×${info.height}`)
    } catch {
      missing.push(name)
    }
  }
  if (missing.length) {
    fail('dist 30/30', `缺 ${missing.length} 张：${missing.slice(0, 8).join(', ')}${missing.length > 8 ? '…' : ''}`)
  } else {
    pass('dist 30/30', `共 ${(sizeTotal / 1024 / 1024).toFixed(2)} MB，尺寸 ${[...dims].join(' / ')}`)
  }
}

async function checkSensitiveScan() {
  group('Bundle 敏感词扫描（dist）')
  if (!existsSync(DIST_DIR)) {
    fail('dist 可扫描', '缺少 dist，无法执行 bundle 扫描')
    for (const term of SENSITIVE_TERMS) skip(term.label, 'dist 缺失')
    return
  }
  const files = await walkFiles(DIST_DIR, TEXT_EXTS)
  if (files.length === 0) {
    fail('扫描文件', 'dist 内未找到可扫描文本文件')
    return
  }
  const counts = Object.fromEntries(SENSITIVE_TERMS.map((term) => [term.key, 0]))
  const hits = Object.fromEntries(SENSITIVE_TERMS.map((term) => [term.key, []]))
  for (const file of files) {
    let text
    try {
      text = await readFile(file, 'utf8')
    } catch {
      continue
    }
    for (const term of SENSITIVE_TERMS) {
      let count = 0
      if (term.pattern) {
        count = (text.match(term.pattern) || []).length
      } else {
        let from = 0
        for (;;) {
          const index = text.indexOf(term.key, from)
          if (index === -1) break
          count += 1
          from = index + term.key.length
        }
      }
      if (count > 0) {
        counts[term.key] += count
        hits[term.key].push(`${relative(ROOT, file)}×${count}`)
      }
    }
  }
  for (const term of SENSITIVE_TERMS) {
    const count = counts[term.key]
    if (count === 0) pass(term.label, `0（扫描 ${files.length} 个文本文件）`)
    else fail(term.label, `${count} 处：${hits[term.key].slice(0, 5).join('；')}`)
  }
}

// ---------------------------------------------------------------------------
// 5. 线上：30 张 200 + 哈希 / 尺寸；首页核心资源 200
// ---------------------------------------------------------------------------

async function checkOnline(localInfos) {
  group('线上整套图（HTTP 200 / 尺寸 / 与本地一致）')
  const outcomes = await mapLimit(EXPECTED_ASSETS, 2, async (name) => {
    const url = `${BASE}/illustrations/outfits/${name}`
    const local = localInfos.get(name)
    const attempt = async (bust) => {
      try {
        const res = await fetchBuffer(bust ? `${url}?v=${bust}` : url)
        return { res, dim: parsePng(res.buf) }
      } catch (error) {
        return { error }
      }
    }
    const isBad = (result) =>
      Boolean(result.error) || result.res.status !== 200 || !result.dim ||
      Boolean(local && sha256(result.res.buf) !== local.sha256)

    let result = await attempt('')
    let retried = false
    // 部署后 CDN 传播 / 边缘旧缓存 / 连接抖动：最多重试 2 次并带 cache-bust。
    for (let attemptIndex = 0; attemptIndex < 2 && isBad(result); attemptIndex += 1) {
      retried = true
      await new Promise((resolve) => setTimeout(resolve, 1000))
      const bust = local ? `${local.sha256.slice(0, 12)}-${attemptIndex}` : `${Date.now()}-${attemptIndex}`
      const retry = await attempt(bust)
      if (!retry.error) result = retry
    }

    if (result.error) {
      return { name, status: 'FAIL', detail: `请求失败：${result.error.message}${retried ? '（重试后）' : ''}` }
    }
    const { res, dim } = result
    if (res.status !== 200) {
      return { name, status: 'FAIL', detail: `HTTP ${res.status}${retried ? '（重试后）' : ''}` }
    }
    if (!dim) {
      return { name, status: 'FAIL', detail: `200 但非 PNG（${res.buf.length}B）${retried ? '（重试后）' : ''}` }
    }

    const notes = [`${dim.width}×${dim.height}`, `${res.buf.length}B`]
    if (retried) notes.push('曾重试')
    let status = 'PASS'
    if (local) {
      if (dim.width !== local.width || dim.height !== local.height) {
        status = 'FAIL'
        notes.push(`尺寸≠本地(${local.width}×${local.height})`)
      }
      if (sha256(res.buf) !== local.sha256) {
        status = 'FAIL'
        notes.push('内容哈希≠本地（重试后仍不一致，疑未部署）')
      } else {
        notes.push('哈希=本地')
      }
    } else {
      notes.push('本地缺失，未做哈希比对')
    }
    if (res.contentType && !/image\/png/i.test(res.contentType)) {
      if (status === 'PASS') status = 'WARN'
      notes.push(`Content-Type=${res.contentType}`)
    }
    return { name, status, detail: notes.join(' ') }
  })
  for (const item of outcomes) record(item.name, item.status, item.detail)

  group('线上核心资源')
  let html = ''
  try {
    const res = await fetchBuffer(`${BASE}/`)
    if (res.status !== 200) fail('/ 首页', `HTTP ${res.status}`)
    else {
      html = res.buf.toString('utf8')
      pass('/ 首页', `200 ${res.buf.length}B`)
    }
  } catch (error) {
    fail('/ 首页', `请求失败：${error.message}`)
  }

  const assetPaths = new Set()
  for (const match of html.matchAll(/(?:src|href)=["'](\/assets\/[^"']+)["']/g)) {
    assetPaths.add(match[1])
  }
  if (assetPaths.size === 0) {
    fail('首页 /assets 资源', '未从首页解析到 JS/CSS 资源')
  } else {
    const list = [...assetPaths]
    const outcomes2 = await mapLimit(list, 4, async (path) => {
      try {
        const res = await fetchBuffer(`${BASE}${path}`)
        return { path, ok: res.status === 200, detail: `HTTP ${res.status} ${res.buf.length}B` }
      } catch (error) {
        return { path, ok: false, detail: `请求失败：${error.message}` }
      }
    })
    for (const item of outcomes2) {
      if (item.ok) pass(item.path, item.detail)
      else fail(item.path, item.detail)
    }
  }

  for (const path of ['/manifest.webmanifest', '/404.html']) {
    try {
      const res = await fetchBuffer(`${BASE}${path}`)
      if (res.status === 200) pass(path, `200 ${res.buf.length}B`)
      else fail(path, `HTTP ${res.status}`)
    } catch (error) {
      fail(path, `请求失败：${error.message}`)
    }
  }
}

// ---------------------------------------------------------------------------
// 6. GitHub Actions：HEAD 最新 run 必须 success
// ---------------------------------------------------------------------------

/**
 * 直接读 .git/HEAD 与 .git/config，避免在受限环境里 spawn git 被 EPERM。
 * 支持普通仓库与 packed-refs；.git 为文件（worktree / submodule）时读 gitdir。
 */
async function readGitInfo(root) {
  let gitDir = join(root, '.git')
  try {
    const info = await stat(gitDir)
    if (info.isFile()) {
      const content = await readFile(gitDir, 'utf8')
      const match = content.match(/^gitdir:\s*(.+)$/m)
      if (match) gitDir = resolve(root, match[1].trim())
    }
  } catch {
    throw new Error('未找到 .git 目录')
  }

  const head = (await readFile(join(gitDir, 'HEAD'), 'utf8')).trim()
  let sha = ''
  if (/^[0-9a-f]{40}$/i.test(head)) {
    sha = head
  } else if (head.startsWith('ref: ')) {
    const ref = head.slice(5).trim()
    try {
      sha = (await readFile(join(gitDir, ref), 'utf8')).trim()
    } catch {
      try {
        const packed = await readFile(join(gitDir, 'packed-refs'), 'utf8')
        const line = packed.split('\n').find((row) => row.endsWith(` ${ref}`))
        if (line) sha = line.split(' ')[0]
      } catch {
        // 忽略，下面统一报错
      }
    }
  }
  if (!/^[0-9a-f]{40}$/i.test(sha)) throw new Error(`无法解析 HEAD：${head}`)

  const config = await readFile(join(gitDir, 'config'), 'utf8')
  const originMatch = config.match(/\[remote "origin"\]([\s\S]*?)(?:\n\[|$)/)
  if (!originMatch) throw new Error('.git/config 缺少 [remote "origin"]')
  const urlMatch = originMatch[1].match(/^\s*url\s*=\s*(.+)$/m)
  if (!urlMatch) throw new Error('.git/config 缺少 origin url')
  return { sha, remote: urlMatch[1].trim() }
}

async function checkActions() {
  let localSha
  let remote
  try {
    ({ sha: localSha, remote } = await readGitInfo(ROOT))
  } catch (error) {
    group('GitHub Actions')
    fail('读取 git 信息', error.message)
    return
  }
  const sha = (opts.sha || localSha).trim()
  group(`GitHub Actions（${sha.slice(0, 7)}）`)
  const match = remote.match(/github\.com[:/]([^/]+)\/([^/.]+?)(?:\.git)?$/)
  if (!match) {
    fail('解析仓库 slug', `无法从 origin 解析：${remote}`)
    return
  }
  const repo = `${match[1]}/${match[2]}`
  const api = `https://api.github.com/repos/${repo}/actions/runs?head_sha=${sha}&per_page=10`
  let payload
  try {
    const res = await fetch(api, {
      headers: {
        'user-agent': 'hkb-outfit-batch4-verify',
        accept: 'application/vnd.github+json',
      },
      signal: AbortSignal.timeout(25000),
    })
    if (!res.ok) {
      const text = await res.text()
      fail('Actions API', `HTTP ${res.status}：${text.slice(0, 200)}`)
      return
    }
    payload = await res.json()
  } catch (error) {
    fail('Actions API', `请求失败：${error.message}`)
    return
  }
  const runs = (payload.workflow_runs || []).filter((run) => run.head_sha === sha)
  if (runs.length === 0) {
    fail('HEAD 的 run', `${repo}@${sha.slice(0, 7)} 未找到 workflow run`)
    return
  }
  const latest = runs[0]
  const detail = `run ${latest.id} ${latest.status}/${latest.conclusion ?? '-'} ${latest.html_url}`
  if (latest.status === 'completed' && latest.conclusion === 'success') {
    pass('HEAD 的 run success', detail)
  } else {
    fail('HEAD 的 run success', detail)
  }
}

// ---------------------------------------------------------------------------
// 主流程
// ---------------------------------------------------------------------------

async function main() {
  try {
    const info = await stat(ROOT)
    if (!info.isDirectory()) throw new Error('不是目录')
  } catch (error) {
    console.error(`[FATAL] 仓库根目录不可用：${ROOT}（${error.message}）`)
    process.exit(2)
  }

  if (!opts.json) {
    console.log('=== hkb-outfit 批四返工独立验收 ===')
    console.log(`root : ${ROOT}`)
    console.log(`mode : ${opts.online ? '本地 + 线上' : '本地'}${opts.actions ? ' + Actions' : ''}`)
    console.log(`base : ${BASE}`)
    console.log(`期望 : ${EXPECTED_ASSETS.length} 张（6 默认 + 4 场景 × 6 档）`)
  }

  const localInfos = await checkLocalAssets()
  checkScenePairwise(localInfos)
  await checkCode()
  await checkDistAssets()
  await checkSensitiveScan()
  if (opts.online) await checkOnline(localInfos)
  if (opts.actions) await checkActions()

  const summary = {
    PASS: results.filter((item) => item.status === 'PASS').length,
    FAIL: results.filter((item) => item.status === 'FAIL').length,
    WARN: results.filter((item) => item.status === 'WARN').length,
    SKIP: results.filter((item) => item.status === 'SKIP').length,
  }
  const failed = results.filter((item) => item.status === 'FAIL')

  if (opts.json) {
    console.log(JSON.stringify({
      tool: 'verify-batch4',
      root: ROOT,
      base: BASE,
      mode: { online: opts.online, actions: opts.actions },
      expectedAssets: EXPECTED_ASSETS,
      summary,
      results,
    }, null, 2))
  } else {
    console.log('\n=== 汇总 ===')
    console.log(`PASS ${summary.PASS}  FAIL ${summary.FAIL}  WARN ${summary.WARN}  SKIP ${summary.SKIP}`)
    if (failed.length) {
      console.log('\n失败项：')
      for (const item of failed) console.log(`  - [${item.group}] ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
    }
  }

  process.exit(failed.length ? 1 : 0)
}

main().catch((error) => {
  console.error(`[FATAL] ${error.stack || error.message}`)
  process.exit(2)
})
