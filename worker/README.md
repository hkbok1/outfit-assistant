# AI 代理（Cloudflare Worker）

前端识衣（`/vision`）与点评（`/stylist`）都发到本 Worker，由 Worker 服务侧带 Key 透传 DeepSeek。
**DeepSeek Key 只存 Worker secret，不再写进前端 bundle、不进 GitHub Secrets。**

## 部署步骤

1. 安装 Wrangler 并登录：
   ```bash
   npm i -g wrangler
   wrangler login
   ```
2. 在本目录设置新 Key（旧 Key 已在 DeepSeek 控制台吊销，勿复用）：
   ```bash
   wrangler secret put DEEPSEEK_API_KEY
   ```
3. 部署：
   ```bash
   wrangler deploy
   ```
   部署后得到地址，如 `https://outfit-proxy.<账号>.workers.dev`。
4. 把该地址配置为前端代理基地址（公开、非密钥）：
   - 本地：项目根 `.env` 写 `VITE_AI_PROXY_URL=https://outfit-proxy.<账号>.workers.dev`
   - 线上：在 GitHub Actions 变量或构建环境提供同名 `VITE_AI_PROXY_URL`（不要填任何 Key）。

## 限额与白名单（`worker.js` 顶部常量，可调整后重新部署）

- 每 IP 每分钟 10 次；全站每日 500 次；超限返回 429。
- CORS 仅放行 `https://hkb-outfit.surge.sh` 与 `http://localhost:5199`。
- 请求体 ≤ 2MB，超出返回 413。

## 说明

- 计数存内存，Workers 实例隔离、重启清零，仅作轻量防滥用；不持久化。
- 前端在代理未配置时按服务不可用静默降级，不报错、不影响规则搭配。
