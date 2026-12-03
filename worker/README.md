# AI 代理（Cloudflare Worker，搁置备查）

前端识衣（`/vision`）与点评（`/stylist`）都发到本 Worker，由 Worker 服务侧带 Key 透传 DeepSeek。

> 备注：`*.workers.dev` 默认域名在国内被 DNS 污染/阻断，本路线已搁置；线上代理改用阿里云 FC（见 `functions/aliyun-fc/`）。本目录仅作备查副本。

**DeepSeek Key 只存 Worker 密钥，不写进前端 bundle、不进 GitHub、不经过聊天记录。**

---

## 路径 A：网页控制台手动部署（不用装命令行）

### 第 1 步：创建 Worker

1. 打开 Cloudflare 控制台：<https://dash.cloudflare.com> 并登录。
2. 左侧菜单点 **Workers & Pages**（Workers 和页面）。
3. 点 **Create**（创建）→ 选 **Worker**（创建 Worker 应用）。
4. 名称填 `outfit-proxy`（或你喜欢的英文名，只能用小写字母、数字、连字符）。
5. 点 **Deploy**（部署）先拿到一个默认骨架 Worker。

### 第 2 步：粘贴代理代码

1. 进入刚创建的 `outfit-proxy` → 点 **Edit code**（编辑代码，或 Continue to project → Edit）。
2. 把编辑器里默认生成的代码**全部删掉**。
3. 打开本仓库 `worker/worker.js`，把里面**全部内容**复制粘贴进编辑器。
4. 点右上角 **Deploy**（保存并部署）。

> 代码是 ES Module 格式（`export default { fetch }`），当前 Cloudflare 新建 Worker 默认就是该格式，整段替换即可。

### 第 3 步：填入新 DeepSeek Key（密钥，不是代码）

1. 回到 Worker 详情页 → **Settings**（设置）→ **Variables and Secrets**（变量和密钥）。
2. 点 **Add variable**（添加变量）：
   - 名称（Name）：`DEEPSEEK_API_KEY`
   - 类型选 **Secret**（加密密钥，不要选普通 Text）
   - 值（Value）：粘贴你的新 DeepSeek API Key
3. 点 **Save**（保存），必要时再 **Deploy** 一次让密钥生效。

### 第 4 步：拿到 Worker 地址

1. Worker 详情页顶部复制分配到的域名，形如：
   `https://outfit-proxy.你的子域.workers.dev`
2. 浏览器直接打开这个地址，看到 **404 / Not Found** 或一段 JSON 报错就算在线（根路径本来没接口，属正常）。

### 第 5 步：前端接入（由开发侧完成）

- 线上：把 Worker 地址配为构建变量 `VITE_AI_PROXY_URL`（公开地址，不是 Key）；或直接写进 `src/lib/proxy-config.ts` 默认值。
- 本地：项目根 `.env` 写 `VITE_AI_PROXY_URL=https://outfit-proxy.你的子域.workers.dev`。
- 配好后：无痕无 Key 环境识衣 / 点评应能出结果；连打触发 429；断代理静默降级。

---

## 路径 B：Wrangler 命令行（备选）

```bash
npm i -g wrangler
wrangler login                       # 浏览器授权登录 Cloudflare
wrangler secret put DEEPSEEK_API_KEY # 粘贴新 Key
wrangler deploy                      # 在 worker/ 目录执行
```

部署后同样得到 `https://<name>.<子域>.workers.dev` 地址，按第 5 步接入前端。

---

## 限额与白名单（`worker.js` 顶部常量，可改后重新部署）

- 每 IP 每分钟 10 次；全站每日 500 次；超限返回 429。
- CORS 仅放行 `https://hkb-outfit.surge.sh` 与 `http://localhost:5199`。
- 请求体 ≤ 2MB，超出返回 413。

## 说明

- 计数存内存，Workers 实例隔离、重启清零，仅作轻量防滥用；不持久化。
- 前端在代理未配置时按服务不可用静默降级，不报错、不影响规则搭配、天气、衣橱与备份。
- 旧 DeepSeek Key 已在控制台吊销，不要填回；新 Key 只放在 Worker Secret。
