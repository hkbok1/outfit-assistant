// 国内云函数代理（阿里云 FC 事件函数，ESM / index.mjs），透传 DeepSeek chat/completions。
// Key 只从环境变量 DEEPSEEK_API_KEY 读取，前端不接触密钥。运行时 Node.js 18+（全局 fetch 可用）。

const ALLOWED_ORIGINS = ['https://hkb-outfit.surge.sh', 'http://localhost:5199']
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions'
/** QWeather 专属 Host 与 Key 只在代理侧读取，前端不再直出 Key */
const QWEATHER_HOST = 'nw4ewwcnq8.re.qweatherapi.com'
/** 请求体上限：2MB */
const MAX_BODY_BYTES = 2 * 1024 * 1024
/** 每 IP 每分钟最多调用次数 */
const PER_IP_PER_MINUTE = 10
/** 全站每日最多调用次数 */
const GLOBAL_PER_DAY = 500

// 内存计数（函数实例隔离、冷启动清零，仅作轻量防滥用，不持久化）
const ipHits = new Map()
let globalHits = { date: '', count: 0 }

function corsHeaders(origin) {
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, x-vision-trace',
    'Vary': 'Origin',
  }
}

function getHeader(headers, name) {
  if (!headers) return ''
  const lower = name.toLowerCase()
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) return headers[key] || ''
  }
  return ''
}

function clientIp(event) {
  const xff = getHeader(event.headers, 'x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return getHeader(event.headers, 'cf-connecting-ip') || 'unknown'
}

/** 命中限额返回 true；否则记录一次计数 */
function rateLimited(ip, now) {
  const day = new Date(now).toISOString().slice(0, 10)
  if (globalHits.date !== day) globalHits = { date: day, count: 0 }
  if (globalHits.count >= GLOBAL_PER_DAY) return true

  const oneMinuteAgo = now - 60_000
  const recent = (ipHits.get(ip) || []).filter((t) => t >= oneMinuteAgo)
  if (recent.length >= PER_IP_PER_MINUTE) {
    ipHits.set(ip, recent)
    return true
  }
  recent.push(now)
  ipHits.set(ip, recent)
  globalHits.count += 1
  return false
}

function decodeBody(event) {
  if (event.isBase64Encoded) {
    return Buffer.from(event.body || '', 'base64').toString('utf8')
  }
  return event.body || ''
}

function jsonResponse(status, payload, origin) {
  return {
    statusCode: status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    body: typeof payload === 'string' ? payload : JSON.stringify(payload),
  }
}

async function handlePost(event, origin) {
  if (!ALLOWED_ORIGINS.includes(origin)) {
    return { statusCode: 403, headers: corsHeaders(origin), body: 'Forbidden' }
  }

  const ip = clientIp(event)
  if (rateLimited(ip, Date.now())) {
    return {
      statusCode: 429,
      headers: { 'Content-Type': 'application/json', 'Retry-After': '60', ...corsHeaders(origin) },
      body: JSON.stringify({ error: 'rate_limited' }),
    }
  }

  const bodyText = decodeBody(event)
  if (Buffer.byteLength(bodyText, 'utf8') > MAX_BODY_BYTES) {
    return { statusCode: 413, headers: corsHeaders(origin), body: 'Payload too large' }
  }

  if (!process.env.DEEPSEEK_API_KEY) {
    return jsonResponse(500, { error: 'proxy_not_configured' }, origin)
  }

  let model = ''
  try {
    model = JSON.parse(bodyText)?.model || ''
  } catch {
    // body 解析失败交给上游返回；日志保留 trace 方便对账
  }
  const trace = getHeader(event.headers, 'x-vision-trace') || '-'
  const started = Date.now()
  const upstream = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${process.env.DEEPSEEK_API_KEY}`,
    },
    body: bodyText,
  })
  const payload = await upstream.text()
  console.info(
    JSON.stringify({
      tag: 'vision-upstream',
      trace,
      model,
      status: upstream.status,
      ms: Date.now() - started,
      bytes: payload.length,
    }),
  )
  return {
    statusCode: upstream.status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    body: payload,
  }
}

/** 归一事件入参：FC Node 内置运行时 event 为 Buffer（或 JSON 字符串），需 toString 后 parse；纯对象原样返回 */
function normalizeEvent(event) {
  if (event && typeof event === 'object' && !Buffer.isBuffer(event)) return event
  if (event == null) return {}
  try {
    const text = Buffer.isBuffer(event) ? event.toString('utf8') : String(event)
    return JSON.parse(text)
  } catch {
    return {}
  }
}

export const handler = async function handler(event) {
  // 兼容两种事件格式：FC3.0（requestContext.http.*）、FC2.0/API 网关/SCF（顶层 httpMethod/path）
  const evt = normalizeEvent(event)
  const method = (
    evt.httpMethod ||
    evt.requestContext?.httpMethod ||
    evt.requestContext?.http?.method ||
    ''
  ).toUpperCase()
  const path =
    evt.path ||
    evt.requestContext?.path ||
    evt.requestContext?.http?.path ||
    evt.rawPath ||
    '/'
  const origin = getHeader(evt.headers, 'origin') || ''

  if (method === 'OPTIONS') {
    return { statusCode: 204, headers: corsHeaders(origin), body: '' }
  }
  if (method === 'GET' && path === '/weather') {
    try {
      return await handleWeather(evt, origin)
    } catch {
      return jsonResponse(502, { error: 'weather_upstream_error' }, origin)
    }
  }
  if (method !== 'POST' || (path !== '/vision' && path !== '/stylist')) {
    return { statusCode: 404, headers: corsHeaders(origin), body: 'Not Found' }
  }
  try {
    return await handlePost(evt, origin)
  } catch {
    return jsonResponse(502, { error: 'proxy_upstream_error' }, origin)
  }
}

/** 和风天气代理：GET /weather?type=now|3d&location=116.4,39.9；Key 只在服务端 */
async function handleWeather(event, origin) {
  if (!ALLOWED_ORIGINS.includes(origin)) {
    return { statusCode: 403, headers: corsHeaders(origin), body: 'Forbidden' }
  }
  const params = event.queryParameters || event.queryStringParameters || {}
  const type = params.type === '3d' ? '3d' : 'now'
  const location = typeof params.location === 'string' ? params.location : ''
  if (!location || location.length > 64) return jsonResponse(400, { error: 'invalid_location' }, origin)
  if (!process.env.QWEATHER_KEY) return jsonResponse(500, { error: 'weather_not_configured' }, origin)

  const started = Date.now()
  const upstream = await fetch(
    `https://${QWEATHER_HOST}/v7/weather/${type}?location=${encodeURIComponent(location)}&key=${process.env.QWEATHER_KEY}`,
  )
  const payload = await upstream.text()
  console.info(JSON.stringify({
    tag: 'weather-upstream',
    type,
    status: upstream.status,
    ms: Date.now() - started,
    bytes: payload.length,
  }))
  return {
    statusCode: upstream.status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    body: payload,
  }
}
