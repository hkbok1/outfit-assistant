# 国内云函数代理（阿里云 FC 事件函数）

`index.mjs` 是 event 格式函数：识衣 `/vision`、点评 `/stylist`、天气 `/weather`，服务侧带 Key 透传 DeepSeek / 和风。**Key 只存函数环境变量 `DEEPSEEK_API_KEY` / `QWEATHER_KEY`，不进前端、不进仓库。**

> 背景：Cloudflare `*.workers.dev` 默认域名在国内被 DNS 污染/阻断；本目录是国内直连备选方案。

## 目录文件

- `index.mjs`：函数主体，ESM 写法，`export const handler`；处理器填 `index.handler`。
- 运行时 Node.js 18+（全局 fetch 可用）。

## 一、阿里云函数计算 FC 部署（事件函数 + HTTP 触发器）

1. **注册与开通**：注册阿里云账号，完成个人实名认证；开通「函数计算 FC」。地域选离泉州近的华东（杭州）。
2. **创建函数**：控制台 → 函数计算 → **函数** → 创建函数，选 **事件函数**（Event Function，不要选 Web 函数）
   - 运行时：Node.js 18
   - 处理器（Handler）：`index.handler`
   - 超时：60 秒（识衣 15s、点评 8s，留余量）
   - 规格：默认 0.35 vCPU / 0.5 GB 即可；最小实例数 0（不常驻、不产生闲时费用）
3. **替换代码**：函数详情 → 代码页 WebIDE，把默认 `index.mjs` 内容全选删除，粘贴本目录 `index.mjs` 全文 → **部署代码**。
4. **环境变量**：配置 → 环境变量，新增
   - 名称 `DEEPSEEK_API_KEY`，值为新 DeepSeek Key（保密，不要提交进 Git）。
5. **HTTP 触发器**：触发器页签添加 **HTTP 触发器**，认证方式选「**No Authentication / 匿名访问**」（内测）；请求路径保持根 `/`，不加前缀。
6. **拿地址**：触发器公网 endpoint 形如 `https://<http-trigger-id>.<region>.fcapp.run`。浏览器打开根路径应返回 `Not Found`（根路径无接口，正常）。

## 二、事件格式兼容（代码已处理，无需自行改）

- **入参类型**：FC Node.js 内置运行时把 `event` 作为 **Buffer** 传入（官方说明：event 对象是 Buffer 类型，需自行转换）；`index.mjs` 的 `normalizeEvent` 先判类型：Buffer / 字符串先 `toString()` 再 `JSON.parse`，纯对象原样使用。若漏做这步（尤其把 Buffer 当对象直接读），`requestContext` 取不到，所有请求会统一落 404。
- FC 3.0 内置运行时：method 在 `requestContext.http.method`、path 在 `requestContext.http.path`（或 `rawPath`）。
- FC 2.0 / API 网关：method 在顶层 `httpMethod`、path 在顶层 `path`。
- `index.mjs` 两种结构都读取；headers 大小写不敏感；body 支持 base64（`isBase64Encoded`）。

## 三、路径对齐（重要）

- 代码精确匹配 `/vision`、`/stylist`、`GET /weather`（`type=now|3d&location=lat,lon`）。
- HTTP 触发器路径留根、不带前缀；若加了 `/prod/` 之类前缀，需在 `index.mjs` 路径判断里去掉该前缀。
- 前端代理基地址填函数域名根，如 `https://<id>.<region>.fcapp.run`，前端自动拼 `/vision`、`/stylist`。

## 三·一、天气代理（新增）

- 环境变量新增 `QWEATHER_KEY`（和风控制台个人项目 Key）；Host 固定 `nw4ewwcnq8.re.qweatherapi.com`。
- 前端只请求 `/weather`，不直连和风、不再含 Key。
- 验证：
  `curl -i -H "Origin: https://hkb-outfit.surge.sh" "https://outfit-proxy-efcmerkyvb.cn-hangzhou.fcapp.run/weather?type=now&location=116.4,39.9"`
  预期 200，返回和风 JSON（`code:"200"`、`now.temp`、`now.text`、`now.humidity` 等）。
- 未配 Key → 500 `weather_not_configured`；非白名单 Origin → 403；路径错 → 404。

## 四、本地自测（已通过）

`node --check index.mjs` 语法通过；13 组模拟事件分支均符合预期：

- OPTIONS 预检 → 204；GET 根路径 → 404；非白名单 Origin → 403；未配 Key → 500 `proxy_not_configured`；错路径 → 404。
- FC 3.0 形态事件（method/path 仅在 `requestContext.http` 下）同样通过。
- **JSON 字符串 / Buffer 入参与对象入参三种形态各跑一遍**，结果一致（FC Node 运行时真实入参为 Buffer）。

## 五、限额与说明

- 每 IP 每分钟 10 次；全站每日 500 次；超限 429。请求体 ≤2MB，超出 413。
- 计数存内存，函数实例隔离、冷启动清零，仅轻量防滥用。
- 默认 `*.fcapp.run` 域名官方标注仅供测试；正式商用需绑自定义域名（届时涉及 ICP 备案）。
- 代理未配置 Key 时返回 500 `proxy_not_configured`；前端按失败静默降级，不影响天气、规则搭配、衣橱与备份。
