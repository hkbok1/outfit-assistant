// AI 调用代理配置：前端只持有代理地址（公开、非密钥），DeepSeek Key 保存在代理服务侧，
// 不再通过 VITE_ 前缀打进前端 bundle。代理未配置时，识衣 / 点评按无服务静默降级。

const env = import.meta.env as Record<string, string | undefined>

/** 代理服务基地址，如 https://xxxx.workers.dev；末尾斜杠去除 */
export function proxyBaseUrl(): string {
  const raw = (env.VITE_AI_PROXY_URL ?? '').trim()
  return raw.replace(/\/+$/, '')
}

/** 代理是否已配置；未配置则前端不发起 AI 请求，走静默降级 */
export function hasProxy(): boolean {
  return proxyBaseUrl().length > 0
}
