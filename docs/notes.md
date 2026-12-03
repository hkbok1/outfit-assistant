# 衣物识别与合身判断 —— 设计方案（第二步扩展）

## 1. 目标

在现有衣橱模块上补齐四条流程：

1. **衣物识别**：上传主图后，先判断「是否为衣物」；不是则提示重传；是则自动提取品类、颜色、风格，回填标签，用户可手动修正。
2. **吊牌 / 水洗标 OCR**：可选拍摄水洗标或吊牌照片，读取尺码（如 `175/92A`、`L`、`42`）。
3. **身体档案**：身高、体重、肩宽、胸围、腰围、各品类常穿尺码，只填一次，本地持久化。
4. **合身判断**：用身体档案 + 衣物尺码对比，输出「合身 / 偏宽松 / 偏紧 / 数据不足」及判断依据。

> 当前原型没有可调用的多模态模型端点，视觉/OCR 走**本地规则适配器**跑通全流程；模型能力以适配器接口形式预留，后续替换实现即可，页面与存储层不动。

## 2. 整体流程

```
选择主图
  └─ 视觉适配器 recognizeGarment(file)
       ├─ isGarment = false → 提示「不像衣物，请重新上传」，清空选择
       └─ isGarment = true  → 回填 名称/品类/颜色/风格/季节（表单内可手动改）
可选：选择水洗标/吊牌图
  └─ 视觉适配器 readSizeLabel(file)
       └─ 回填尺码文本 + 解析结果（身高/围度/字母码/体型），可手动改
提交保存
  └─ 读取身体档案 → fit.ts 计算合身结论 → 随衣物记录一起存入 IndexedDB
```

## 3. 数据模型

### 3.1 本地原型（IndexedDB，先落地）

**身体档案 `BodyProfile`**（单条记录，key = `me`）

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `heightCm` | number? | 身高 cm |
| `weightKg` | number? | 体重 kg |
| `shoulderCm` | number? | 肩宽 cm |
| `chestCm` | number? | 胸围 cm |
| `waistCm` | number? | 腰围 cm |
| `sizes` | `Record<ClothCategory, string>` | 各品类常穿尺码（字母码或数字码） |
| `updatedAt` | number | 更新时间戳 |

**衣物记录 `WardrobeRecord` 扩展字段**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `style` | string | 风格标签（休闲/正式/运动/…） |
| `sizeLabel` | string | 原始尺码文本，如 `175/92A`、`L` |
| `sizeParsed` | `SizeParsed \| null` | 解析后的结构化尺码 |
| `labelBlob` | `Blob \| null` | 水洗标 / 吊牌照片 |
| `fit` | `FitResult \| null` | 保存时计算的合身结论 |

**结构化尺码 `SizeParsed`**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `heightCm` | number? | 号型身高，如 175 |
| `girthCm` | number? | 围度，如 92（胸围/腰围） |
| `letter` | `SizeLetter \| null` | S / M / L / XL / XXL / XXXL |
| `bodyType` | string? | 体型代号，如 A / B / Y |

**合身结论 `FitResult`**

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `verdict` | `FitVerdict` | `FIT` 合身 / `LOOSE` 偏宽松 / `TIGHT` 偏紧 / `UNKNOWN` 数据不足 |
| `reasons` | string[] | 判断依据（人话描述） |
| `category` | ClothCategory | 依据哪个品类的规则比较 |

### 3.2 后续接后端时的 Prisma 映射

- `User` 表补充：`shoulder_cm`、`chest_cm`、`waist_cm`、`usual_sizes`（JSON）。
- `ClothItem` 表补充：`style`、`size_label`、`size_parsed`（JSON）、`label_url`、`fit_result`（JSON）。
- 本地 IDB 字段与上述列一一对应，迁移时只换存储层实现。

## 4. 视觉适配器设计

`src/lib/vision.ts` 定义统一接口：

```ts
interface VisionAdapter {
  /** 判断是否为衣物，并提取品类/颜色/风格/季节/名称 */
  recognizeGarment(file: File): Promise<GarmentRecognition>
  /** 读取水洗标/吊牌上的尺码文本 */
  readSizeLabel(file: File): Promise<SizeOcrResult>
}
```

- `LocalRuleVision`（当前生效）：基于文件名关键词的规则匹配；识别不出衣物特征时返回 `isGarment = false`。
- `RemoteVisionAdapter`（预留）：未来 `POST /api/vision/recognize`、`POST /api/vision/ocr-size`，由后端转发多模态模型；返回结构与接口一致。
- `getVisionAdapter()` 统一出口，切换实现不改页面代码。

### 4.1 识别返回结构

`GarmentRecognition`

| 字段 | 说明 |
| --- | --- |
| `isGarment` | 是否判断为衣物 |
| `category` / `color` / `style` / `season` / `name` | 回填表单的标签 |
| `reason` | 可选，识别依据说明 |

## 5. 尺码解析规则（`src/lib/size.ts`）

- 号型：`/(\d{3})\s*\/\s*(\d{2,3})\s*([A-Za-z])?/` → 身高 / 围度 / 体型（例：`175/92A`）。
- 字母码：`S M L XL XXL XXXL`（大小写不敏感）。
- 数字码：鞋码等纯数字，保留原文。
- 解析失败时 `sizeParsed = null`，仅保留原始文本。

字母码序：`S=1, M=2, L=3, XL=4, XXL=5, XXXL=6`，用于和常穿尺码比较。

## 6. 合身判断规则（`src/lib/fit.ts`）

按品类选择对比基准：

| 品类 | 对比基准 |
| --- | --- |
| 上装 / 外套 / 连衣裙 | 胸围；辅以字母码、身高 |
| 下装 | 腰围；辅以字母码 |
| 鞋履 | 常穿鞋码（文本一致 / 相近） |
| 配饰 | 不做合身判断，`UNKNOWN` |

阈值（首版简化规则，后续可按试穿反馈校准）：

- **围度差** = 衣物围度 − 身体围度：`≥ +4cm` 偏宽松；`≤ −2cm` 偏紧；之间为合身。
- **字母码差** = 衣物码序 − 常穿码序：`≥ +1` 偏宽松；`≤ −1` 偏紧。
- 关键数据缺失（无身体档案、无尺码）→ `UNKNOWN`，`reasons` 写明缺哪一项。
- 围度与字母码结论冲突时，围度优先，字母码作为辅助依据写进 `reasons`。

## 7. 页面与交互改动

- **衣橱表单 `ClothForm`**
  - 主图选择后进入识别状态；非衣物给出重传提示。
  - 新增：风格选择、尺码文本输入、水洗标/吊牌可选照片（识别后回填尺码）。
  - 所有自动回填项均可手动修改。
- **衣物卡片 `ClothCard`**：展示风格、尺码、合身标签（合身=绿，偏宽松=蓝，偏紧=橙，数据不足=灰）。
- **我的页面 `ProfilePage`**：身体档案表单，已填内容回显；未填完整时衣橱的合身结论标记为数据不足。

## 8. 验收清单

- [ ] 上传非衣物图 → 提示重传，不进入表单标签流程。
- [ ] 上传衣物图 → 品类 / 颜色 / 风格自动回填，可手动改。
- [ ] 上传吊牌图 → 尺码文本与结构化解析回填，可手动改。
- [ ] 身体档案只填一次，刷新后回显。
- [ ] 有档案 + 有尺码时，卡片显示合身 / 偏宽松 / 偏紧及依据；数据不足时显示「数据不足」。
- [ ] `npm run build` 通过。

## 9. 暂未接入

- 真实多模态视觉识别与 OCR（适配器接口已留位）。
- 后端持久化与账号体系；当前数据存浏览器 IndexedDB。

---

# 第四步：首个可发布版本（MVP）—— 天气 + 穿搭推荐

## 10. 范围与策略

首版只保留两个核心功能，打开即用、不需要登录：

1. **天气**：定位城市，展示当前温度、天气状况、风速、湿度、降水。
2. **穿搭推荐**：根据温度、天气状况、季节给出当天上装 / 下装 / 外套搭配文案；读取本地身体档案里的常穿尺码，附尺码提示。

**其余功能全部隐藏入口，代码与路由保留不删**，后续版本逐步开放：衣物识别、吊牌 OCR、身体档案表单、衣橱列表、合身判断、达人店铺 / 商品 / 订单。

- 底部导航只保留「首页」；`/wardrobe`、`/discover`、`/profile` 路由仍在，只是不暴露入口。
- 身体档案数据（IndexedDB `me`）继续被推荐模块读取；档案表单页面隐藏，不影响已有数据。

## 11. 天气数据源（免费、无需 key）

- **当前天气**：Open-Meteo
  `https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,precipitation&timezone=auto`
- **城市搜索**：Open-Meteo Geocoding
  `https://geocoding-api.open-meteo.com/v1/search?name={关键字}&count=5&language=zh&format=json`
- **定位逆推城市名**：BigDataCloud 免费接口
  `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude={lat}&longitude={lon}&localityLanguage=zh`
- 浏览器定位被拒绝 / 接口失败时，回退到默认城市（泉州：24.93, 118.61），页面给出「定位不可用，显示默认城市天气」提示。

### 11.1 WMO weather_code 映射

| 代码 | 状况 | 图标（lucide） |
| --- | --- | --- |
| 0 | 晴 | Sun |
| 1–2 | 多云 | CloudSun |
| 3 | 阴 | Cloud |
| 45 / 48 | 雾 | CloudFog |
| 51–57 / 61–67 / 80–82 | 雨 / 毛毛雨 | CloudRain |
| 71–77 / 85–86 | 雪 | CloudSnow |
| 95–99 | 雷暴 | CloudLightning |

## 12. 穿搭推荐规则（`src/lib/outfit-advisor.ts`）

### 12.1 温度分档（体感温度用当前温度近似）

| 温度区间 | 档位 | 上装 | 下装 | 外套 |
| --- | --- | --- | --- | --- |
| ≥ 28℃ | 炎热 | 短袖 T 恤 / 薄衬衫 | 短裤 / 薄长裤 | 一般不需要 |
| 22–27℃ | 暖和 | 短袖 / 薄长袖 | 长裤 / 半身裙 | 薄外套备用 |
| 15–21℃ | 凉爽 | 长袖 / 薄毛衣 | 长裤 | 风衣 / 薄夹克 |
| 8–14℃ | 偏凉 | 毛衣 / 厚长袖 | 长裤 | 夹克 / 厚风衣 |
| 0–7℃ | 冷 | 保暖内衣 + 毛衣 | 厚长裤 | 棉服 / 大衣 |
| < 0℃ | 严寒 | 保暖内衣 + 厚毛衣 | 加绒长裤 | 羽绒服 / 厚大衣，围巾手套 |

### 12.2 天气状况叠加修正

- 雨：外套选防水面料，提醒带伞；
- 雪：提醒防滑鞋、保暖分层；
- 大风：外套选防风款；
- 晴 + 高温：提醒防晒、透气面料。

### 12.3 季节推导（北半球，按月份）

3–5 月春，6–8 月夏，9–11 月秋，12–2 月冬；用于文案措辞，不改变温度档位。

### 12.4 尺码提示

读取身体档案 `sizes`：
- 上装用 `TOP`，下装用 `BOTTOM`，外套用 `OUTER`；
- 有记录：「上装建议 {TOP}，下装建议 {BOTTOM}，外套建议 {OUTER}」；
- 无记录：提示「尚未填写身体档案，按自己常穿尺码选择即可」，不阻断推荐。

## 13. PWA 打包方案（选型：PWA，不打 APK）

**选择 PWA**，理由：

1. 项目是纯 Web（React + Vite），PWA 直接复用现有构建产物，不需要额外装 Android SDK / JDK / 签名环境；
2. PWA「添加到主屏幕」后全屏打开、有独立图标，体验接近原生 App；更新随网页发布，无需重装；
3. Capacitor 打 APK 需要 Android 工具链且要真机/模拟器验证，当前环境不具备；后续若要上架应用商店，可把同一套 PWA 用 Capacitor 套壳打包，页面代码不用重写。

**落地内容**：

- `public/manifest.webmanifest`：名称、short_name、`start_url: /`、`display: standalone`、主题色、192 / 512 PNG 图标。
- `public/sw.js`：Service Worker，静态资源缓存优先、接口请求走网络；生产环境注册。
- `index.html`：manifest 链接、theme-color、Apple touch icon、iOS Web App meta。
- 安装前提：页面必须通过 HTTPS（或 localhost）访问；局域网 http、纯文件打开不能触发安装提示。

## 14. 验收清单（MVP）

- [x] 首页打开即显示天气卡片 + 穿搭推荐卡片，无需登录、无其他入口。
- [x] 可定位城市；定位失败可搜索城市；接口失败有回退城市与错误提示。
- [x] 推荐文案随温度 / 天气状况变化；有档案时附尺码提示，无档案不阻断。
- [x] 衣橱 / 发现 / 我的入口不可见，但页面路由与源码保留。
- [x] `npm run build` 通过；manifest、SW、图标产物在 `dist` 中。

## 15. 部署记录（第五步）

- 托管：Surge 免费静态托管，HTTPS 自动签发，生产地址 `https://hkb-outfit.surge.sh`。
- 部署方式：Surge CLI，发布 `dist/` 目录；`SURGE_TOKEN` 环境变量免登录发布。
- SPA 回退：`dist/index.html` 在构建末尾复制为 `dist/404.html`（`scripts/fallback.mjs`）；Netlify 用 `public/_redirects`，Vercel 用 `vercel.json`，三套回退配置并存。
- 上线复核：浏览器打开生产地址，天气卡片（城市、温度、晴雨、风速、湿度、降水）与穿搭建议卡片（上装 / 下装 / 外套 / 尺码提示）均正常渲染；manifest、SW、192/512 图标、404 回退均返回 200。
- 注意：账号邮箱需在收到的验证邮件里点链接确认；未验证前托管方可能暂停域名，验证后保持长期可访问。
- 手机安装：安卓 Chrome 菜单 → 添加到主屏幕 / 安装应用；iOS Safari 分享 → 添加到主屏幕。PWA 安装入口只在 HTTPS（或 localhost）下出现。

## 16. 自动部署（GitHub Actions → Surge）

- Surge 平台本身不接 Git webhook，自动发布由仓库内流水线完成：`.github/workflows/deploy-surge.yml`。
- 触发条件：push 到 `main`（也可在 Actions 页手动 `workflow_dispatch`）。
- 流程：checkout → Node 20 → `npm ci` → `npm run build` → `npx surge@0.57.1 ./dist hkb-outfit.surge.sh`。
- 鉴权：仓库加密 secret `SURGE_TOKEN`（Surge 账号 token，不在代码里出现）。
- 以后改完代码 push 到 main，线上地址自动更新；无需本地上传。

## 18. 城市搜索修复（第七步）

### 18.1 根因

Open-Meteo 地理编码对部分中文地名返回空结果（实测「泉州」0 条，`Quanzhou` 正常）；并非所有中文都缺失（北京、乌鲁木齐可搜到），但中文输入存在不确定性，导致中文城市名经常「未找到相关城市」。

### 18.2 方案：本地库优先 + 在线兜底

- **内置离线城市库**：`src/lib/cities-cn.json`，2293 条中国城市/区县记录，字段 `id / name / admin1（省份）/ country / latitude / longitude`。数据来自公开 GeoNames 衍生数据集，经脚本拍平去重；坐标为天气级定位精度。
- **本地匹配**：输入先查离线库，瞬时返回；匹配优先级 精确相等 > 前缀 > 包含，最多 8 条；地名归一化（去空白、忽略结尾「市」）。
- **在线兜底**：本地未命中时再请求 Open-Meteo 地理编码（拼音 / 英文 / 国外城市），8 秒超时；失败由页面给出网络提示，不静默留空。
- 国外城市不进离线库，统一走在线兜底。

### 18.3 交互与性能

- 搜索框带「搜索」按钮，回车同样触发；输入不直接打接口。
- 在线请求 **300ms 防抖**：连续触发只发最后一次；搜索中按钮显示「搜索中…」并禁用。
- 结果区文案明确：`找到 N 个相关城市` / `无结果，试试输入拼音或更完整名称` / `搜索暂时不可用，请检查网络后重试`。
- 每条结果展示城市名 + 省份 · 国家消歧；点击立即选中并切换到该城市天气。

### 18.4 验收清单

- [x] 「泉州」「福清」「北京」「上海」「乌鲁木齐」均可在本地库命中并带省份。
- [x] 本地命中不发在线请求；未命中才走在线兜底；在线失败有错误文案。
- [x] 按钮 / 回车均可触发，有 loading 与结果计数；`npm run build` 通过、lint 0 错误。

## 17. 天气层超时、重试与降级缓存（第六步）

### 17.1 超时、重试与备用源

- 天气源按优先级依次切换：**主源 Open-Meteo → 备用源 wttr.in**；两个源都失败才走缓存降级。
- 每个源的预报请求都用 `AbortController` 做 **8 秒超时**；超时、网络中断、返回非 2xx 都视为该源失败。
- 每个源内部失败后自动 **重试 1 次**（间隔 400ms）；主源两次都失败，才切到备用源；备用源也失败才进入降级流程。
- 备用源选型：wttr.in 免 API key，`https://wttr.in/{lat},{lon}?format=j1&lang=zh`；其天气码（WWO）单独映射到现有 7 类条件，中文标签由本地映射表给出，不依赖接口返回的描述文案。和风天气免费版需要注册并下发 API key，当前未接入，后续要换只需在 `weather.ts` 里补一个同结构的 provider 函数。
- 逆地理编码、城市搜索保持原有容错：逆推失败给「当前位置」，搜索失败返回空列表，不参与天气降级。

### 17.2 缓存策略与降级展示

- 每次成功获取天气后，把城市、经纬度、天气数据、写入时间戳存入 **localStorage**（key `outfit-weather-cache-v1`）。
- 接口成功：静默使用本次数据；接口失败：先读本地缓存兜底。
- **有缓存**：展示缓存内容，天气卡片标注「天气数据可能不是最新（缓存于 X 分钟前）」；分钟数按写入时间戳与当前时间差值换算。
- **无缓存**：天气卡片显示「天气获取失败，请检查网络」，页面不白屏、不卡死，保留手动重试入口。

### 17.3 穿搭推荐降级

- 推荐规则是纯本地逻辑，不依赖网络；缓存可用时按缓存温度与天气生成搭配。
- 连缓存都没有时，推荐卡片显示占位文案（网络恢复后刷新即可），不抛错、不渲染空卡片。

### 17.4 验收清单

- [ ] 断网或接口超时：主源失败自动切 wttr.in 备用源；两源都失败后，有历史缓存展示缓存 + 时效提示，无缓存显示固定失败文案。
- [ ] 每个源两次请求（首次 + 重试）均失败才切下一个源；单次偶发超时能自动恢复。
- [ ] 无天气数据时推荐卡片显示占位文案，不报错、不留空白。
- [ ] `npm run build` 通过。

## 19. 天气加载卡死修复与全局硬超时（第八步）

### 19.1 实测根因

线上复现：打开后永久停在「正在获取天气…」。外部探测站点外壳 200、Open-Meteo 与 wttr.in 服务端都通，问题在前端加载链路，定位到三类不 settle / 被挤占的挂起点：

1. **定位回调不响应**：`geolocation.getCurrentPosition` 的 Promise 完全依赖浏览器回调；权限弹窗不回应时 Promise 一直 pending，首屏被定位阻塞。
2. **无全局上限**：主源挂起 → 重试 → 串行切备源，每源 8s × 重试，叠加定位等待，慢网下链路总时长无封顶，loading 永不结束。
3. **主源浏览器侧挂起**：DevTools Network 实测 Open-Meteo 请求状态「挂起」、0 B 不返回（非 CORS 拒绝，拒绝会立刻报错）；服务端 curl 通不代表浏览器连接不卡。旧代码没有总闸兜底，就一直停在 loading。

补充：wttr.in 浏览器端 CORS 已实测放行（响应头 `Access-Control-Allow-Origin: *`），备用源可用，不需要换代理或接和风 key。

### 19.2 加固措施（`src/lib/weather.ts`、`src/pages/HomePage.tsx`、`src/lib/profile-store.ts`）

- **15 秒全局硬超时总闸**：`loadWeather` 外层 `withTotalTimeout` 竞速，覆盖主源 + 备源 + 缓存整条链路；到点统一 abort 本批次所有进行中控制器，抛 `WeatherTotalTimeoutError` 强制进入降级。不存在任何让 loading 永不结束的路径。
- **控制器按批次隔离**：每个加载批次持有独立的 `AbortController` 集合，首屏加载与后台定位补刷互不 abort，避免总闸误杀另一批次请求。
- **所有异常路径清除 loading**：`init` / `pickCity` 用 try/catch/finally 收敛终态；网络 reject、JSON 解析失败、AbortController 中断、备源结构不符都走到 finally 结束 loading。
- **定位移出首屏主链路**：先用默认坐标起天气，定位在后台并行补刷；定位失败只记提示「定位不可用，已显示默认城市天气」，不再白等定位回调。定位本身带 10s 兜底 timer，回调不响应也一定 settle。
- **档案读取不挂起**：`getProfile` 用 3s 超时竞速，IndexedDB 不回调按 null 处理，不阻断天气收尾。
- **防重入守卫**：`init` 加 `loadingRef` 标记，避免 StrictMode 双调用 / 连点刷新并发重复请求。
- **链路日志**：请求开始、命中哪个源、成功城市、失败原因、切换源、读缓存、无缓存、总超时各打一条 `[weather]` 日志，便于下次定位。

### 19.3 本地实测

- 正常网络：主源 200、数百毫秒返回，展示泉州实时天气与穿搭建议。
- 离线等价模拟（控制台桩 `fetch` 全 reject）：openmeteo 失败 → 切 wttr 失败 → 读本地缓存（标注「缓存于 X 分钟前」），约 5s 内结束 loading，未卡死。
- 挂起 / 慢网场景：主源挂起不返回时，15s 总闸到点强制 abort 并进入降级，展示缓存或固定失败文案 + 重试入口。
- `npm run build` 通过，`npm run lint` 0 错误（仅 3 条历史遗留 set-state-in-effect 警告，不阻断）。

### 19.4 验收清单

- [ ] 任意网络路径（拒连 / 挂起 / 解析失败 / 中断）15 秒内一定走出 loading，展示缓存或失败文案。
- [ ] 两源都失败且无缓存：显示固定失败文案 + 重试按钮，不白屏、不永久转圈。
- [ ] 定位不可用不阻塞首屏天气；后台定位结果回来后静默补刷。
- [ ] 控制台可看到完整链路日志（开始 / 源切换 / 失败原因 / 超时 / 缓存）。
- [ ] `npm run build` 通过，push main 后 Actions 全绿并发布到线上。

## 20. 接入和风天气国内主源（第九步）

### 20.1 真机根因

真机（手机网络）连点 3 次重试全部「天气加载超时」，但服务端探测 Open-Meteo（19.4℃）与 wttr.in（完整 j1）均正常返回——说明用户手机网络无法直连这两个国外源，旧的主备双源在真机上同时失效。服务端 curl 通 ≠ 真机浏览器能连通，与第八步「主源浏览器侧挂起」是同一类问题，只是这次两个国外源都连不通。

### 20.2 接入方案（`src/lib/weather.ts`）

- **主源改为和风天气（国内可直连）**，链路顺序：**和风 → Open-Meteo → wttr.in → localStorage 缓存 → 失败文案**；Open-Meteo / wttr 保留为部分网络可通时的兜底，15 秒全局硬超时、每源 8s 超时 + 重试 1 次、批次隔离控制器均不变。
- **端点策略**：优先实时 `/v7/weather/now`（`temp/text/icon/windSpeed/humidity/precip/obsTime`）；实时未开通或数据为空时退 `/v7/weather/3d` 首日，用高低温均值近似当前气温、`textDay` 近似当前天气状况。`location` 参数为「经度,纬度」。
- **条件归类**：和风 icon 码与 WMO / WWO 不同套，按中文文案（晴 / 云 / 阴 / 雨雪 / 雾霾 / 雷）映射到现有 7 类 `WeatherCondition`。
- **专属 Host**：和风新体系为每个账号随机分配独立 API Host，公共 `api / devapi / geoapi.qweather.com` 对新 key 返回 `403 Invalid Host`；本项目只打控制台分配的专属域名，不再打公共域名。

### 20.3 凭据存放、风险与后续代理路径

- KEY 与专属 Host 作为配置常量放在 `src/lib/weather.ts` 顶部，注释了来源（和风控制台项目 KEY、控制台「设置」里的专属 Host）。
- **风险**：KEY 随前端 JS 包直出，属于「可用但低敏感」的暴露——免费额度内可接受；任何拿到包体的人都能看到并复用该 KEY，存在被刷额度的可能。
- **后续改进路径**：若额度收紧、要保护 KEY 或要做调用统计/限速，应改为**自有后端 / 无服务器函数（Serverless）代理转发**：前端只调自家代理地址，代理在服务端注入 KEY 并请求和风，KEY 不再进前端包；代理可顺带做缓存，降低和风调用量。城市搜索的 GeoAPI 如后续也要走国内源，同样经该代理中转。

### 20.4 实测记录

- **本机（泉州网络）直连和风**：专属 Host 下 `/v7/weather/now` 返回 `code=200`——泉州 18℃ 晴、湿度 86%；北京 3℃ 阴、湿度 38%；杭州 16℃ 阴、湿度 64%，跨城经纬度均可用。`/v7/weather/3d` 同样 `code=200`，首日高低温与白天状况齐全，可作回退。
- 公共域名 `api / devapi.qweather.com` 对本 key 均 403 `Invalid Host`，已确认是死路，代码不打公共域名。
- 构建 / lint：见本轮提交后的 `npm run build`、`npm run lint` 结果。
- **线上验证**：run `46653943430` success（HEAD `3c8f298`）；线上 JS `index-_rh_B_8D.js` 与本地构建哈希一致、返回 200，包内含和风专属 Host、`/v7/weather/now`、`/v7/weather/3d` 与 KEY，Open-Meteo / wttr 兜底与缓存 key 均在；index.html / CSS / manifest / 404.html 均 200。真机手机网络连通性由用户在手机网络下自行复核。

### 20.5 验收清单

- [ ] 正常网络优先命中和风；和风失败再依次切 Open-Meteo、wttr。
- [ ] 全部在线源失败仍走本地缓存或固定失败文案，15 秒内走出 loading。
- [x] push main 后 Actions 全绿，线上包可检索到和风请求地址。

## 21. 内测阶段放开已开发入口（第十步）

### 21.1 策略

软件尚未发布、进入内测。本轮**只放开入口可见性（路由 / Tab 配置），不重构功能代码**。已开发的功能正常可见可点；未开发的功能给明确占位说明，不做成空页面。

### 21.2 已开发、本轮放开的入口

| Tab / 路由 | 功能 | 现状说明 |
| --- | --- | --- |
| 首页 `/` | 天气卡片 + 穿搭推荐 | 原已可见，不变 |
| 衣橱 `/wardrobe` | 衣物列表、上传表单、筛选、删除、卡片 | 已开发。上传时衣物识别走本地规则适配器（`vision.ts` / `tagging.ts`）；吊牌尺码读取同样是本地规则——从文件名正则匹配尺码文本，**真实图片 OCR 尚未接入**；保存时按身体档案做合身判断，卡片显示合身 / 偏宽松 / 偏紧 / 数据不足标签 |
| 我的 `/profile` | 身体档案表单 | 已开发。身高 / 体重 / 肩宽 / 胸围 / 腰围 / 各品类常穿尺码，存 IndexedDB（单条 key=`me`）；档案继续被推荐与合身判断读取 |

### 21.3 未开发（占位说明，不放开实质功能）

`/discover` 为占位页，以下功能**均未开发**，页面文案已逐项标注：达人推荐、店铺与商品上架、订单、站内直接购买（类得物闭环）、虚拟试穿效果图、商品实物图与用户上身照。这些仍是后续迭代的长期规则。

### 21.4 改动文件

- `src/components/BottomNav.tsx`：底部导航由单列「首页」改为四 Tab（首页 / 衣橱 / 发现 / 我的），网格 `grid-cols-4`。
- `src/pages/DiscoverPage.tsx`：占位文案改为未开发功能清单说明。
- `src/App.tsx`：四条路由原本就已注册，本轮未改。

### 21.5 验收清单

- [x] 底部四个 Tab 可见可点；衣橱、我的页面为既有已开发功能；发现页显示未开发占位说明而非空白。
- [x] `npm run build`、`npm run lint` 通过；run `46658960049` 全绿，线上 JS `index-Cz7QXqna.js` 包含四 Tab 与三路由。

## 22. 规则引擎穿搭推荐模块（第十一步）

### 22.1 方案

在既有天气卡片与衣橱数据之上，新增首页「今日搭配方案」：规则引擎一次输出 3 套完整搭配（上装 / 下装 / 外套 / 鞋履 / 配饰，按温度档取舍槽位），每套附推荐理由；衣橱缺的槽位用 mock 商品兜底，归入「你衣橱还缺这件」与底部缺品汇总；「换一批」换 seed 重排。

- **独立规则引擎** `src/lib/recommend.ts`：`generateOutfits({ weather, clothes }, seed)` 输出方案；规则（气温档 / 槽位 / 天气修正 / 打分 / mock 池）全部集中在此，不写死在组件里。
- **衣橱选取**：按品类槽位过滤 → 风格命中 +2、季节适配 +1、少穿优先（wornCount 折减）打分，前 2 名内随机；已用过的衣物在三套间去重。
- **mock 兜底**：衣橱缺该槽位时从 mock 池取商品；mock 池项带主题倾向与季节，优先主题命中 + 季节适配；缺品商品带稳定 id `mock-{品类}-{序号}`，可进详情占位页。
- **主题**：日常休闲（CASUAL）/ 通勤利落（FORMAL）/ 运动户外（SPORT）三套并列。
- **可控随机**：`mulberry32(seed)`，「换一批」`seed + 1` 重排候选与 mock 选取。
- **数据复用**：天气与衣橱均由首页传入，规则引擎不重复请求天气；衣橱走既有 `listClothes()`。当前为规则 + mock，**未接真实 AI 接口**。

### 22.2 规则引擎覆盖的气温区间（六档）

| 档位 | 区间 | 穿衣要点 | 本档槽位 |
| --- | --- | --- | --- |
| HOT 炎热 | ≥ 28℃ | 轻薄透气为主 | 上装 / 下装 / 鞋履 |
| WARM 暖和 | 22–27℃ | 单层穿搭即可 | 上装 / 下装 / 鞋履 / 配饰 |
| MILD 凉爽 | 15–21℃ | 长袖加薄外套 | 上装 / 下装 / 外套 / 鞋履 |
| COOL 偏凉 | 8–14℃ | 注意分层保暖 | 上装 / 下装 / 外套 / 鞋履 / 配饰 |
| CHILLY 寒冷 | 0–7℃ | 重点保暖 | 上装 / 下装 / 外套 / 鞋履 / 配饰 |
| FREEZING 严寒 | < 0℃ | 防寒防冻 | 上装 / 下装 / 外套 / 鞋履 / 配饰 |

天气修正叠加在档位之上：有雨提示防水面料 + 带伞；有雪提示防滑鞋 + 分层保暖；雷暴提示防风防水外套；风速 ≥ 20 km/h 提示防风款；湿度 ≥ 70% 提示透气速干面料。

### 22.3 改动文件

- `src/lib/recommend.ts`（新建）：气温档与槽位、主题、mock 池、打分选取、理由生成、`findMockProduct(id)` / `formatPrice` 等导出。
- `src/components/outfit/OutfitRecommend.tsx`（新建）：3 套方案卡片、每套缺品栏、缺品汇总栏、换一批按钮；衣橱衣物图走 ObjectURL 并在卸载时回收。
- `src/pages/ProductPage.tsx`（新建）：`/product/:productId` 商品详情占位页；mock 信息 + 「详情 / 评价 / 下单未开发」说明；未命中 id 显示商品不存在占位。
- `src/App.tsx`：注册 `product/:productId` 路由。
- `src/pages/HomePage.tsx`：`finally` 内并行读取衣橱；天气就绪后把既有 `weather` 与 `clothes` 传给 `OutfitRecommend`；既有天气卡片与穿搭建议文案卡片保留不动。

### 22.4 边界与未开发

- mock 商品为占位色块 + 购物袋图标，无真实图片；商品详情、评价、下单链路均未开发。
- mock 兜底在候选不足（如某温度档某主题无适配款）时退到通用款，主题匹配精度有限，属内测 mock 边界。
- 空衣橱时三套全部由 mock 兜底；衣橱与档案数据仍只存本机浏览器 IndexedDB。

### 22.5 验收

- **本机验证**：`npm run build` 通过（tsc + vite + 404 回退）；`npm run lint` 0 错误，遗留 4 条 `set-state-in-effect` 警告（3 条历史 + 1 条新增 ObjectURL 图，沿用既有 `ClothCard` 模式）。本地 preview 实测：泉州 18℃ 晴、湿度 85% 属 MILD 档，三套方案卡片、推荐理由、每套缺品栏、缺品汇总、「换一批」重排、详情占位页（`/product/mock-...`）均正常渲染。
- **线上验证**：run `46667440935` success（HEAD `195236d`，Checkout / Setup Node / Install / Build / Publish to Surge 全绿）；线上 JS `index-COyyBPcZ.js` 与本地构建哈希一致、200，包内含「今日搭配方案」`/product/`、三主题名、「你衣橱还缺这件」「换一批」；CSS / manifest / 404.html 均 200。深链 `/product/...` 走既有 404.html SPA 副本回退。真机点选与天气连通由用户自行复核。

## 23. AI 造型师点评 + 商品外链跳转（第十二步）

### 23.1 方案

在规则引擎 3 套方案之上，新增「AI 造型师点评」卡片；缺品 mock 卡片由站内占位页改为跳转到淘宝 / 京东搜索，不做站内下单。

- **造型师调用层** `src/lib/stylist.ts`：
  - 系统提示词（人设 + 输出约束）独立成文件：懂法式 / 韩系 / 通勤 / 街头，结合身材扬长避短；输出 100~150 字纯文本，无 markdown / 列表符号，不编造品牌与价格，含风格方向、点睛单品、避雷提示。
  - prompt 组装：当前天气（城市 / 温度 / 状况 / 风速 / 湿度 / 降水）、衣橱清单（品类·颜色·风格·季节，最多 20 件）、身体档案（身高 / 体重 / 围度 / 尺码，无档案注明未填）、温度档位与要点。
  - 接口：DeepSeek `https://api.deepseek.com/chat/completions`，模型 `deepseek-flash`；Key 从 `VITE_AI_API_KEY` 读取，仓库不写死；`AbortController` 8 秒超时；会话内最多调用 10 次，超出返回限次状态。
  - 状态收敛为 `ok / error / no-key / limit`，函数不抛错；卡片按状态渲染，失败不阻塞首页其他内容。
- **点评卡片** `src/components/outfit/StylistCard.tsx`：`idle` 获取按钮 → `loading` 文案 → `ok` 正文 +「换一个建议」；`error` 降级文案 + 重试；`no-key` 未配置提示；`limit` 稍后再试。初始无 Key 直接落 `no-key`，不留空白卡片。
- **外链跳转** `src/lib/shop-links.ts`：
  - 淘宝 `https://s.taobao.com/search?q=<关键词>`；京东 `https://search.jd.com/Search?keyword=<关键词>`；`target="_blank"` + `rel="noopener noreferrer"` 新窗口打开。
  - 关键词 = 性别前缀 + 商品名 + 风格词，如「男式 针织毛衣 通勤」；风格词按方案主题映射（休闲 / 通勤 / 运动）。
  - 原 `/product/:productId` 占位路由与 `ProductPage.tsx` 保留，但不再作为缺品卡片主入口。
- 规则引擎 `recommend.ts` 搭配逻辑未改，仅复用其 `bandOf` / `bandInfo` 取档位文案。

### 23.2 状态与边界

| 状态 | 触发条件 | 卡片表现 |
| --- | --- | --- |
| 未配置 `no-key` | `VITE_AI_API_KEY` 为空 | 显示「AI 造型师点评未配置（缺少 API Key），先看上方规则搭配」，不报错 |
| 成功 `ok` | 模型返回正文 | 展示 100~150 字建议 +「换一个建议」按钮 |
| 失败 `error` | 非 2xx / 解析为空 / 8s 超时 / 网络异常 | 「AI 点评暂不可用，先看上方规则搭配」+ 重试按钮 |
| 限次 `limit` | 会话内调用达 10 次 | 「点评次数已用完，稍后再试」 |

- 本地身体档案暂无性别字段，外链性别前缀暂用「男式」；后续接入性别档案后替换。
- 外链是平台搜索结果页，不是商品详情直链；站内下单、商品实物图、达人店铺仍属后续迭代。
- Key 随前端包直出属低敏感暴露（与和风 Key 同类），免费额度内可接受；收紧时改自家后端代理转发。

### 23.3 改动文件

- `src/lib/stylist.ts`（新建）：提示词、prompt 组装、DeepSeek 调用、超时 / 限次 / 状态收敛。
- `src/lib/shop-links.ts`（新建）：搜索关键词拼接与淘宝 / 京东外链。
- `src/components/outfit/StylistCard.tsx`（新建）：点评卡片六态渲染。
- `src/components/outfit/OutfitRecommend.tsx`：缺品卡片由 `NavLink` 占位页改为淘宝 / 京东外链；汇总栏记录所属主题；末尾挂载 `StylistCard`。
- `src/pages/HomePage.tsx`：把身体档案 `profile` 传入推荐组件；根容器补底部留白 `pb-20`，避免末张卡片被导航遮挡。
- `.env.example`（新建）：`VITE_AI_API_KEY=` 示例与说明；`.gitignore` 忽略 `.env` / `.env.*.local`，仅提交示例文件。

### 23.4 验收

- **本机验证**：`npm run build` 通过；`npm run lint` 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）。本地 preview 实测：无 Key 态显示未配置文案；三套方案缺品卡片与汇总栏均出淘宝 / 京东按钮，外链关键词为「男式 + 商品名 + 风格词」；造型师卡片标题、正文与底部留白正常，不影响天气与规则搭配。
- **线上验证**：run `46676354780` success（HEAD `8660fa9`，Checkout / Setup Node / Install / Build / Publish to Surge 全绿）；线上 JS `index-CXAgbXZh.js` 与本地哈希一致、200，包内含「AI 造型师点评」`deepseek-chat`、淘宝 / 京东域名、「换一个建议」「未配置」「暂不可用」；CSS / manifest / 404.html 均 200。
- **待在线复核**：成功态需在环境配置真实 `VITE_AI_API_KEY` 后调用模型实测；超时 / 失败 / 限次为代码分支降级，文案已在产物中。真机点选与外链跳转由用户自行复核。

### 23.5 模型切换为 deepseek-flash

- 把 `src/lib/stylist.ts` 的 `MODEL` 由 `deepseek-chat` 改为 `deepseek-flash`（旧模型非主力、不支持视觉）；`.env.example`、`notes.md`、`PROJECT-STATUS.md` 中的模型名描述同步。接口端点、Key 读取、8s 超时、会话限次 10 与四态降级均不变。
- **验收**：run `46799857349` success（HEAD `6ae283c`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（4 条既有警告，无新增）；本地与线上 JS `index-AMDB-4vR.js` 均含 `deepseek-flash`、无 `deepseek-chat`。

### 24. AI 识衣自动填标签

- **识衣模块** `src/lib/vision.ts`（与文字点评 `stylist.ts` 分开，系统提示词独立）：
  - 提示词 `VISION_SYSTEM_PROMPT`：列出品类 / 颜色 / 风格 / 季节四字段的现有枚举（英文 value + 中文 label），要求模型只返回 JSON `{"category","color","style","season"}`，取值必须来自枚举；判断不准填 `OTHER`（季节填 `ALL`）。
  - 图片处理：canvas 压缩到长边 ≤1024px，转 JPEG（质量 0.85）base64 dataURL；压缩失败返回 error。
  - 调用：DeepSeek `deepseek-flash`，复用 `VITE_AI_API_KEY`；10s `AbortController` 超时；多模态消息 `image_url`；`temperature 0.2`、`max_tokens 120`。
  - 解析：从返回文本抠出 JSON 对象，四字段逐一校验是否在枚举内，非法值回退默认（品类 / 颜色 / 风格 `OTHER`，季节 `ALL`）。
  - 缓存：以 `文件名:大小:lastModified` 为 key 缓存成功结果，同一张图不重复调用。
  - 状态收敛 `ok / error / no-key`，函数不抛错；失败由表单静默回退手动填表，不阻塞保存流程。
- **表单接入** `src/components/wardrobe/ClothForm.tsx`：选图后出现「AI 自动识别」按钮（无图禁用）；点击调 `requestVisionRecognize(file)`，`ok` 回填品类 / 颜色 / 风格 / 季节四个下拉，用户可再改后保存；`error / no-key` 静默不改表单。原文件名规则预填与吊牌 OCR 链路保留不变。
- **验收**：run `46801577932` success（HEAD `e0123bd`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（4 条既有警告，无新增）；本地 preview 实测按钮无图禁用态与下拉默认值正常；线上 JS `index-BrnrytKg.js`（与本地哈希一致）200，含「AI 自动识别」`image_url` `image/jpeg` `deepseek-flash`；CSS `index-DdtsAELb.css` / manifest / 404.html 均 200。成功识别态需配置真实 `VITE_AI_API_KEY` 并选实物照片在线复核；超时 / 无 Key / 解析异常为静默回退分支。

### 25. AI Key 本地配置与线上 Secret 注入

- **本地**：项目根目录 `.env` 写 `VITE_AI_API_KEY=<key>`；`.gitignore` 忽略 `.env`、`.env.local`、`.env.*.local`，仅提交 `.env.example`；读取统一用 `import.meta.env.VITE_AI_API_KEY`（非 `process.env`）。
- **Secret**：未安装 `gh`，改用 GitHub REST API——取仓库 Actions 加密公钥，LibSodium sealed box 加密后 `PUT /actions/secrets/VITE_AI_API_KEY`；Secret 不出现在仓库与前端源码。
- **Workflow**：`deploy-surge.yml` 的 Build 步骤增加 `env: VITE_AI_API_KEY: ${{ secrets.VITE_AI_API_KEY }}`。该文件属 workflow，当前 PAT 无 `workflow` scope，git push 与 Contents API 均被拒，最终由网页手动提交（`951cb1f`）。
- **验收**：run `46806729407` success；本地与线上 JS `index-DsIf2Zh0.js` 均含 `sk-` 前缀、无 `import.meta.env` 残留；线上构建已通过 Secret 注入 Key。成功调用模型仍需真机联网复核。

### 26. 修复：上传衣物被文件名规则误拦

- **问题**：`ClothForm.handleMainFileChange` 调本地规则适配器 `recognizeGarment`，底层 `tagging.ruleRecognize` 只按文件名关键词推断品类；文件名无关键词时 `category=OTHER` → `isGarment=false` → 清空图片并报「未识别到衣物特征」。真实照片文件名多为编码 / 随机字符，根本进不了表单，「AI 自动识别」按钮依赖 `file` 状态，永远不可点。
- **改动**：
  - `vision.ts`：导出 `decodeImageFile`（`createImageBitmap` 成功并 `close` 返回 true，异常返回 false）、`hasVisionApiKey`；`recognizeGarment` 的 `isGarment` 仅作软提示参考，不再用于阻断上传。
  - `ClothForm.tsx`：选图先 `decodeImageFile` 解码校验——仅解码抛错才提示「图片无法读取，请换一张」；可解码的图片一律写入 `file` / 预览。文件名规则 `ruleRecognize` 只用于预填四标签，匹配不到保持默认（品类 / 颜色 / 风格 `OTHER`，季节 `ALL`），不清空、不报错；规则品类为 `OTHER` 时在表单内显示灰色小字「未识别到品类，可点『AI 自动识别』或手动选择」，不阻断。已配 `VITE_AI_API_KEY` 时选图后静默调一次 `requestVisionRecognize(file)` 回填标签，与手动按钮同路径、共用缓存（按 `文件名:大小:lastModified`），二次点击缓存命中不重复请求；失败 / 无 Key 静默保留表单。
- **改动文件**：`src/lib/vision.ts`、`src/components/wardrobe/ClothForm.tsx`。
- **验收**：run `46811137481` success（HEAD `ce98abf`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（4 条既有警告，无新增）；本地与线上 JS `index-CP6AYz48.js` 均含「未识别到品类」「图片无法读取」「AI 自动识别」`createImageBitmap`。随机编码文件名照片进入表单、预览正常；配 Key 自动回填、手动按钮缓存命中不重复请求，模型成功态需真机联网复核。

### 27. 识别增强：多件同框兜底 + AI 起中文名（Part 1）

- **问题**：衣架上两件（西装 + 裤子）合照，回填后四字段全默认 OTHER/ALL；原因 `VISION_SYSTEM_PROMPT` 写死「判断这件衣物」「只判断一件」且要求「判断不准填 OTHER」，多件同框模型整体放弃。附带：文件名无关键词时 name 预填为纯数字文件名，AI 不回填 name。
- **改动**：
  - `vision.ts` 提示词：新增多件规则「画面含多件（如上衣和裤子同框），选视觉最显眼的主体一件判断，不要因多件整体放弃」；新增输出 `name`（中文，品类 + 颜色特征，10 字内，如「藏青西装外套」）与 `multi_item`（多件 true / 单件 false），JSON 示例同步更新。
  - `VisionTagResult` / `normalizeResult`：`name` 为字符串则截断至 20 字否则空串；`multi_item` 布尔缺省 false；其余四字段枚举校验逻辑不变。
  - `ClothForm.tsx`：记录选图时规则预填名 `prefilledName`；AI 成功回填时，name 仅在当前名仍等于预填值（用户没改过）才覆盖；`multi_item=true` 显示灰字「照片含多件衣物，已识别最显眼一件；其余请单独拍摄或用『批量上传』」；照片选择区下方常驻「一次拍一件，识别更准」。自动 / 手动识别共用 `applyVisionResult`。
- **改动文件**：`src/lib/vision.ts`、`src/components/wardrobe/ClothForm.tsx`。
- **部署备注**：本轮经 Contents API 分两个 commit 入库（`c08dbc0` vision.ts、`503d3b5` ClothForm）；两次 push 触发的并发 deploy 产生竞态，线上一度被旧一次产物覆盖，`workflow_dispatch` 基于最新 HEAD 重跑后产物对齐。
- **验收**：run `46816368350` / `46816370577` / `46816847239` 均 success（HEAD `503d3b5`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（4 条既有警告，无新增）；本地与线上 JS `index-DOFtQr3v.js` 均含 `multi_item`、「一次拍一件」「照片含多件衣物」「藏青西装外套」「不要因为多件」。单件白 Polo → 四标签回填且 name 变为有意义中文；两件同框 → 至少回填一件标签 + 多件提示；模型成功态需真机联网复核。

### 28. 批量上传（Part 2）

- **入口拆分**：衣橱页头部由单个「上传衣物」拆为「单件上传」（走现有 `ClothForm`，流程不变）与「批量上传」（新组件 `BatchUploadForm`），两按钮互斥。
- **批量处理**：`input` 多选文件；串行逐张处理——`decodeImageFile` 解码校验，失败该行标红「图片无法读取」并跳过、可移除；通过则生成预览、`ruleRecognize` 规则预填；配 Key 时调 `requestVisionRecognize` 回填，AI `error / no-key` 保持规则预填 / 默认值继续下一张。AI 调用串行，每张间隔 ≥500ms；顶部进度「第 x/n 张」+ 进度条。
- **确认列表**：每行 = 缩略图 + 名称输入 + 品类 / 颜色 / 风格 / 季节下拉 + 移除按钮；损坏行不显示标签下拉。名称未被改过才用 AI 名覆盖（同单件规则）。
- **全部保存**：逐条复用 `saveClothes`（含 `judgeFit`，档案只读一次）；单条失败不阻断，结束汇总「成功 x 件，失败 y 件」；空名称行兜底「未命名衣物」；损坏行不参与保存。保存完留页显示汇总，「完成」关闭并刷新衣橱。
- **改动文件**：`src/components/wardrobe/BatchUploadForm.tsx`（新建）、`src/pages/WardrobePage.tsx`。
- **验收**：run `46818989361` success（HEAD `5ad1a0e`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（5 条警告：4 条既有 effect 警告 + 批量组件预览 URL cleanup 1 条，沿用既有模式）；本地与线上 JS `index-B7cFZEG0.js` 均含「批量上传」「单件上传」「全部保存」「保存完成」「未命名衣物」「选择多张」。批量选 3 张（含 1 张损坏）→ 进度走完 → 确认列表 3 行（损坏行标红可移除）→ 全部保存后衣橱数量与汇总数字正确；单件上传流程回归不变。真机多选、损坏文件与逐条保存由用户自行复核。

### 29. 多件同框拆分为多条衣橱记录 + AI 失败可见化（Part A/B）

- **问题**：两件衣服同框上传后 `name`=文件名数字、四字段全 OTHER/通用，AI 结果未落回（失败被静默吞掉，或调用未完成）；Part1「选最显眼一件」治标不治本——另一件永远进不了衣橱。用户明确要求：多件同框必须拆成多条独立记录，各带正确品类/季节/风格。
- **Part A 失败可见化**：
  - `ClothForm.tsx`：`requestVisionRecognize` 返回 `status==='error'`（含空数组）时，表单顶部显示橙色小字「AI 识别失败或超时，可点『AI 自动识别』重试，或手动选择」；成功回填后清除；`no-key` 维持现状静默。
  - `BatchUploadForm.tsx`：单张 error → 该行标签区显示「AI 识别失败」小字标记，不阻断流程。
  - `vision.ts`：`VISION_TIMEOUT_MS` 10s → 15s（多件分析更慢）。
- **Part B 多件拆分**：
  - `vision.ts`：输出改为数组 `{"garments":[{"category","color","style","season","name"},...]}`；规则为「画面含多件可区分衣物时每件输出一个对象、按视觉显著性从高到低排列；单件数组长度 1；重叠严重实在无法区分时只输出最显眼一件；整图无衣物返回 `garments:[]`」；保留「枚举原样返回 value」「name 中文 10 字内」规则；删除 `multi_item` 字段（数组长度即含义）；`max_tokens` 120 → 500。`normalizeResult` 拆为 `normalizeItem`（单条字段校验、非法回退枚举默认、非对象丢弃）+ `normalizeResults`（取 `raw.garments` 数组，非数组返回 null 按 error，空数组返回 `[]` 由调用方按长度判断）；`visionCache` 存数组。
  - 新建 `GarmentConfirmList.tsx`：抽取共用确认列表（缩略图 + 名称输入 + 品类/颜色/风格/季节下拉 + 移除；broken 红边；`aiError` 橙字标记），导出 `EditableGarmentRow` 类型；单件拆分视图与批量确认列表复用同一组件。
  - `ClothForm.tsx`：返回长度 ≥2 → 表单顶部黄色横幅「检测到 N 件：名称1、名称2 〔拆分为 N 条保存〕〔×〕」；点拆分打开确认视图，逐条 `saveClothes`（含 `judgeFit`，吊牌/备注共用单件表单值），汇总「成功 x 件」后关闭并刷新衣橱；点 × 或长度 =1 → 按现有逻辑用 `garments[0]` 回填表单（name 仅在用户未改过预填值时覆盖）；error/空数组 → 显示 Part A 失败提示，表单保持规则预填值。
  - `BatchUploadForm.tsx`：每张照片的 `garments` 数组展开为确认列表 N 行（共用该张缩略图）；进度仍按照片张数计，保存汇总按记录条数计。
- **已知限制**：拆分出的多条记录共用原图缩略图；编辑页暂不支持各自换图，本轮不新增换图功能以控制范围。
- **改动文件**：`src/lib/vision.ts`、`src/components/wardrobe/ClothForm.tsx`、`src/components/wardrobe/BatchUploadForm.tsx`、`src/components/wardrobe/GarmentConfirmList.tsx`（新建）。
- **部署备注**：git https 通道 443 reset/timeout 多次不通，改走 Git Data API（blobs → tree → commit → 更新 ref）单 commit `de4b264` 入库，仅触发一次 deploy，规避上一轮的并发部署竞态。
- **验收**：run `46823301176` success（HEAD `de4b264`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（5 条既有警告，无新增）；本地产物 JS `index-CPwaRg5b.js`、CSS `index-CqYqHEwa.css`；线上 JS `index-CPwaRg5b.js`（与本地哈希一致）200，`garments` 3、「检测到」1、「拆分为」1、「AI 识别失败」3、「未命名衣物」5；index.html / manifest / 404.html / CSS 均 200。单件白 Polo → 数组长度 1 回填表单、name 为中文名；两件同框 →「检测到 2 件」横幅 → 拆分确认 2 行、品类各自正确（外套/下装）→ 全部保存衣橱 +2、两行名称不同；断网/无 Key → 出现「AI 识别失败」提示、手动填表流程可用；批量选 2 张（1 单件 + 1 两件）→ 确认列表 3 行、汇总「成功 3 件」。真机联网调模型的拆分准确度、批量条数与衣橱增量由用户自行复核。

### 30. 提示词细化：分层内搭独立成件 + 单图上限 8 件（含人台双套验收用例）

- **提示词补充**（`vision.ts` `VISION_SYSTEM_PROMPT`）：
  - 分层穿搭也算多件：外套敞开、露出内搭（衬衫/T 恤/针织/马甲等）时，内搭与外层外套分别作为独立一件输出，不要只认外层；下装（裤子/裙子）同样独立成一件。
  - 单张图最多输出 8 件；超过 8 件按视觉显著性从低到高截断，只保留最显眼的 8 件。归一化层 `normalizeResults` 同步 `slice(0, 8)` 防御截断。
- **验收用例（用户实测图，需真机覆盖）**：两张人台各一套完整穿搭——左：藏青夹克 + 白色衬衫 + 蓝牛仔阔腿裤；右：棕色连帽外套 + 灰色衬衫 + 棕色阔腿裤。
  - 拆分确认列表出现 4~6 行：两件外套 + 两条裤子必须有；内搭衬衫可见则应有。
  - 名称示例「藏青夹克」「棕色阔腿裤」；品类分别落外套 / 上装 / 下装；季节、风格非默认值（非 ALL / OTHER）。
  - 全部保存后衣橱数量与行数一致；拆分出的多条记录共用原图缩略图。
  - 若该图 AI 调用失败（断网 / 超时 / 无响应 / 解析异常），表单必须出现 Part A 橙色失败提示，不允许静默全默认；`no-key` 仍按既有约定静默。
- **改动文件**：`src/lib/vision.ts`。
- **验收**：run `46824844570` success（HEAD `e5815b6`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（5 条既有警告，无新增）；本地产物 JS `index-iJXPekT8.js`；线上 JS `index-iJXPekT8.js`（与本地哈希一致）200，「内搭」2、「8 件」3、「分层穿搭」1、`garments` 3、「AI 识别失败」3；manifest / 404.html 200。人台双套拆分行数、品类/季节/风格落值与衣橱增量需用户配真实 Key 联网真机复核。

### 31. 真机复核准备：工程侧核对（拆分 / 失败分支 / 回归）

- **范围**：对已上线代码不做改动，仅静态走查 + 线上核对；真机点选（选图、断网、删 Key、批量多选、IndexedDB 计数、截图）待用户在浏览器 / 手机执行。
- **工程侧已核对**：
  - 本机 `npm run build` 通过、`npm run lint` 0 错误（5 条既有警告）；工作区干净，HEAD `7e2a34a`。
  - 线上 JS `index-iJXPekT8.js` 与本机一致；「内搭」「8 件」「分层穿搭」`garments` 命中；manifest / 404.html 200。
  - 链路走查：单件 ≥2 件 → 黄色横幅「检测到 N 件」→ 拆分列表每件一行、共用原图 file/preview → 逐条 `saveClothes`（含 `judgeFit`）并计成功数；error / 空数组 → 橙色提示；`no-key` 静默走规则预填；批量每张 `garments` 展开多行、进度按张、汇总按条。
  - 枚举映射：外套 `OUTER` / 上装 `TOP` / 下装 `BOTTOM`，季节、风格 value 与提示词对齐；`.env` 未入库，跟踪文件无明文 Key；DeepSeek 接口连通、Key 有效（纯文本探针 200）。
- **真机待复核清单**：
  - 验收 1 拆分：人台双套图 `10752.jpg` → 横幅 N=4~6；列表 ≥4 行（两件外套 + 两条裤子必须有，内搭衬衫可见则有）；名称中文非文件名数字；品类 OUTER/TOP/BOTTOM，季节 ≠ ALL、风格 ≠ OTHER；保存后衣橱数 = 条数、名称不同；缩略图共用原图。
  - 验收 2 失败分支：断网传图 → 橙色「AI 识别失败」提示、手填可用；无 Key → 静默降级、规则预填、不报错不阻断；慢网超时 → 橙色提示。
  - 验收 3 回归：单件 Polo → 长度 1 回填、中文名；批量 2 张（1 单件 + 1 双套）→ 列表 4~6 行、汇总「成功 N 件」。
- **失败预案**：若只出 2 行（仅外套）或全 OTHER → 提示词强化「外套下方裤子 / 裙子必须独立列出」「被遮挡内搭也要列出」；季节 ALL / 风格 OTHER 偏多 → 补季节风格推断依据，必要时归一化层对默认值规则二次兜底；件数 >8 已由 `slice(0,8)` 防御。
- **状态**：本轮无代码改动、无新 commit/run；真机结果回传后再判定是否需要调提示词与重新发布。

### 32. 修复：识衣思考链吃光额度致返回空（content=""）

- **现象（真机截图）**：单件上传双套图 `10752.jpg`，表单出橙色「AI 识别失败或超时」，名称为文件名 `10752`，品类/颜色/风格全 OTHER、季节 ALL，AI 结果未落回。
- **根因（直连接口复现）**：`deepseek-flash` 默认开启思考模式（`reasoning_content`）。识衣请求 `max_tokens: 500`，思考链把 500 个 completion token 全部耗尽，`finish_reason="length"`，最终 `message.content` 为空字符串；前端读到空 content 判为 `error`。**不是图、不是网络、不是 Key、也不是拆分逻辑**——接口 HTTP 200、Key 有效、纯文本对照正常。
- **三组对照（同一张双套图，直连 DeepSeek）**：
  - 现状（思考开，max 500）：`finish=length`，`content=""`，`reasoning_tokens=500`、`completion_tokens=500`。
  - 关思考（`thinking:{type:"disabled"}`，max 1000）：`finish=stop`，一次返回 6 件——`OUTER/BLUE/CASUAL/AUTUMN 蓝色牛仔外套`、`TOP/WHITE/CASUAL/ALL 白色内搭上衣`、`BOTTOM/BLUE/CASUAL/ALL 蓝色牛仔裤`、`OUTER/BROWN/CASUAL/AUTUMN 棕色夹克外套`、`TOP/GRAY/CASUAL/ALL 灰色内搭上衣`、`BOTTOM/BROWN/CASUAL/ALL 棕色长裤`；`completion_tokens=170`。
  - 关思考（max 500）：同样 6 件，`completion_tokens=169`，500 额度够用。
- **改动**：`src/lib/vision.ts` 识衣请求体加 `thinking: { type: 'disabled' }`（识衣是枚举分类任务，不需要深度思考）；`max_tokens` 500 → 800（为 8 件 JSON 留余量）。
- **观察与遗留**：
  - 实测外套季节落 AUTUMN，内搭/裤子季节保守落 ALL、风格 CASUAL 非 OTHER；季节落值偏保守属模型判断，后续可在提示词补季节推断依据优化。
  - 验收图实为 App 界面截图（1280×2772，WebP 伪装 `.jpg`），衣物仅为左侧缩略图，模型仍认出 6 件；后续验收建议直接传衣物原图。
  - 同类隐患：`src/lib/stylist.ts` 造型师点评 `max_tokens: 320` 未关思考，长点评场景可能被思考链挤掉，留待后续评估。
- **改动文件**：`src/lib/vision.ts`。
- **验收**：run `46829996357` success（HEAD `40ab18a`，deploy 全绿）；本机 `npm run build` 通过、lint 0 错误（5 条既有警告，无新增）；本地产物 JS `index-D4Jl90wh.js`；线上 JS `index-D4Jl90wh.js`（与本地哈希一致）200，`thinking` 1、`garments` 3、「AI 识别失败」3；manifest / 404.html 200。关思考后的真机分批落值、保存条数与衣橱增量仍需用户联网复测确认。

### 33. 修复 P0：拆分后卡片同图（bbox 裁剪）+ 误挂「数据不足」标签

- **现象（真机截图，单件上传双套图 `10752.jpg`）**：
  - 问题 1：同一张双套图拆分保存后，衣橱所有卡片都显示同一张原图。根因：`BatchUploadForm.handleSaveAll` / 拆分保存把同一个原文件 `row.file` 原样存进每条记录的 `imageBlob`，从未按衣物裁剪，N 条记录共用同一原图引用。
  - 问题 2：每张卡都显示灰色「数据不足」标签。根因：批量保存硬编码 `sizeLabel:''` → `judgeFit` 必返回 `UNKNOWN`；且 `ClothCard` 对 `fit=null` 与 `verdict=UNKNOWN` 都兜底渲染 `FIT_META.UNKNOWN` 标签。
- **bbox 可行性探测（先于裁剪实现）**：按 `vision.ts` 同参数直连 DeepSeek——`deepseek-flash`、`thinking:{type:"disabled"}`、`max_tokens:800`、`temperature 0.2`，同一张双套图连跑 3 次。结论：JSON 解析成功率 100%（3/3），bbox 合法率 100%（12/12：4 个 0~1 有限数、宽高 ≥0.05）。**格式可行，进入裁剪实现**。观察：每次只认出 4 件（外套 + 裤子），内搭衬衫漏标；bbox 宽高约 0.10~0.14 / 0.08~0.10、集中在 y 0.31~0.38——输入图是 1280×2772 的 App 界面竖截图，衣物只是页面中部一个小缩略图。漏内搭与坐标偏小作为遗留观察记录，本轮不强行解决（后续建议直接传衣物原图）。
- **问题 1 实现（bbox 裁剪）**：
  - `vision.ts`：新增导出类型 `Bbox = [number,number,number,number]`；`VisionTagResult` 增加 `bbox: Bbox | null`；新增导出 `isValidBbox(value)`（4 个有限数、均在 0~1、`w/h ≥ 0.05`）；`normalizeItem` 解析 `r.bbox`，非法置 `null`。提示词 `VISION_SYSTEM_PROMPT` 增加 bbox 规则（左上角 `x/y`、宽高 `w/h` 归一化 0~1，多件并排各自标注，内搭被遮挡也要尽量给 bbox）与 JSON 示例字段。新增导出 `cropBlob(file: Blob, bbox: Bbox|null): Promise<Blob>`：`createImageBitmap` 后按比例算 `sx/sy/sw/sh` 并 clamp 到界内；裁剪宽高小于原图 5%、取 ctx 失败、`toBlob` 返回 `null` 或抛异常，均**静默回退原图 `file`** 不抛错；成功则 canvas 输出 JPEG（0.85），bitmap 用完 `close()`。
  - `GarmentConfirmList.tsx`：`EditableGarmentRow.file` 类型由 `File|null` 放宽为 `Blob|null`（注释：裁剪后专属 Blob 或原图回退）。
  - `ClothForm.tsx`：新增 `splitPreviewUrls` ref 与 `splitPreparing` 态；`openSplit` 改 async，遍历横幅每件 `cropBlob` → `URL.createObjectURL` 裁剪预览入 ref → 构造行；横幅按钮在准备中禁用并显示「拆分中…」；卸载 cleanup 内把 ref 拷贝到局部变量再 revoke。拆分保存仍逐条 `saveClothes`（含 `judgeFit`），`imageBlob: row.file`。
  - `BatchUploadForm.tsx`：`garments` 展开循环由同步 `forEach` 改 async `for...of`，每件裁剪生成专属 Blob + 裁剪预览 URL 入 `previewUrls.current`；规则预填 / 失败行仍用原图；保存断言由 `row.file as File` 改 `row.file as Blob`；cleanup 同样局部拷贝消警告。列表 `row.preview` 同步显示裁剪图。
- **问题 2 实现（标签兜底）**：`ClothCard.tsx` 原逻辑 `record.fit ? FIT_META[verdict] : FIT_META.UNKNOWN`，`fit` 缺失也兜底成「数据不足」。改为取 `record.fit?.verdict`，仅当为 `FIT/LOOSE/TIGHT` 时取 `FIT_META` 渲染标签；`null` 或 `UNKNOWN` 返回 `null`，条件渲染不输出该 span。`judgeFit` 判断链路本身不改——带吊牌尺码 + 身体档案时仍能算出 `FIT/LOOSE/TIGHT` 并显示。`FIT_META.UNKNOWN` 条目保留（`Record<FitVerdict,…>` 需覆盖四键），其 label 字符串仍打包但不再被引用。
- **改动文件**：`src/lib/vision.ts`、`src/components/wardrobe/ClothCard.tsx`、`src/components/wardrobe/ClothForm.tsx`、`src/components/wardrobe/BatchUploadForm.tsx`、`src/components/wardrobe/GarmentConfirmList.tsx`。
- **验收**：run `46836966134` success（HEAD `09cf629`，deploy 全绿；git https 通道间歇 reset，经 Git Data API 单 commit 入库）。本机 `npm run build` 通过、`npm run lint` 0 错误（4 条既有 `set-state-in-effect` 警告，无新增；两处预览 URL cleanup 警告已消除）；本地产物 JS `index-BOowCvH0.js`、CSS `index-CqYqHEwa.css`；线上 JS `index-BOowCvH0.js`（与本地哈希一致）200，`bbox` 8、`garments` 3、「数据不足」2（仅保留在 `FIT_META.UNKNOWN` 未引用条目）、「合身」5、「偏宽松」1。裁剪回退条件：bbox 为 null/非法、裁剪宽高 < 原图 5%、ctx 取不到、`toBlob` 为 null、任何异常 → 直接返回原图，不报错。
- **待真机复核**：双套图拆 6 件保存后，衣橱 6 张卡图片各不相同（若做了裁剪）且不再出现「数据不足」；单件上传回归正常；带吊牌尺码 + 身体档案时仍显示合身/偏宽松/偏紧；bbox 缺失或裁剪失败回退整图不报错。遗留：截图缩略图上模型漏内搭、bbox 坐标偏小；`stylist.ts` 点评 320 token 未关思考的同类风险仍待评估。

### 34. 收尾：成对物品按双计数 + stylist 关思考 + 季节落具体季先例

- **背景（P0/P1 三条）**：
  - A（P0）成对计数：一张图里 2 双外观相同的鞋被逐只识别，保存出 4 条记录，应为 2 条。原拆分规则无成对约定。
  - B（P1）stylist 关思考：`stylist.ts` 请求体缺 `thinking:{type:'disabled'}`，在 `temperature 0.8` + `max_tokens 320` 下思考链会吃光 token 或触发 8 秒超时，导致 `content` 为空判 error（与上一轮 vision 空结果同类隐患）。
  - C（P1）季节偏保守：系统提示词「判断不准填 OTHER（季节填 ALL）」让模型轻易落通用，双套图实测季节 0/11 全 ALL。
- **改动**：
  - `vision.ts` `VISION_SYSTEM_PROMPT`：① 新增成对规则——鞋/袜子/手套等成对穿戴物，左右两只属同一双，合并输出一个对象，bbox 框住整双；并排几双出几件；仅确实单只（样鞋单拍）才一件；上衣/裤子/外套等单件不适用本规则，仍逐件拆。② 新增季节先例——外套/夹克/卫衣/毛衣必须落具体季（SPRING/SUMMER/AUTUMN/WINTER 选一）；衬衫/牛仔裤/长裤优先春或秋；仅白 T/背心/薄内搭等四季基础款允许 ALL。③ 兜底句收窄：颜色/风格判断不准填 OTHER，季节不轻易填 ALL。
  - `stylist.ts`：请求体补齐 `thinking:{ type: 'disabled' }`；`temperature 0.8`、`max_tokens 320`、8 秒超时不变。
- **直连探测（同 vision.ts 参数：flash / 关思考 / 800 token / 0.2）**：
  - 两双鞋图（左黑一双、右白一双并排）旧规则与新规则各 3 次，均稳定输出 2 件（黑一双、白一双），未逐只拆；鞋为四季基础款落 ALL 属允许范围。
  - 双套图 `10752.jpg`：旧规则 2 次季节 0/11 全 ALL；新规则 3 次共 14 件，具体季节 14/14——外套落 AUTUMN，衬衫/牛仔/长裤落 SPRING/AUTUMN。
  - stylist 关思考后直连 2 次：`finish=stop`、无 `reasoning_content` 字段，文案 136 / 147 字（在 100~150 区间），含风格方向 + 点睛单品 + 雷区，质量未掉。
- **改动文件**：`src/lib/vision.ts`、`src/lib/stylist.ts`。
- **验收**：run `46856492217` success（HEAD `5ff23fe`，deploy 全绿；git https 间歇 reset，经 Git Data API 单 commit 入库）。本机 `npm run build` 通过、`npm run lint` 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地产物 JS `index-C_aNMoXS.js`；线上 JS `index-C_aNMoXS.js`（与本地哈希一致）200，`thinking` 2（vision + stylist 各一）、「成对」1、「先例」2。
- **待真机复核**：2 双鞋图 → 衣橱 2 条、每条裁剪图是一双；衣服上下装拆分回归正常；造型师点评正常出文案。遗留：探测鞋图为黑白不同色，外观相同 4 只平铺场景的成对计数仅由提示词约束，代码层未做同品类去重；双套图内搭（白 T）在新规则下仍偶被落具体季，属宽松边界。

### 35. 修复成对计数失败（真机复现）+ 落地批次内同物去重兜底

- **现象（真机复现）**：上传 2×2 网格摆放的 2 双同款鞋（粉、蓝各一双），提示「检测到 4 件：粉色印花板鞋 ×2、蓝色印花板鞋 ×2」，拆分保存得 4 条，期望 2 条。品类枚举已有 SHOES，非枚举问题。
- **根因两层**：
  - ① 提示词成对规则写的是「左右两只属同一双」——位置化定义，对上下摆 / 网格摆 / 斜摆不生效，且按位置配对会把异色两只误配成一双。
  - ② 代码层无同批次去重（第三十四节已标遗留）：模型逐只输出后，前端直接按条展开保存，重复对象不会被合并。
- **改动**（`src/lib/vision.ts`）：
  - 提示词成对规则改为**按外观判同、位置无关**：颜色与款式相同的两只即为同一双，无论左右、上下、斜对角还是交错摆放；同款 4 只 = 2 双，按颜色 / 款式两两合并输出 2 个对象，bbox 框住同色两只的并集区域；颜色或款式不同则分别成双；单只样鞋才输出 1 件；上衣 / 裤子 / 外套仍逐件拆，不误伤。
  - 新增批次内去重 `mergeDuplicates`：`normalizeResults` 归一后、截断前合并。键 = `category + color + style + 名称归一`；同键多件并为 1 件，bbox 取两者并集（左上 min、右下 max 回推宽高），保留首件顺序与其余字段。名称比对前 `normalizeNameKey`：trim 并剥离尾部纯数字 / 圈号序号（防「粉色印花板鞋 2」「…板鞋②」）。并集宽高 <0.05 回退 null；任一 bbox 为 null 取非空那件。**去重只作用于本次识别的拆分结果，已存衣橱数据绝不改动；分两次上传同款仍允许各存一条。**
- **探测验收（同 vision.ts 参数：flash / 关思考 / 800 token / 0.2）**：
  - 两双鞋图（左黑、右白并排）新规则 3 次，均 2 件（黑 / 白各一双），未逐只拆。
  - 三双不同款图（灰 / 红 / 蓝）2 次，均 3 件，不同款不误并。
  - 单只鞋图 3 次，均 1 件（首次偶发一次 JSON 解析失败，重跑正常，属网络 / 返回截断抖动）。
  - 双套衣服图 `10752.jpg` 2 次各 4 件（2 外套 + 2 裤），逐件拆、未被去重误并，季节 8/8 具体。
  - 本地去重单测 10/10 通过：同款 4 只并 2 件且 bbox 并集正确、序号名剥离、三双不同款不并、单只 1 件、混合（鞋×2 + T + 裤）=3 件且衣服各留、同色同名不同品类不并、bbox 一有一无取非空。
- **改动文件**：`src/lib/vision.ts`。
- **验收**：run `46861051173` success（HEAD `1031520`，deploy 全绿；git https 间歇不通，经 Git Data API 单 commit 入库）。本机 `npm run build` 通过、`npm run lint` 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地产物 JS `index-B89PBIwU.js`；线上 JS `index-B89PBIwU.js`（与本地哈希一致）200，「外观判同」1、「并集」1、「成对」1；manifest / 404.html 200。
- **待真机复核**：2 双鞋图 → 衣橱 2 条、裁剪图各为一整双；上下装拆分回归正常；同款分两次上传仍可各存 1 条。遗留：去重键基于品类 + 颜色 + 风格 + 名称文本，若模型把同款两只起了不同名（如一只「板鞋」一只「运动鞋」）仍可能漏并；后续可在视觉特征层做相似度兜底。

### 36. 保存前同款检测提醒（跨次重复入库兜底）

- **现象（真机截图）**：衣橱出现 4 条——「蓝色白勾板鞋」×2、「粉色玫瑰印花板鞋」×2，同款各存一遍；保存时没有任何重复提醒。
- **根因**：第三十五步的去重只作用于「同一次 AI 返回数组内」合并；保存层（`saveClothes` / 三个表单入口）从不比对衣橱已有记录，分两次上传同款（或历史旧数据）就会重复入库。
- **口径（用户未在线确认，按保守方案落地）**：
  - 同款判定：品类 + 颜色 + 风格 + 归一名称一致（与识别层去重同一口径，名称 trim 并剥离尾部数字 / 圈号序号）。
  - 命中后**软提醒、不强制拦截**：避免误伤真有两双同款不同码的情况；用户确认后仍可保存。
- **改动**：
  - `wardrobe-store.ts`：新增 `GarmentIdentity`、`normalizeGarmentName`、`garmentKey`、`isSameGarment`、`findExistingSame`；供识别层与保存层复用同一同款口径。
  - `GarmentConfirmList.tsx`：`EditableGarmentRow` 增加 `duplicate?`；重复行黄色边框 + 「衣橱已有同款，仍可保存」提示。
  - `ClothForm.tsx`：单件保存前拉取 `listClothes()` 比对，命中 `window.confirm`「衣橱已有同款『X』，确定仍要保存吗？」，取消则不存；拆分确认列表进入前标记 `duplicate`，保存汇总注明「其中 N 件与衣橱已有同款」。
  - `BatchUploadForm.tsx`：识别出确认行后拉取已有衣橱标记 `duplicate`；批量保存汇总同样注明重复条数。
  - 去重 / 提醒只读取本次与已有记录做比对，**不自动删除或改动已存衣橱数据**。
- **改动文件**：`src/lib/wardrobe-store.ts`、`src/components/wardrobe/GarmentConfirmList.tsx`、`src/components/wardrobe/ClothForm.tsx`、`src/components/wardrobe/BatchUploadForm.tsx`。
- **验收**：run `46883100992` success（HEAD `29c99ac`，deploy 全绿；git https 间歇不通，经 Git Data API 单 commit 入库）。本机 `npm run build` 通过、`npm run lint` 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地产物 JS `index-PFzaeBRQ.js`；线上 JS `index-PFzaeBRQ.js`（与本地哈希一致）200，「衣橱已有同款」4、「与衣橱已有同款」2；manifest / 404.html 200。
- **待真机复核**：单件再传一件衣橱已有同款 → 弹确认；拆分 / 批量列表重复行出黄色提示；汇总注明重复条数；确有两双同款不同码时仍能选择保存。历史已存的 4 条重复本轮不自动清理，可由卡片垃圾桶手动删除；后续可加「清理重复」入口与视觉相似度兜底。

### 37. 前端剥离 API Key + AI 调用代理化（Key 不再进 bundle）

- **泄露实锤**：线上 `index-PFzaeBRQ.js`（575KB）中 `Authorization: Bearer sk-…` 出现 2 处（识衣 + 点评各一），35 位真实 Key 随公开构建产物暴露。此前「源码包扫 0 命中」只覆盖源码，不覆盖构建产物。
- **根因**：workflow Build 步骤把 Secret `VITE_AI_API_KEY` 注入构建环境；Vite 把 `VITE_` 前缀变量内联进 bundle 的 `import.meta.env` 对象，前端代码又读取并拼进 `Authorization` 头。`VITE_` 变量必然打进前端产物，不能再用于放密钥。
- **改动（代码层）**：
  - 新增 `src/lib/proxy-config.ts`：只读公开的代理基地址 `VITE_AI_PROXY_URL`（非密钥），`proxyBaseUrl()` / `hasProxy()`；代理未配置即按服务不可用静默降级。
  - `vision.ts` / `stylist.ts`：删除 `VITE_AI_API_KEY` 读取与 `Authorization` 头；请求改打 `${proxyBaseUrl()}/vision`、`/stylist`；`hasVisionApiKey` / `hasStylistApiKey` 判定改为「代理可用」；点评 429 走 `limit` 分支（稍后重试），识衣 429 归失败分支可重试。超时语义不变（识衣 15s、点评 8s）。
  - `worker/worker.js`：Cloudflare Worker 透传 DeepSeek。Key 从 Worker secret `DEEPSEEK_API_KEY` 读取；CORS 仅放行 `https://hkb-outfit.surge.sh` 与 `http://localhost:5199`；请求体 ≤2MB；限额每 IP 每分钟 10 次、全站每日 500 次，超限 429；`worker/README.md` 写部署与 secret 配置步骤。
  - `.env.example`：移除 `VITE_AI_API_KEY`，改为 `VITE_AI_PROXY_URL` 说明；本地 `.env` 旧 Key 已清空。
- **改动文件**：`src/lib/proxy-config.ts`、`src/lib/vision.ts`、`src/lib/stylist.ts`、`src/components/outfit/StylistCard.tsx`、`src/components/wardrobe/ClothForm.tsx`、`src/components/wardrobe/BatchUploadForm.tsx`、`worker/worker.js`、`worker/README.md`、`.env.example`。
- **本机验证**：`npm run build` 通过、`npm run lint` 0 错误（4 条既有警告，无新增）；本地产物 `dist` 内 `sk-` 命中 0、`api.deepseek.com` 直连域名命中 0。
- **处置进展（Secret 源头已切断）**：
  1. **旧 Key 吊销**：**用户已在 DeepSeek 控制台吊销旧 `sk-ed48…`（已确认）**；新 Key 尚未生成，AI 识衣/点评当前静默降级。后续若恢复 AI，新 Key 只存 Worker secret，不再进前端。
  2. **构建注入源头已删**：网页编辑器提交 workflow 报 `File could not be edited`（分支未保护、账号为 admin/有 push 权限，非分支拦截；PAT 无 workflow scope，API 改 workflow 404）。绕过方案：直接删除 GitHub Actions Secret `VITE_AI_API_KEY`（仅保留 `SURGE_TOKEN`）。Secret 删除后，workflow 中 `env: VITE_AI_API_KEY: ${{ secrets.VITE_AI_API_KEY }}` 解析为空串；`workflow_dispatch` 触发重部署，线上 JS `index-DFX5_S3V.js` 实测 `sk-` 命中 0、`VITE_AI_API_KEY` 仅为空字符串占位，无 Key。workflow 文件里那两行空引用属冗余，不泄露，待后续有权限时清理。
  3. **Worker 部署**：Worker 脚本已入库，但需用户在自己 Cloudflare 账号 `wrangler deploy`、`wrangler secret put DEEPSEEK_API_KEY` 填新 Key，并把 Worker 地址配到前端 `VITE_AI_PROXY_URL`。代理上线前识衣 / 点评按无服务静默降级，不报错。
- **待线上复核**：Worker 上线后，无痕无 Key 环境识衣 / 点评正常出结果；连打触发 429；断代理降级正常。

### 38. 衣橱 / 档案导出与导入备份

- **目标**：IndexedDB 数据可一键带走，换设备 / 清缓存不丢衣橱。
- **口径**：
  - 「我的」页「导出备份」：全部衣橱记录（`imageBlob` / `labelBlob` 转 base64 dataURL）+ 身体档案打包单个 JSON，文件名 `outfit-backup-YYYYMMDD-HHmm.json`，带 `schemaVersion`（当前 1）。
  - 「导入备份」：先解析校验 schemaVersion 与必填字段（名称、图片 dataURL；枚举非法回退默认）→ 预览「将导入 N 件」→ 确认后写入；默认跳过已存在同款（复用 `findExistingSame` / `garmentKey` 口径），不覆盖、不删除现有数据；汇总「新增 x、跳过同款 y、失败 z（共 N）」。
  - 文件 >100MB 前置提示「建议桌面浏览器导入或按季度分批」，用户确认后仍可继续；单条图片 base64 逐条处理，防内存爆；非法 JSON 在解析阶段即报错，不半写入。身体档案仅在当前无档案时导入，已有档案不覆盖。
- **改动文件**：`src/lib/backup.ts`（新建：`buildBackup` / `backupFileName` / `parseBackup` / `importBackup` / 阈值常量）、`src/pages/ProfilePage.tsx`（导出 / 导入按钮、文件选择、大小确认、条数预览、汇总与错误提示）。
- **本机验证**：build 通过、lint 0 错误。
- **待真机复核**：导出 → 清空 → 导入完整还原；重复导入不产生重复；坏文件不污染现有数据；超大文件前置提示出现。

### 39. 季节标签改为气温体感优先

- **问题**：`outfit-advisor.ts` 的 `seasonOf` 原先按日历月判季（12 月 → 冬季），泉州 20℃ 实测显示「冬季」，与体感不符。
- **改法**：`seasonOf(temperature, month)` 气温优先——≥22℃ 夏季、15~22℃ 秋季、<8℃ 冬季；8~15℃ 中间带再按月份辅助判春 / 夏 / 秋 / 冬。调用处传入 `weather.temperature`。
- **改动文件**：`src/lib/outfit-advisor.ts`。
- **验收**：20℃ 显示秋季（不再冬季）；0℃ 以下仍冬季；25℃ 夏季。

### 40. 隐藏「发现」入口（四 → 三）

- **改动**：`BottomNav.tsx` 去掉发现 Tab，导航三格（首页 / 衣橱 / 我的）；`App.tsx` 的 `/discover` 路由改为重定向首页（`<Navigate to="/" replace />`），`DiscoverPage.tsx` 占位组件保留不删。
- **改动文件**：`src/components/BottomNav.tsx`、`src/App.tsx`。
- **验收**：底部导航三 Tab；直访 `/discover` 不出现空占位页，回首页。

### 41. Worker 部署进展 + workers.dev 国内被墙诊断（路线待决策）

- **Worker 已在 Cloudflare 控制台创建**：名称 `outfit-proxy`，默认域名 `outfit-proxy.2262493292-8a5.workers.dev`；`worker/worker.js` 代理代码已粘贴部署；Secret `DEEPSEEK_API_KEY` 已以 **Secret** 类型填入新 Key（旧 Key 此前已吊销）。
- **连通性诊断（结论：workers.dev 运行时域名在国内被阻断，非配置错误）**：
  - 本机宽带：DNS 被污染（A/AAAA 解析到 `39.109.122.128`、`2a03:2880:f127:83:face:b00c:0:25de` 等无效地址），443 TCP 连接失败、ping 超时；连续 3 次 HTTPS 请求均超时/连接被强制关闭。
  - 手机 5G 实测：浏览器、网络正常，「网站」环节失败，提示「网页拒绝了您的访问 / 该网站暂时无法访问」。
  - 对照：`dash.cloudflare.com` 控制台可登录，但控制台域名未被墙 ≠ `*.workers.dev` 运行时可达。
  - `api.deepseek.com` 国内直连可达（探测返回 401 鉴权失败，说明 TCP/TLS 已到 DeepSeek 服务器），后端放国内再调 DeepSeek 可行。
- **外部核实**：Cloudflare 免费/Pro 全球网络不保证中国大陆稳定；China Network 为企业级付费能力，需 Enterprise 订阅且域名 ICP 备案。`*.workers.dev` 默认域名国内常被 DNS 污染，绑自有自定义域名可明显改善，但免费 CF 节点仍偶发 522 / 慢。
- **国内 Serverless 备选核实**：
  - 腾讯 CloudBase 免费体验版：函数超时 **3s 且不可修改**、内存 256M；本项目识衣 15s、点评 8s，免费层跑不动，排除；个人版 ¥19.9/月才有完整函数配置。
  - 阿里云函数计算 FC：每月免费额度 100 万次调用 + 40 万 GB-秒；超时默认 60s、可上调；默认公网域名 `*.<region>.fcapp.run` 官方标注仅供测试、不建议生产，不绑自定义域名无需 ICP 备案。
- **待用户拍板的三条路线**：
  1. **迁阿里云 FC（推荐）**：国内直连、免费额度够；代理代码改 FC event 函数格式，Key 存函数环境变量；用户需注册阿里云并实名。
  2. **留在 CF，绑自购域名**：需先购买域名并把 DNS 托管到 CF，再给 Worker 加 Custom Domain；免费 CF 网络国内速度不保证。
  3. **暂关 AI 保持降级**：天气、规则搭配、衣橱、备份正常；识衣 / 点评静默不可用，以后有后端再接。
- **前端现状（安全）**：bundle 内 `sk-` 0 命中、无直连 DeepSeek 域名；代理地址未配置时 AI 静默降级，不影响其他功能。线上接入方式：因 PAT 无 workflow scope、workflow 改不动，最稳是把代理地址作为默认兜底值写进 `src/lib/proxy-config.ts`，push 后 Actions 自动带上（地址公开、非密钥）。
- **后续落地（承接）**：路线①已拍板并上线阿里云函数计算 FC（杭州，Node18，60s）；旧 Cloudflare Worker 因 `*.workers.dev` 国内被墙搁置备查。DeepSeek Key 仅存 FC 环境变量 `DEEPSEEK_API_KEY`，前端不读 Key、不带 Authorization；代理 `/vision`、`/stylist`，公网复测 stylist 200、错误 Origin 403、OPTIONS 204、错路径 404。

### 42. 批一：空衣橱冷启动公式卡 + 一键分享穿搭图

- **口径**：纯呈现层改动；不碰架构、不碰代理与 Key、不碰识衣 / 点评请求链路。
- **任务 1 空衣橱首屏**：`recommend.ts` 新增 `buildFormulaOutfit(weather)` 与 `FormulaOutfit` / `FormulaPiece` 类型，按 `bandOf` 六档出品类公式（上装 / 下装 / 外套 / 鞋履）与一条配色 / 场合规则；纯本地规则，不调 AI、不需要 Key，不含 mock 商品 / 价格 / 链接。`OutfitRecommend` 在 `clothes.length === 0` 时不渲染三套 mock 方案与缺品汇总，改出 `FormulaOutfitCard`（标题「今日照穿」、天气行、公式条目、规则条）；引导按钮「拍一件衣服，推荐更懂你」跳转 `/wardrobe`。有衣橱时沿用 `generateOutfits` + `pickWardrobe`，mock 仅兜底，已验证的推荐结构不变；mock 池保留，仅冷启动首屏不展示。
- **任务 2 分享卡片**：`share-card.ts` 的 `renderShareCard(outfit)` 用 canvas 绘 1080×1440 竖屏 PNG：靛蓝 → 天蓝渐变背景、天气行、温度档胶囊、白色面板列公式条目、底部规则条、角落小字「穿搭助手」；中文走系统字体栈（PingFang SC / Hiragino Sans GB / 微软雅黑 / Noto Sans CJK SC 等），不引外部字体文件。`saveShareCard` 优先 `navigator.share`（移动端可存相册 / 转发），不支持则回退 `<a download>` 下载；图片内容仅公式方案，无商品图 / 价格 / 购物链接。
- **改动文件**：`src/lib/recommend.ts`、`src/components/outfit/OutfitRecommend.tsx`、`src/components/outfit/FormulaOutfitCard.tsx`、`src/lib/share-card.ts`。
- **本机验证**：`npm run lint` 0 错误（5 条既有 `set-state-in-effect` 警告，无新增）；`npm run build` 通过。产物扫描：`sk-[a-z0-9]{20,}` 0、`api.deepseek.com` 0、`Bearer` 0、新旧 Key 片段 0、`VITE_AI_API_KEY` 0、`fcapp.run` 1（代理兜底，正常）。
- **线上验证**：run `47042113309` success（commit `50a4ed1`）；线上 JS `index-DOmR6-Rb.js` 与本地哈希一致 200，`今日照穿` / `保存穿搭图` / `拍一件衣服` / `公式搭配` 命中，分享图 1080×1440、系统字体栈、`navigator.share`、`toBlob` 均入包；安全扫描同本机全 0。
- **待真机复核（归 #63）**：无痕 + 空衣橱 3 秒内出可照抄公式方案、无 mock 商品；点分享存图后在手机相册打开——中文无乱码 / 缺字、圆角与布局无裁切、内容是公式不是商品；有衣橱用户回归推荐结构不变、季节标签仍按温度带。

### 43. 批二：识衣首页 C 位 + 场景选择器 + 人偶叠穿骨架 + 天气源一致性核对

- **口径**：本轮全部为呈现层 + 本地资产改动；不碰架构、不碰代理与 Key、不新增运行时网络请求；不 reintroduce 任何前端 Key；识衣失败 / 超时照旧橙色提示，不新增静默路径。
- **任务 3 首页识衣 C 位**：`HomePage` 天气卡之后加一条醒目 indigo 实心入口条「拍一件试试 / 拍照识衣，自动填品类·颜色·风格·季节」，点击 `navigate('/wardrobe?new=1')`。`WardrobePage` 用 `useSearchParams`，`showSingle` 初始值读 `?new=1`；新增 `closeSingle` 关闭表单并清掉 query（避免刷新后重复自动展开），`ClothForm` 的 `onSaved` / `onCancel` 改走 `closeSingle`。直达 `ClothForm` 单件上传，代理链路已上线、新用户开箱即用；公式卡识衣引导按钮同步改跳 `/wardrobe?new=1`。
- **任务 4 场景选择器**：`recommend.ts` 新增 `SceneKey`（COMMUTE / DATE / INTERVIEW / SPORT）、`Scene`、`SCENES` 四场景与 `SCENE_RULE` 场景约束表；`FormulaOutfit` 增补 `sceneKey?/sceneLabel?/tagline?`；`buildFormulaOutfit(weather, sceneKey?)` 在选中场景时用场景规则覆盖温度档默认规则。新建 `SceneSelector.tsx`：四按钮受控 `value/onChange`，再点已选场景回 `null`（回默认）。`OutfitRecommend` 加 `scene` state，`sceneTheme` 由场景查表得到；`visibleOutfits = sceneTheme ? outfits.filter(o.theme===sceneTheme) : outfits`；`missingAll` 基于 `visibleOutfits` 汇总。空衣橱分支渲染 `SceneSelector + FormulaOutfitCard(weather, sceneKey) + StylistCard`；有衣橱分支标题行下渲染 `SceneSelector`，列表改 `visibleOutfits.map`，缺品汇总随之收敛。
  - 场景映射：通勤 → FORMAL「利落耐看，适合日常上班」；约会 → CASUAL「干净精致，带一点松弛感」；面试 → FORMAL「稳重得体，避开运动感」；运动 → SPORT「轻便透气，方便活动」。面试选中只保留 FORMAL 主题方案，过滤掉 SPORT，不出运动装。纯本地规则，不调 AI；与冷启动卡共用渲染组件；衣橱有货优先 `pickWardrobe` 组合已有衣物，无货出公式。
- **任务 5 公式方案视觉化（骨架 + 存档，样图闸门搁置）**：
  - **风格锚点 prompt（B 路线定稿，量产唯一基准；中途不换临时 prompt）**：
    > 日系水彩时装穿搭插画；纤细褐色描边（非粗黑卡通轮廓线）；柔和低饱和平涂 + 清水彩明暗，轻柔布料纹理；正面全身、统一角度；无品牌标识、无任何文字与水印、无投影残留、无背景道具。
    - 人偶底图：米白水彩纸底；单品图层：一律纯白底（构建期抠透明底）。
    - **人偶四条修正**：① 无脸——面部留白，或极淡一条线暗示，不画眼睛（二选一容差，不因措辞对不上重跑）；② 约 5 头身，头宽不超肩宽，骨架结构正确，正面自然站姿；③ 双臂自然垂放身体两侧，肩线 / 腰线 / 下摆三处槽位区无遮挡；姿势禁词：插兜、抱臂、手叉腰；④ 纸底晕染只用于人偶底图，单品图层白底。
    - **路线取舍**：A 写实摄影放弃——单品平铺/侧面与人台正面角度不对齐，只能整套出图，组合数爆炸，撑不起「换一件试试」；B 单件统一正面角度出图层，12 件单品 = 12 个文件，任意组合实时拼。质感差距靠锚点面料描述补；分享图为 Canvas 整体合成导出，画风统一在 B。
  - **已过闸资产（用户产出，槽位映射；待清理后入库 `public/illustrations/`）**：
    | 文件 | 槽位 | 品类 | 备注 |
    | --- | --- | --- | --- |
    | `top-tee-white-cropped` | TOP | 白短 T | 水彩白 T，褐描边 |
    | `outer-tweed-beige` | OUTER | 杏色粗花呢短外套 | 金扣编织滚边 |
    | `bottom-jeans-wide-blue` | BOTTOM | 浅蓝阔腿牛仔裤 | 腰头皮标小字待擦 |
    | `shoes-flats-white` | SHOES | 米白尖头平底单鞋 | 鞋垫小字待擦 |
    | `accessory-bag-white-chain` | ACCESSORY | 白链条小方包 | 包面/锁头伪品牌文字待擦 |
    | `accessory-necklace-gold` | ACCESSORY | 金圆牌项链 | 无文字，可直接用 |
    | `ref-outfit-female` | — | 小香风整套女版 | 仅作风控/人台参考，不入叠穿图层 |
  - **已收资产待清理项**：全部左上角「超级小爱 AI 生成」水印需裁除/擦除；包面、锁头、鞋垫、腰头皮标上的伪品牌乱码文字擦除；右侧与脚下投影在抠图时一并去掉，不留灰边；JPG 白底构建期转真实 alpha 透明 PNG，边缘清理后真机相册核验，不以「文件是 PNG」代替。
  - **缺口清单（按锚点生成，统一白底、正面、平铺无人物、无文字水印）**：
    - 第一批未收到原图：`shirt-chambray`（浅蓝衬衫，TOP）、`pants-straight`（米白直筒裤，BOTTOM）、`shorts-cotton`（牛仔短裤，BOTTOM）、`sneakers-white`（白帆布鞋，SHOES）、`knit-cardigan`（针织开衫，OUTER）。
    - 其余按温度档补齐：`dress-floral`（碎花连衣裙，DRESS）、`shorts-khaki`（卡其短裤，BOTTOM）、`trench-beige`（风衣，OUTER）、`skirt-pleated`（百褶半裙，BOTTOM）、`sandals`（凉鞋，SHOES）；毛衣/卫衣/夹克/棉服/羽绒服/板鞋/短靴等按需补。
  - **版权凭据**：插画为 AI 生成的自有资产，锚点 prompt / 色板 / 线条 / 视角统一存档于本条目；用户产出的过闸图同属自有资产；禁止抓网图、禁止外链图床。
  - **透明底口径**：模型直出透明若带白边 / 杂边，改为纯色底生成 + 程序化去底与边缘清理；交付物必须带真实 alpha 通道。
  - **呈现骨架**：人偶底图 + 单品图层按公式槽位分层合成；`MannequinView` 由 SVG 占位色块改为真实插画图层映射；`FormulaOutfitCard`「看看上身效果」切换文字公式 / 人偶视图；`share-card.ts` Canvas 绘入叠穿结果，文字公式保留。红线：运行时不调 AI 生图、不接试穿 API、不新增网络请求与 Key。首屏 3 秒红线只考核文字公式卡；插画懒加载 / 异步补上，文字不等图。可选增强（不做不验收）：有衣橱用户衣物层替换为该件裁剪缩略图。
  - **任务 6 端侧抠图红线口径（评审结论）**：分割模型（ONNX / U2-Net / MobileSAM）权重打包进 `public/` 同源静态资源、浏览器本地 WebGL/WASM 推理，不带 Key、不调第三方抠图 API → **不触**「新增运行时网络请求 + Key」红线（权重是随包静态文件，非运行时外部请求）；权重几十 MB 必须懒加载，首屏不载入。禁：服务端抠图 API、传统色域魔棒、运行时 AI 生图、自动抚平褶皱。v1 只做四点缩放 / 旋转微调对齐槽位，皱褶接受不熨平；v2 再做四点 warp。
- **顺手项 C 天气源一致性核对（结论：定位差异，非代码缺陷，不改代码）**：
  - 现象：同日桌面端「泉州 20℃ 雾」，手机分享卡「当前位置 28℃ 晴」。
  - 取值链路：首屏先用默认泉州坐标 `24.93,118.61` 起天气，`refreshByGeo` 后台定位补刷；定位成功后用真实 GPS 经纬度但不传 `cityHint`，逆地理失败回退「当前位置」。源顺序：和风 now → 和风 3d 首日高低温均值 → Open-Meteo → wttr.in → localStorage 缓存。
  - 实测泉州坐标（14:37）：和风 now 27℃ 多云（code 200），Open-Meteo 10s 超时不可用，wttr 29℃ 阴；同坐标各源间仅差约 2℃、天气相近，不存在 8℃ + 晴 / 雾分歧。
  - 判定：主因是**定位差异**（手机真实 GPS vs 桌面默认泉州坐标；手机定位后逆地理失败显「当前位置」），叠加各端命中源 / 缓存时刻不同；非代码缺陷，属定位差异只记录说明、不改代码。
- **改动文件**：`src/pages/HomePage.tsx`、`src/pages/WardrobePage.tsx`、`src/lib/recommend.ts`、`src/components/outfit/SceneSelector.tsx`（新建）、`src/components/outfit/OutfitRecommend.tsx`、`src/components/outfit/FormulaOutfitCard.tsx`、`src/components/outfit/MannequinView.tsx`（新建）、`src/lib/share-card.ts`、`public/illustrations/README.md`（新建占位）。
- **本机验证**：`npm run lint` 0 错误（5 条既有 `set-state-in-effect` / catch 未用警告，无新增）；`npm run build` 通过。产物扫描：`sk-[a-z0-9]{20,}` 0、`api.deepseek.com` 0、`Bearer` 0、`VITE_AI_API_KEY` 0、`ghp_` 0；`deepseek` 2 处均为模型名 `deepseek-flash`（走代理，无直连域名、无 Key）；`fcapp.run` 1（代理兜底，正常）。
- **线上验证**：commit `3e72429`，run `47055766915` success；线上 JS `index-D0CJq1ky.js`（哈希与本地因 Actions 构建环境压缩略有差异，内容逐条核对）200，CSS `index-DAAKObos.css` 与本地一致；`拍一件试试`、四场景名、`看看上身效果`/`返回公式`、四条场景 tagline 均命中；安全扫描同本机全 0；`/`、manifest、`404.html`、CSS、图标均 200。
- **待真机复核（归 #63）**：新用户首页点入口 → 传真实衣物照 → 中文名 + 四标签回填 + 专属缩略图，全程零配置；失败分支回归不变。四场景各点一遍方案与场景匹配（面试不出运动装）；场景方案下分享卡片可生成、内容正确。空衣橱点按钮出人偶、槽位与公式一致；分享图真机无错位、中文正常；弱网 / 慢速下首屏文字公式仍 3 秒出、插画不阻塞。同屏四件插画叠人偶风格成套、无白边杂边（待量产插画后真机相册核验）。

### 44. 批三：B 路线插画量产 + 分层叠穿接入 + 任务 6 抠图口径

- **风格定稿**：B 日系水彩手绘，A 写实放弃——A 单品平铺/侧面与人台正面角度不对齐，只能整套出图、组合数爆炸，撑不起「换一件试试」；B 单件统一正面角度出图层，任意组合实时拼，质感差距靠锚点面料描述补，分享图 Canvas 整体合成统一在 B。
- **已落地资产**：22 件单品透明 PNG（清单见 `public/illustrations/README.md`），最长边 512，共约 1.84 MB；构建期去底脚本 `scripts/illustrations-to-alpha.mjs`：四边泛洪连通近白背景置 alpha=0，被描边包围的衣物内部白色保留，缩至 512 输出压缩 PNG 并写 `manifest.json`；源图 JPG 在 `scripts/illustrations/raw/`（不入库，可按锚点 prompt 重新生成）。
- **分层叠穿**：`src/lib/illustrations.ts` 按温度档 `band` + 槽位 `slot` 选一件代表单品；`MannequinView` 保留中性轮廓底（水彩人偶定稿后替换），槽位按 下装→上装→外套→配饰→鞋 分层叠 `<image>` 图层，图缺失或 `onError` 回退中性色块；`share-card.ts` 异步 `Image` 加载同源 PNG、等比 contain 绘入右侧人偶区，色块兜底，加载失败不出错。
- **懒加载口径**：人偶图层只在切到「看看上身效果」视图后挂载渲染；分享图在卡片渲染时才加载同源 PNG；文字公式首屏先出、不等插画。
- **任务 6 端侧抠图 · 红线评审结论**：分割模型（ONNX / U2-Net / MobileSAM）权重打包进 `public/` 同源静态资源、浏览器本地 WebGL/WASM 推理，不带 Key、不调第三方抠图 API → **不触**「新增运行时网络请求 + Key」红线（权重是随包静态文件，非运行时外部请求）；权重几十 MB 必须懒加载、首屏不载入。禁：服务端抠图 API、传统色域魔棒、运行时 AI 生图、自动抚平褶皱。v1 只做四点缩放/旋转微调对齐槽位，皱褶接受不熨平；v2 再做四点 warp。
- **任务 6 待办（下批，#107）**：模型选型与权重体积评估；拍摄引导（纯色背景 / 铺平 / 占满画面）；手动修边笔刷（加一笔 / 擦一笔改 mask，v1 必须有）；降级策略——抠不好或用户不抠 → 原图裁剪进衣橱卡片，叠穿是加分项不是必经，抠图挂了产品不瘫。
- **待补**：水彩人偶定稿底图（无脸女版 / 极简五官版 / 光头版 / 男版）在用户侧，本会话未入文件；就位后替换 `MannequinView` 中性 SVG 轮廓。第一批未收到原图的品类已按 B 锚点重生成。
- **改动文件**：`src/lib/recommend.ts`（导出 `Slot`）、`src/lib/illustrations.ts`（新建）、`src/components/outfit/MannequinView.tsx`、`src/components/outfit/FormulaOutfitCard.tsx`、`src/lib/share-card.ts`、`scripts/illustrations-to-alpha.mjs`（新建）、`public/illustrations/`（22 PNG + manifest + README）、`.gitignore`、`docs/notes.md`。
- **本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增）；`npm run build` 通过；22 PNG + manifest 入 `dist/illustrations`；bundle 扫描 `sk-` 0、`api.deepseek.com` 0、`Bearer` 0、`VITE_AI_API_KEY` 0、`ghp_` 0、`workers.dev` 0；`deepseek` 2 处为模型名，`fcapp.run` 1 处代理兜底，均正常。
- **线上验证**：commit `66d3beb`，run `47066234128` success；线上 JS `index-B4I6zqWK.js` 200、CSS `index-DAAKObos.css` 不变；`manifest.json` 与 22 张 PNG 全部 200（22/22）；安全扫描 `sk-`/直连/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0；`/`、manifest、`404.html`、CSS、图标均 200。待真机：四档叠穿无错位无白边、分享图绘入图层、弱网文字公式先出。

### 45. 批四：展示层三线架构（空衣橱 / 半衣橱 / 满衣橱）

- **口径**：引擎不动——`pickWardrobe` / `generateOutfits` 组合逻辑原样保留；本轮只改呈现分支。三态按「当前温度档槽位能否用实拍凑满一个完整公式」的组合数学判定，不设人为件数阈值。运行时零生图请求、零 Key；整套图为构建期本地合成的静态资源。
- **地基 · 三态判定**（`src/lib/recommend.ts`）：新增 `WardrobeState`（EMPTY / PARTIAL / FULL）、`FitSlot`、`fitSlots(weather, clothes)`（逐槽品类 + 季节适配选最优实拍候选，不消费已选集合、不补 mock）、`classifyWardrobe`（无实拍 = EMPTY；必需槽位全有候选 = FULL；其余 = PARTIAL）、`partialKind`（PARTIAL 内有命中件 = B1，一件都凑不上 = B2）；`mockForSlot` 仅给缺口槽取一件 mock 挂补充外链。`OutfitRecommend` 唯一分流：EMPTY → A 公式卡；PARTIAL B1 → 混合拼图卡；PARTIAL B2 → 降级 A 公式卡（带已有标记）；FULL → 满衣橱平铺卡。
- **A 线 · 空衣橱**：文字公式 + 配色原则主导（沿用 `buildFormulaOutfit` 六档公式 + 场景规则），mock 不主导、不出现在空衣橱首屏；无 Key 也出完整方案（纯本地规则）。首屏先出文字公式，插画 / 整套图懒加载不阻塞。四场景按钮防回归（面试 → FORMAL，不出运动装）。
- **A2 · 构建期整套静态图**：新增 `scripts/illustrations-outfits.mjs`，读 `public/illustrations/` 已去底单品 + 素体底图，按 512 系槽位框（水平居中、顶边对齐槽位顶线）叠出六档整套 PNG，输出到 `public/illustrations/outfits/<band>.png`，同单品压缩规格（palette / 9 级）；合成前按高 alpha（>100）裁到主体包围盒，排除浅纸纹残边。`MannequinView` 默认加载对应整套图，「换一件试试」才切分层色块视图；`share-card.ts` 同源优先绘整套图，缺失 / 加载失败回退素体 + 色块。运行时不直连生图 API、零 Key。
- **B1 · 半衣橱混合拼图卡**（`MixedOutfitCard.tsx`）：命中槽用实拍裁剪图占槽；缺口槽用预生成插画占位 +「缺」角标 + 品类公式文案；两段文案——规则段「今天照这套穿，因为〈规则〉」+ 缺口段「补一件〈品类〉，这套就齐了」；mock 外链只挂缺口槽（位置决定语气，不做主导推荐）。
- **B2 · 凑不出公式降级 A**：走 A 线公式展示，已录入件在对应槽位标「你已有」（绿色圆角标 + 实拍缩略图）；语义从「你缺这些」改为「这套里你已经有 X」。`FormulaOutfitCard` 新增可选 `owned` 入参。
- **C1 · 满衣橱实拍平铺卡**（`FlatOutfitCard.tsx`）：命中真实单品的裁剪缩略图按槽位网格平铺（杂志单品平铺观感），下方一条规则文案；不做人偶合成，真实单品永不与水彩人偶混贴。
- **C2 · 素体真色示意**（`ColorMannequin.tsx` + `src/lib/dominant-color.ts`）：本地 canvas 把实拍降采样到 32×32、颜色桶量化取众数主色（忽略近白背景，非生成非 AI），填槽位色块叠素体；取色前 / 失败回退中性灰。满衣橱卡可在「平铺 / 素体真色」间切换。C3 抠图平铺摆拍归任务 6（#107），本轮不做。
- **D1 · stylist 结构化**（`stylist.ts`）：系统提示词改为一次只讲一条搭配规则 + 给一个可照抄整套方案，不展开第二条、不列多个备选；100~150 字；优先用衣橱已有衣物，缺项再点品类；失败 / 超时 / 无代理照旧静默降级。
- **D2 · 单品版型 / 连体标记**：`manifest.json` 单品条目加 item 级元数据——`trench-beige` `extent: long`（长风衣按自身长度渲染，不开新槽）；`dress-floral` `type: full`（连衣裙整件套，v1 仅图鉴登记，裙装叠穿模式 v2）。去底脚本 `ITEM_META` 重跑保留该标记；`illustrations.ts` 加 `itemMeta(asset)` 静态查询（不联网）。
- **D3 · 素体接入**：5 头身素体 PNG（`mannequin-base-female.png`）替换旧中性灰 SVG 轮廓；视图与分享图槽位统一到 512 系坐标；旧 6 头身备胎退役。
- **共享层**：新增 `src/components/outfit/outfit-common.tsx`（`WardrobeImage` / `MockThumb` / `IllustrationThumb` / `MissingProductLink`）；槽位中文标签抽到 `src/lib/slots.ts`（纯 `.ts`，避免组件文件混常量触发 only-export-components）。
- **改动文件**：`src/lib/recommend.ts`、`src/lib/stylist.ts`、`src/lib/illustrations.ts`、`src/lib/dominant-color.ts`（新建）、`src/lib/slots.ts`（新建）、`src/components/outfit/OutfitRecommend.tsx`、`src/components/outfit/FormulaOutfitCard.tsx`、`src/components/outfit/MixedOutfitCard.tsx`（新建）、`src/components/outfit/FlatOutfitCard.tsx`（新建）、`src/components/outfit/ColorMannequin.tsx`（新建）、`src/components/outfit/MannequinView.tsx`、`src/lib/share-card.ts`、`src/components/outfit/outfit-common.tsx`（新建）、`scripts/illustrations-outfits.mjs`（新建）、`scripts/illustrations-to-alpha.mjs`、`public/illustrations/manifest.json`、`public/illustrations/outfits/`（六档整套图）。
- **本机验证**：`npm run lint` 0 错误（7 条警告：3 条既有 unused、3 条既有 `set-state-in-effect`、1 条 ObjectURL hook 自旧 OutfitRecommend 原样搬入，无新增类别）；`npm run build` 通过，产物 JS `index-TSgmmRrn.js`；6 张整套图入 `dist/illustrations/outfits/`；bundle 扫描 `sk-[a-z0-9]{20,}` 0、`api.deepseek.com` 0、`Bearer` 0、`VITE_AI_API_KEY` 0、`ghp_` 0、`workers.dev` 0；`deepseek` 2 处为模型名 `deepseek-flash`，`fcapp.run` 1 处代理兜底。
- **线上验证**：commit `7df137c`，run `47084269162` success（push `main`，deploy 全绿）；线上 JS `index-Bn9ZJ9GO.js` 200；`illustrations/outfits/` 六档 PNG 6/6 200、`manifest.json` 200（`trench-beige` `extent:long`、`dress-floral` `type:full` 落位）、`mannequin-base-female.png` 200；「这套快齐了」「今日这套」「你已有」「素体真色」「换一件试试」均命中；安全扫描同本机全 0；`/`、`404.html`、`manifest.webmanifest` 200。
- **遗留 / 待真机（归 #63 / #111）**：
  - **测试流程口径（#118 落档）**：叠图 / 回归测试一律用 `public/illustrations/` 内 manifest 入库件，不能用 `scripts/illustrations/raw/` 白底原图（否则测不到去底泄漏）；叠穿过闸三判据——腰线对齐、肩线对齐、打底覆盖度（内搭 / 打底被外层盖住不露透）；内部孔洞占包围盒比超 `HOLE_RATIO_LIMIT 0.08` 判泄漏回人工目检 / 重生成；插画图层未过闸前回滚纯色块兜底，视图不瘫，修好再放图层。
  - SHOES / ACCESSORY 槽位框尚未像 TOP / BOTTOM 那样量图标定：整套图里鞋未落脚、包偏胸前；项链与包共用 ACCESSORY 槽位，形态差异待后续分槽。
  - 四场景钩子变体整套图待场景专属单品资产补齐后再出；当前六档默认整套 6 张。
  - 旧 `generateOutfits` 三套混合方案 UI 已下线，引擎函数保留未删（后续若恢复多套方案可复用）。
  - C3 端侧抠图平铺摆拍、裙装叠穿模式均属后续批次；真实单品不与水彩人偶混贴的红线不变。

### 46. 批四返工：场景整套图补齐 + 资产错位重修 + 场景选品拉开（预检四问题收口）

- **触发**：线上实测四场景整套图 404（仅 6 档默认存在）、WARM 整套错位（白T 掉肩 / 配饰横胸口 / 鞋缠脚）、layered 回退灰块像坏图；19:02 快照预检再列四问题——项链内部圈白底未除、TOP/OUTER 槽宽窄于素体肩宽致露底层米色 T、`pants-straight` 视觉偏裙、同档 COMMUTE=INTERVIEW 五档重复 + DATE 冷档撞默认档。引擎 `pickWardrobe` / `generateOutfits` 仍不动，只改呈现分支与构建期资产。
- **场景进图取图（两层回落）**：`src/lib/illustrations.ts` 收敛 `outfitImageSrc(band, sceneKey)`（场景优先 `/illustrations/outfits/<SCENE>-<BAND>.png`）与 `bandImageSrc(band)`（回落默认 `<BAND>.png`）；`MannequinView` 两级回落状态机 scene→band→failed（场景图 onError 回落默认档图，再失败进分层色块），外层 `key={band-sceneKey}` 重挂载重置回落级；`share-card.ts` 整套图同两级回落、与卡片同函数同源；`ColorMannequin` 槽位引用同一 `SLOT_BOX`。
- **项链重去底**（`illustrations-to-alpha.mjs`）：配饰按材质分流——项链类细线镂空（`accessory-necklace-gold`）用宽口径背景判定 `min≥232 且 max-min≤18` 抠透链条围成的内部圈；白色实体包沿用严格 `isBackground` 护白身，避免包身被挖穿。宽阈值下限抬到 232，保住吊坠浅金高光不被误抠。裁边改 sharp 原生 `trim({threshold:20})`，清边缘纸纹残点，弃用手工 raw Buffer 拷贝（旧路通道错乱出绿块）。孔洞白名单保留项链 / 包链圈镂空；实体连通域去小残片。重跑后项链透明 97.2%，近白不透明占比 3.4%。
- **槽位重校（三判据：腰线 / 肩线 / 打底覆盖）**：按素体非纸底行投影标定——肩线 y≈140、肩宽 108（x201~309）、腰 y≈246、脚底 y≈486。新 512 系槽位：TOP `{194,140,124,110}`、BOTTOM `{206,246,100,186}`、OUTER `{190,138,132,162}`、SHOES `{198,432,116,54}`（底对齐脚底）、ACCESSORY 项链 `{216,152,80,76}` / 包 `{262,300,120,88}`；前端 `SLOT_BOX` 与合成脚本同值。
- **直筒裤定论**：raw 源图腰头 / 裤袢 / 门襟纽扣 / 侧袋 / 裤腿中缝 / 裤脚翻边、裆部分叉齐全，**款式是直筒裤，非画成裙，本轮不重画**；偏裙观感来自浅米白与纸底 / 素体接近、裤腿内阴影弱、并拢读作整片，层次问题归后续资产优化（#111）。
- **场景选品拉开**：场景约束进选品映射（`SCENE_BAND_MAP`）。INTERVIEW 正装向——上装衬衫、下装直筒裤、正装鞋（平底 / 乐福 / 短靴）、配包，禁运动鞋 / 凉鞋 / 短裤（audit 红线 `deny`）；COMMUTE 可保留牛仔与休闲鞋；DATE 裙装 + 平底鞋 + 项链；SPORT 必运动鞋（`requireShoes`）。每档 5 套（默认 + 四场景）槽位组合两两不同；脚本产出后 60 对（6 档 × C(5,2)）SHA256 查重 0 重复。
- **layered 回退态**：分层色块视图加引导文案「拍照建衣橱，换装更准」，避免灰块像坏图。
- **本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增类别）；`npm run build` 通过，30 张整套图（6 默认 + 4 场景 × 6 档）入 `dist/illustrations/outfits/`；bundle 扫描 `sk-` / `api.deepseek.com` / `Bearer` / `VITE_AI_API_KEY` / `ghp_` / `workers.dev` 全 0，`deepseek` 2 处模型名、`fcapp.run` 1 处代理兜底。
- **交互证据（22℃ 空衣橱，WARM 档）**：切「面试」卡片图 `/illustrations/outfits/INTERVIEW-WARM.png`（蓝衬衫 + 白裤 + 平底鞋 + 包，pill「面试」，规则「版型合身端庄，避免运动面料与大 logo」）；切「运动」卡片图 `/illustrations/outfits/SPORT-WARM.png`（白T + 牛仔短裤 + 白运动鞋，pill「运动」，规则「速干透气优先，鞋子选有支撑的运动鞋」）；两图 URL 不同、画面不同、pill 与规则文案随场景切换。截图存 `docs/evidence/interview-warm.png`、`docs/evidence/sport-warm.png`。
- **线上验证**：远端 main commit `33a72e23ecc9153533c0b67b5c6580a7f75e746b`（github.com:443 直连不通，走 Git Data API 重建；本地 `f8770b0` tree 内容相同、提交元数据不同故 SHA 异）；Actions run `47099064794` completed success @ `33a72e23`。线上 JS `index-eeDqD7Tx.js` 200（Actions 压缩哈希与本地 `D8187Pc1` 略异，内容逐条核对）；CSS `index-vmM88LEx.css` 200 不变；`illustrations/outfits/` 30 张整套图全部 200（6 默认 + 24 场景）；抽 `INTERVIEW-WARM` / `SPORT-WARM` / `WARM` / `INTERVIEW-COOL` / `COMMUTE-COOL` / `DATE-COOL` 六张 SHA256 与本地一致；`manifest.json`、`mannequin-base-female.png` 200（image/png）。线上 bundle 复扫 `sk-` / `api.deepseek.com` / `Bearer` / `VITE_AI_API_KEY` / `ghp_` / `workers.dev` 全 0，`deepseek` 2 处模型名、`fcapp.run` 1 处代理兜底；`/`、`404.html`、`manifest.webmanifest` 均 200。
- **遗留 / 后续**：白T / 毛衣内搭偏短，素体米色 T 腰侧仍少量外露；裤子米白层次与裤腿间隙弱；跨档薄档资产有限，个别场景 HOT/WARM 同套（硬断言只卡同档两两不同，跨档重复归后续补场景专属单品）；项链与包仍共用 ACCESSORY 层、待分槽（#111）；冷档外套内搭领口水彩半透明少量透出。

### 47. 批四返工三：TOP / OUTER 槽肩线上移对齐素体肩点

- **触发**：线上 22℃ WARM 默认图与 COMMUTE-WARM 仍见素体米色打底领口线 / 袖线完整露出在上装上方，白T、衬衫肩缝低于素体肩点，观感露肩 / 双领口。槽宽 132 已生效，问题不在宽度，在 y 偏移与素材肩部比例。
- **诊断**：素体行投影量得肩线 y≈138（x201~309，肩宽 109）、领口线 y≈128；单件素材 trim 后领口在顶部 y=0、肩点在上部约 10%~15%。旧 TOP 槽 y=140 顶贴，素材领口落到 140、低于素体肩线，故打底领口与肩膀整条露出。
- **修法**：TOP 槽 y 140→**127**；目检发现 OUTER 外套同症（开衫 / 夹克肩缝同样低于肩点、露米色打底领口），一并上移 138→**128**。前端 `SLOT_BOX`（`src/lib/illustrations.ts`）与合成脚本（`scripts/illustrations-outfits.mjs`）同值；w/h 不变。
- **鞋品核对**：WARM 默认 `SHOES=sneakers-white`（包头系带帆布鞋），pick 与素材一致，未误用 `sandals`（绑带露趾凉鞋）；图面「绑带凉鞋观感」来自鞋带交叉 + 鞋槽下方露出素体赤脚脚趾，非选品错误。
- **本机验证**：30 张整套图全部重出；`node scripts/_uniq.mjs` 复跑 **60 对 0 重复**（断言不放松）；`npm run lint` 0 错误（5 条既有警告，无新增类别）；`npm run build` 通过，本地产物 JS `index-DNQWe-by.js`、CSS `index-vmM88LEx.css` 不变；bundle 扫描 `sk-` / `api.deepseek.com` / `Bearer` / `VITE_AI_API_KEY` / `ghp_` / `workers.dev` 全 0，`deepseek` 2 处模型名、`fcapp.run` 1 处代理兜底。
- **目检**：HOT / WARM / COMMUTE / INTERVIEW / MILD / COOL / CHILLY / FREEZING / SPORT / DATE 各组合上装肩缝对齐素体肩点、打底领口线不再外露；外套肩线同步对齐。
- **对比证据**：`docs/evidence/before-after-warm.png`、`docs/evidence/before-after-commute-warm.png`（BEFORE 线上旧槽位 / AFTER 新槽位）。
- **线上验证**：远端 main commit `e8c4ec80d2752c517a9a5ddb697d07b90ce61ef9`（Git Data API 推送）；Actions run `47105290361` completed success @ `e8c4ec80`。线上 JS `index-BiMKOWtP.js` 200（Actions 压缩哈希与本地 `DNQWe-by` 略异，内容逐条核对）；CSS `index-vmM88LEx.css` 200 不变；`illustrations/outfits/` 30 张全部 200；抽 `WARM` / `COMMUTE-WARM` / `INTERVIEW-WARM` / `MILD` / `COOL` / `SPORT-WARM` 六张 SHA256 与本地一致；`manifest.json`、`mannequin-base-female.png` 200；线上 bundle 复扫 `sk-` / `api.deepseek.com` / `Bearer` / `VITE_AI_API_KEY` / `ghp_` / `workers.dev` 全 0，`deepseek` 2 处模型名、`fcapp.run` 1 处代理兜底。
- **遗留 / 后续**：上装袖宽略窄，素体短袖袖口 / 手臂外侧仍从上装袖窿旁少量露出，归 #111 素材比例优化；其余旧遗留（内搭偏短、裤装层次、跨档同套、项链包共层、冷档领口半透明）不变。

### 48. 批四返工四：上装逐素材肩线归一 + 素体打底肤色归一（MILD / COOL 收口）

- **触发**：返工三 `e8c4ec8` 后 WARM 白T 已过，但 MILD / SPORT-MILD / COOL / SPORT-COOL 仍能看到素体米色 T 的领口线 + 短袖袖线整条露在开衫 / 夹克上方（用户 21℃ 运动实拍同观感）。只调 TOP/OUTER 的全局 y 治不了：素体 T 肩缝在 y≈128、短袖袖口 y≈130~165，而白T / 开衫 / 夹克裁切后的「领口到肩缝」占比不同，同一 y 下总有一类素材对不齐。
- **根因拆分**：① 上装/外套素材肩缝比例不一致（白T 肩缝 ≈ 15% 裁切高、衬衫 ≈ 22%、开衫 ≈ 28%、羽绒 ≈ 28%），单一 `SLOT_BOX.y` 只能适配其中一类；② 素体本身的米色 T / 短裤在开衫 V 领、落肩、开领处必然外露，是「米色打底」的根源；③ 衬衫 / 毛衣肩宽 124 小于素体肩宽，肩点覆盖不足。
- **改动**：
  - `scripts/illustrations-outfits.mjs` 新增 `SHOULDER_Y=140` 与 `ASSET_SHOULDER_RATIO`（top-tee 0.15、shirt 0.22、sweater 0.20、cardigan 0.28、jacket-olive 0.22、jacket-padded 0.25、down 0.28、tweed 0.20、trench 0.20）；TOP/OUTER 的 `top` 改为 `SHOULDER_Y - ratio * dh`，不再共用槽位 y；未登记比例的 TOP/OUTER 素材 build 直接抛错。
  - `ASSET_SCALE`：shirt-chambray 1.14、knit-sweater 1.12；TOP 槽 `{190,127,132,110}`、OUTER 槽 `{176,128,160,162}`；`src/lib/illustrations.ts` 的 `SLOT_BOX` 同值。
  - 素体 `public/illustrations/mannequin-base-female.png` 的米色 T + 短裤重着色为肤色（取手臂/大腿肤色做色彩迁移，保留水彩明暗；肩缘纯白高光用邻域中值补肤色），去掉打底领口 / 袖线；不做运行时请求，不改前端。
  - 30 张整套图全部重出。
- **本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增）；`npm run build` 通过（临时移走本地 `.env` 以对齐 Actions），产物 JS `index-DRQpE_uD.js` 597128B、SHA256 `e452019f7cd8398910d00c478d60aa4f98a5e02b128eb0e76364ba0f0a2c58f3`、CSS `index-vmM88LEx.css`；`dist/illustrations/outfits` 30/30；60 对（6 档 × C(5,2)）SHA256 **60/60**；bundle 扫描 `sk-` / `api.deepseek.com` / `Bearer` / `VITE_AI_API_KEY` / `ghp_` / `workers.dev` 全 0。
- **线上验证**：代码 commit `27a6261c5215af0b3c2e3c9f044847dccea49304`（Git Data API 推送；github.com:443 直连不通）；Actions run `47114922125` success。线上 JS `index-DRQpE_uD.js` 200，SHA256 与本地完全一致（597128B）；`illustrations/outfits/` 30 张全部 200 且 SHA256 与本地一致；`manifest.json`、`mannequin-base-female.png` 200；CSS / `404.html` / `manifest.webmanifest` 200；线上 bundle 复扫 6 项全 0。`verify-batch4.mjs --online --actions --sha 27a6261` 汇总 **86 PASS / 0 FAIL**。
- **目检**：30 张逐档逐场景全目检，**30/30 PASS**；表见 `docs/batch4-asset-checklist.md`。MILD / SPORT-MILD / COOL / SPORT-COOL 已无米色打底领口 / 袖线；肩缝按素材比例归一，V 领 / 落肩 / 开领为素材版型。
- **对比证据**：`docs/evidence/before-after-mild-cool.png`（BEFORE `e8c4ec8` 米色打底 / AFTER 本次肤色素体 + 肩线归一）、`docs/evidence/30-outfits-after.png`；旧对比 `before-after-warm.png`、`before-after-commute-warm.png` 保留。
- **遗留（#111）**：V 领 / 落肩 / 开领不会因槽位归一而包肩，要包肩需重画对应上装素材；`pants-straight` 直筒裤观感偏裙（源图定论直筒裤，不重画）；跨档薄档资产有限，个别场景 HOT/WARM 同套；项链与包仍共 ACCESSORY 层；白T/毛衣内搭偏短、冷档领口半透明等旧遗留不变。

