// Cloudflare Worker：识衣 / 点评代理，透传 DeepSeek chat/completions。
// DeepSeek Key 只存在 Worker secret（DEEPSEEK_API_KEY），前端不接触密钥。
// 限额与 CORS 为写死常量；如需调整改下方常量后重新部署。

const ALLOWED_ORIGINS = ['https://hkb-outfit.surge.sh', 'http://localhost:5199']
const DEEPSEEK_URL = 'https://api.deepseek.com/chat/completions'
/** 请求体上限：2MB */
const MAX_BODY_BYTES = 2 * 1024 * 1024
/** 每 IP 每分钟最多调用次数 */
const PER_IP_PER_MINUTE = 10
/** 全站每日最多调用次数 */
const GLOBAL_PER_DAY = 500

// 内存计数（Workers 实例隔离、重启清零，仅作轻量防滥用，不做持久化）
const ipHits = new Map()
let globalHits = { date: '', count: 0 }

function corsHeaders(origin) {
  const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Vary': 'Origin',
  }
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown'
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

async function handlePost(request, env) {
  const origin = request.headers.get('Origin') || ''
  if (!ALLOWED_ORIGINS.includes(origin)) {
    return new Response('Forbidden', { status: 403, headers: corsHeaders(origin) })
  }

  const ip = clientIp(request)
  if (rateLimited(ip, Date.now())) {
    return new Response(JSON.stringify({ error: 'rate_limited' }), {
      status: 429,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    })
  }

  const bodyText = await request.text()
  if (bodyText.length > MAX_BODY_BYTES) {
    return new Response('Payload too large', { status: 413, headers: corsHeaders(origin) })
  }

  if (!env.DEEPSEEK_API_KEY) {
    return new Response(JSON.stringify({ error: 'proxy_not_configured' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
    })
  }

  const upstream = await fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.DEEPSEEK_API_KEY}`,
    },
    body: bodyText,
  })
  const payload = await upstream.text()
  return new Response(payload, {
    status: upstream.status,
    headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
  })
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || ''
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) })
    }
    const url = new URL(request.url)
    if (request.method !== 'POST' || (url.pathname !== '/vision' && url.pathname !== '/stylist')) {
      return new Response('Not Found', { status: 404, headers: corsHeaders(origin) })
    }
    return handlePost(request, env)
  },
}
