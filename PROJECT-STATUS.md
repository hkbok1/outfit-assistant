# 项目状态清单 —— 穿搭助手（Outfit Assistant）

> **用途**：对话上下文被压缩/超限后，先读本文件即可恢复全部状态。配套设计细节见 `docs/notes.md`。
> 最后更新：2026-12-03（批四返工四：TOP/OUTER 逐素材肩线归一 + 素体打底肤色归一，30 张重出、60 对 0 重复；线上 30 图全 200/hash 一致、bundle 无 Key，远端 HEAD `27a6261c`）。

## 0. 一句话状态

内测阶段：已部署上线、可作为 PWA 安装；底部三 Tab（首页 / 衣橱 / 我的），发现入口已隐藏（直访重定向首页，占位组件保留）。首页 = 天气 + 穿搭推荐；衣橱、我的为已开发功能；达人 / 店铺 / 订单 / 购买 / 试穿未开发。push 到 `main` 由 GitHub Actions 自动构建发布到 Surge。**安全状态**：旧 DeepSeek Key 曾打进前端 bundle；代码层已剥离、Actions Secret `VITE_AI_API_KEY` 已删除，线上产物 `sk-` 已清零。旧 Key 已在 DeepSeek 控制台吊销；AI 代理已迁阿里云 FC（Key 仅存函数环境变量，前端不读 Key、不带 Authorization），旧 CF Worker 因 `*.workers.dev` 国内被墙搁置备查。

## 1. 关键路径与本地环境

| 项 | 值 |
| --- | --- |
| 主项目目录（Windows 本机） | `C:\Users\22624\Doubao\chats\2026-11-29\new-chat` |
| 仓库目录（Windows 本机） | `...\new-chat\outfit-assistant` |
| 云主机副本（vm, Linux） | `/home/user/Doubao/chats/38457376741913346/outfit-assistant`（2026-12-01 从 main 克隆，Node 22，已 `npm ci` + 构建通过） |
| 源码交付包 | `...\new-chat\outfit-assistant.zip`（排除 node_modules/.git/dist/*.db） |
| 部署凭证说明 | `...\new-chat\surge部署信息.txt`（含 Surge 账号/密码/Token，**不入库**） |
| Git 可执行文件 | `C:\Program Files\Git\cmd\git.exe`（不在默认 PATH，调用要写全路径） |
| 系统 Node | `C:\Program Files\nodejs\node.exe` v26.13.1，`npm.cmd` 11.20.0 |
| 沙箱 Node | 另一套 runtime（自带 npx），与系统 Node 独立 |
| 常用命令 | `npm run dev`（本地开发）、`npm run build`（tsc + vite + `scripts/fallback.mjs` 生成 404.html）、`npm run preview` |

## 2. 仓库与部署

| 项 | 值 |
| --- | --- |
| 远端 | `https://github.com/hkbok1/outfit-assistant.git`（**私有**） |
| 分支 | `main`；远端 HEAD `27a6261c` |
| 线上地址 | **https://hkb-outfit.surge.sh** （HTTPS，Surge 免费静态托管，全球 CDN） |
| 自动部署 | `.github/workflows/deploy-surge.yml`：push `main` 或手动 `workflow_dispatch` → `npm ci` → `npm run build` → `npx surge@0.57.1 ./dist hkb-outfit.surge.sh`。流水线仅注入 `SURGE_TOKEN`，已无 `VITE_AI_API_KEY` 注入行 |
| 流水线鉴权 | 仓库加密 secret `SURGE_TOKEN`（已写入；不在代码里出现） |
| 手动备用 | 见 `surge部署信息.txt`：本地 build 后用 `SURGE_TOKEN` 环境变量 `npx surge ./dist hkb-outfit.surge.sh` |
| 托管账号 | 邮箱 `2262493292@qq.com`；密码/Token 见 `surge部署信息.txt` |

### SPA 回退（三套并存）

- Surge：构建末尾 `dist/404.html`（复制自 index.html，`scripts/fallback.mjs`）。
- Netlify：`public/_redirects`（`/* /index.html 200`）。
- Vercel：`vercel.json`（rewrites `/(.*)` → `/index.html`）。

## 3. 功能现状

### 3.1 已上线（首页可见）

| 模块 | 状态 | 关键文件 |
| --- | --- | --- |
| 天气卡片 | 已完成：定位城市；定位失败回退默认泉州（24.93,118.61）；可搜索其他城市；展示温度/晴雨/风速/湿度/降水。多源：主 和风天气（国内直连，专属 Host + key；实时 now 优先，退 3d 首日近似）→ 备用 Open-Meteo → 备用 wttr.in；每源 8 秒超时、重试 1 次，失败自动切下一个源；全部在线源都败才读 localStorage 缓存，无缓存显示「天气获取失败，请检查网络」。城市搜索：离线库优先（中文瞬时命中），在线兜底，300ms 防抖 + loading + 结果/无结果/失败文案。第八步加固：整条链路 15s 全局硬超时总闸（到点 abort 强制降级）；控制器按批次隔离；定位移出首屏主链路后台补刷；init/pickCity try/finally 收敛终态；定位与档案读取带兜底超时；防重入守卫；全链路 `[weather]` 日志 | `src/lib/weather.ts`、`src/lib/cities-cn.json`、`src/pages/HomePage.tsx`、`src/lib/profile-store.ts` |
| 穿搭建议文案 | 已完成：按 6 档温度 + 雨/雪/风/晴规则生成上装/下装/外套建议；有身体档案附尺码提示，无档案不阻断 | `src/lib/outfit-advisor.ts`、`src/lib/size.ts` |
| 搭配方案推荐 | 已完成（第十一步）：独立规则引擎按气温六档 + 天气状况 + 风格标签，结合衣橱衣物生成 3 套方案（日常休闲/通勤利落/运动户外），每套附理由；衣橱缺品用 mock 商品兜底；「换一批」换 seed 重排。规则集中在规则引擎，不接真实 AI 接口。**批一**：空衣橱时不展示三套 mock 方案与缺品汇总，改 `buildFormulaOutfit` 纯本地品类公式卡（温度带 + 品类公式 + 一条配色/场合规则），附「拍一件衣服，推荐更懂你」识衣引导；公式卡可 canvas 生成 1080×1440 竖屏分享图（系统字体栈、仅公式内容、无商品/价格/链接）。有衣橱仍出三套方案，结构不变。**批二**：新增通勤/约会/面试/运动四场景选择器（纯本地规则映射既有主题，选中过滤匹配主题方案，面试不出运动装；选中场景用场景规则覆盖温度档默认规则）；公式卡可切换「看看上身效果」人偶视图（B 日系水彩插画 22 件，按温度档 + 槽位分层叠穿，缺图 / 加载失败回退中性色块）；分享图右侧 Canvas 异步绘入同源插画叠穿层、文字公式保留。**批四**：展示层按衣橱三态分流——空衣橱公式主导（mock 降为补充位不主导）、半衣橱混合拼图（实拍占槽 + 缺口插画占位 +「缺」角标 + 缺口段外链；凑不出公式降级 A 线并标「你已有」）、满衣橱实拍平铺卡 + 本地取色素体真色示意；构建期合成六档整套静态图，人偶视图默认整套、「换一件试试」切分层；stylist 改为一条规则 + 一个照抄方案；manifest 单品 `extent`/`type=full` 标记；5 头身素体替换中性轮廓。引擎 `pickWardrobe`/`generateOutfits` 组合逻辑不动 | `src/lib/recommend.ts`、`src/components/outfit/OutfitRecommend.tsx`、`src/components/outfit/FormulaOutfitCard.tsx`、`src/components/outfit/SceneSelector.tsx`、`src/components/outfit/MannequinView.tsx`、`src/lib/share-card.ts`、`src/pages/ProductPage.tsx` |
| AI 造型师点评 | 已完成（第十二步）：首页新增点评卡片，组装天气/衣橱/档案/档位 prompt 经代理调 DeepSeek `deepseek-flash`；第二十七步起**不再读取前端 Key**，请求打 `${代理}/stylist`，Key 仅存 Worker secret；8s 超时、会话限次 10、代理未配置/失败/超限降级不阻塞首页；429 走限次分支。缺品卡片改淘宝/京东外链新窗口打开，不做站内下单。第二十四步：请求体补 `thinking:{type:'disabled'}`，避免思考链吃光 320 token 或拖过 8 秒超时致空文案；关思考后实测 136/147 字、质量不变 | `src/lib/stylist.ts`、`src/lib/shop-links.ts`、`src/components/outfit/StylistCard.tsx`、`src/lib/proxy-config.ts`、`worker/worker.js` |
| AI 识衣填标签 | 已完成（第十四步）：衣橱选图后「AI 自动识别」按钮，图片压到 1024px 内转 base64 调 `deepseek-flash`，返回 JSON `category/color/style/season` 经枚举校验后回填下拉，可手改再保存；10s 超时、同图缓存、失败/无 Key 静默回退手动填表不阻塞上传；提示词独立在 `vision.ts`。第十六步修复：上传不再被文件名规则拦截——可解码图片一律接受写预览，规则仅预填标签、命中不到保持默认不报错；OTHER 灰色软提示不阻断；配 Key 选图后静默自动 AI 回填，与手动按钮同路径共用缓存；仅解码失败才提示「图片无法读取，请换一张」。第十七步识别增强：多件同框时选最显眼主体一件判断、不因多件放弃；AI 输出中文名 `name`（未被用户改过才覆盖预填名）与 `multi_item` 标记，多件出灰字提示；表单常驻「一次拍一件，识别更准」。第十九步：识别结果改 `garments[]` 数组——多件同框每件一对象按显著性降序、单件长度 1、整图无衣物返回空数组；删除 `multi_item`（数组长度即含义），`max_tokens` 500、超时 15s；≥2 件出黄色横幅「检测到 N 件」进拆分确认视图逐条保存（含 `judgeFit`），error/空数组橙字提示「AI 识别失败或超时」可重试或手填，`no-key` 仍静默；拆分多条共用原图缩略图，编辑页暂不支持各自换图。第二十步提示词细化：分层穿搭外套敞开露出内搭时内搭独立成件、下装独立成件；单图最多 8 件按显著性截断（归一化层同步 `slice(0,8)`）。第二十二步修复：识衣请求关闭思考模式（`thinking.disabled`），避免 reasoning 链吃光 `max_tokens` 致 `content` 为空被判 error；额度提至 800。第二十三步：每件附归一化 bbox `[x,y,w,h]`（0~1），`isValidBbox` 校验（4 有限数、0~1、宽高 ≥0.05），非法回退整图；`cropBlob` 按 bbox 从原图 canvas 矩形裁剪生成每件专属 JPEG Blob，裁剪宽高 <5% / ctx 失败 / `toBlob` 为 null / 异常均静默回退原图；拆分与批量列表预览同步显示裁剪图。`ClothCard` 仅 `FIT/LOOSE/TIGHT` 渲染合身标签，`fit=null` 或 `UNKNOWN` 不渲染「数据不足」。第二十四步：成对穿戴物（鞋/袜/手套）按双计数、左右两只合并一件、bbox 框整双（单件衣物仍逐件拆）；季节先例——外套/夹克/卫衣/毛衣必须具体季，衬衫/牛仔/长裤优先春秋，仅白 T/背心/薄内搭等基础款允许 ALL。第二十五步：成对规则改为按外观判同、位置无关（同色同款两只即一双，与左右/上下/斜对角/交错无关）；代码层批次内去重——同次识别中 `category+color+style+名称(剥离尾部序号)` 一致的多件并为 1 件，bbox 取并集，保留首件；只作用本次识别结果，不动已存衣橱，分两次上传同款仍各存一条。第二十七步起**不再读取前端 Key**，请求打 `${代理}/vision`，Key 仅存 Worker secret，代理未配置静默降级。**批二**：首页天气卡后加「拍一件试试」C 位入口，直达 `/wardrobe?new=1` 展开单件上传表单，零配置开箱即用 | `src/lib/vision.ts`、`src/components/wardrobe/ClothForm.tsx`、`src/components/wardrobe/BatchUploadForm.tsx`、`src/components/wardrobe/ClothCard.tsx`、`src/components/wardrobe/GarmentConfirmList.tsx`、`src/pages/HomePage.tsx`、`src/pages/WardrobePage.tsx` |
| PWA 可安装 | 已完成：manifest、Service Worker、192/512/maskable 图标、iOS meta；生产环境注册 SW | `public/manifest.webmanifest`、`public/sw.js`、`public/icons/`、`index.html`、`src/main.tsx` |
| 底部导航 | 三 Tab：首页 / 衣橱 / 我的；发现入口已隐藏，`/discover` 直访重定向首页，占位组件保留 | `src/components/BottomNav.tsx`、`src/App.tsx` |

### 3.2 内测已放开入口与占位页

| 模块 | 路由 | 状态 / 关键文件 |
| --- | --- | --- |
| 衣橱（上传/展示/筛选/合身标签） | `/wardrobe` | **已放开、可用**。上传分「单件上传」（`ClothForm`）与「批量上传」（`BatchUploadForm`：多选串行解码+AI、间隔 ≥500ms、确认列表逐条保存并汇总成功/失败、损坏行标红可移除、空名兜底未命名衣物；第十九步起每张照片 AI 返回的 `garments` 数组展开为多行；第二十三步起每件按 bbox 裁剪出专属 Blob 与预览图（裁剪失败回退整图），进度仍按照片张数计、保存汇总按记录条数计；单张 error 行内「AI 识别失败」标记不阻断）。第二十六步：保存前比对衣橱已有同款（品类+颜色+风格+归一名称一致），单件弹确认可继续存，拆分/批量重复行黄色标注「衣橱已有同款」、汇总注明重复条数；软提醒不拦截，不改动已存数据。`src/pages/WardrobePage.tsx`、`src/components/wardrobe/*`、`src/lib/wardrobe-store.ts`、`src/lib/tagging.ts` |
| 我的（身体档案/合身判断/备份） | `/profile` | **已放开、可用**。第二十八步：导出备份（衣橱全部记录图片转 base64 + 档案，带 schemaVersion 的单个 JSON，文件名含日期）；导入备份（校验 schema/必填 → 预览条数 → 确认写入，默认跳过同款、不覆盖不删除，汇总新增/跳过/失败；>100MB 前置提示；非法 JSON 不半写入）。`src/pages/ProfilePage.tsx`、`src/lib/backup.ts`、`src/components/profile/BodyProfileForm.tsx`、`src/lib/fit.ts`、`src/lib/profile-store.ts` |
| 发现（达人/店铺/订单/购买） | `/discover` | **入口已隐藏、占位组件保留**；直访 `/discover` 重定向首页，不出空占位页；功能未开发。`src/pages/DiscoverPage.tsx` |
| 识别/OCR 适配器 | 本地规则适配器，接口预留可换多模态模型；衣物识别按文件名/规则匹配，吊牌尺码从文件名正则匹配，**真实图片 OCR 未接入** | `src/lib/vision.ts` |
| 数据模型 | Prisma + SQLite 7 张表；运行时原型实际用 IndexedDB，`dev.db` 不入库 | `prisma/schema.prisma`、`src/types/models.ts`、`src/lib/db.ts` |

### 3.3 尚未实现（产品长期规则，MVP 不做）

- 衣服上传后的**模拟上身/试穿效果图**；达人入驻卖衣服；站内直接购买（类得物，不跳外链）；商品需有实物图；用户上传照片展示上身效果。这些在项目长期规则里，后续迭代再开放对应入口。

## 4. 技术要点

- 栈：React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + react-router-dom 7 + lucide-react。
- 本地存储：IndexedDB（衣橱、身体档案，单条档案 key=`me`）；Prisma 仅作模型与类型参考。
- 外部接口：
  - 当前天气（主源，和风，带 key + 专属 Host）：`https://{专属Host}/v7/weather/now?location={lng,lat}&key={KEY}`；实时不可用退 `/v7/weather/3d` 首日。KEY/Host 在 `src/lib/weather.ts` 顶部常量；前端直出属低敏感暴露，后续可改后端代理中转。
  - 当前天气（备用源 1）：`https://api.open-meteo.com/v1/forecast`（参数 current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,precipitation）
  - 当前天气（备用源 2）：`https://wttr.in/{lat},{lon}?format=j1&lang=zh`（WWO 天气码在 `describeWttr` 本地映射）
  - 城市搜索：先匹配内置离线库 `src/lib/cities-cn.json`（2293 条中国城市/区县，含省份与经纬度）；未命中再走 `https://geocoding-api.open-meteo.com/v1/search`（拼音/英文/国外城市，8s 超时）
  - 逆地理编码：`https://api.bigdatacloud.net/data/reverse-geocode-client`
- 推荐规则：温度分 6 档，叠加雨/雪/风/晴天气修正；尺码读身体档案，缺失则提示按常穿尺码选。推荐纯本地，无天气数据时卡片显示占位文案，不报错。
- 天气缓存：localStorage key `outfit-weather-cache-v1`，存城市/经纬度/天气数据/写入时间戳；接口失败读缓存，标注「缓存于 X 分钟前」。
- 构建产物在 `dist/`；`dist/`、`node_modules/`、`*.db*` 均被 `.gitignore` 排除。

## 5. 验收记录（2026-11-29）

- [x] 浏览器打开生产地址：天气卡片（泉州 21°C 晴，风速/湿度/降水）与穿搭建议卡片正常渲染。
- [x] 线上 `/`、JS/CSS、manifest、SW、192/512 图标、`404.html` 全部 200；manifest 名称「穿搭助手」，start_url `/`。
- [x] 流水线首次运行 **success**：Checkout / Setup Node / `npm ci` / Build / Publish to Surge 全绿（run `46240280345`）。
- [x] 天气双源改动 run `46635618932` success；城市搜索离线库改动 run `46638884349` success（HEAD `9b5fcf2`）；`npm run build` 通过、lint 0 错误，线上 JS 哈希与本地构建一致，wttr.in 备用源、缓存 key、降级文案、五城市数据与搜索文案均在产物中。
- [x] 天气接口实测返回数据（20.1°C，晴，code=0）；地理编码与逆地理接口 200。
- [x] 2026-12-01 云主机重新克隆 main，`npm ci` + `npm run build` 通过；产物 JS 哈希与线上一致。
- [x] 第八步卡死修复 run `46646707232` success（HEAD `43b24eb`）；本地 build 通过、lint 0 错误；离线桩实测双源失败走缓存降级、挂起场景 15s 总闸强制降级，均不永久 loading；线上 JS `index-CCh7UVpx.js` 200，含总闸日志与超时降级文案。
- [x] 第九步和风主源接入：run `46653943430` success（HEAD `3c8f298`，deploy 各步骤 Checkout / Setup Node / Install / Build / Publish to Surge 全绿）。**本机验证**：专属 Host 下 now/3d 均 code=200（泉州 18℃ 晴、北京 3℃ 阴、杭州 16℃ 阴）；`npm run build` 通过、lint 0 错误；本地产物 JS `index-_rh_B_8D.js` 含和风 Host / `/v7/weather/now` / `/v7/weather/3d` / KEY，Open-Meteo 与 wttr 兜底保留。**线上验证**：线上 JS `index-_rh_B_8D.js`（与本地哈希一致）200，包内含和风 Host、now/3d 端点、KEY 及 Open-Meteo/wttr 兜底、缓存 key；index.html / CSS / manifest / 404.html 均 200。真机手机网络连通性由用户自行复核。
- [x] 第十步内测放开入口：run `46658960049` success（HEAD `87dcd21`，deploy 各步骤 Checkout / Setup Node / Install / Build / Publish to Surge 全绿）。**本机验证**：`npm run build` 通过、lint 0 错误；本地产物 JS `index-Cz7QXqna.js` 含四 Tab（首页/衣橱/发现/我的）与 `/wardrobe`、`/discover`、`/profile` 三路由及未开发占位文案。**线上验证**：线上 JS `index-Cz7QXqna.js`（与本地哈希一致）200，包内含四 Tab、三路由与占位说明；index.html / JS / manifest / 404.html 均 200；深链路由 404.html 副本回退（既有 SPA 方案）。真机页面点选由用户自行复核。
- [x] 第十一步规则引擎穿搭推荐：run `46667440935` success（HEAD `195236d`，deploy 各步骤 Checkout / Setup Node / Install / Build / Publish to Surge 全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（4 条 `set-state-in-effect` 警告，3 条历史 + 1 条新增 ObjectURL 图，沿用既有 `ClothCard` 模式）；本地 preview 实测泉州 18℃ 晴（MILD 档）下三套方案卡片、推荐理由、每套缺品栏、缺品汇总、换一批重排、`/product/mock-...` 详情占位页均正常。**线上验证**：线上 JS `index-COyyBPcZ.js`（与本地哈希一致）200，包内含「今日搭配方案」`/product/`、日常休闲/通勤利落/运动户外三主题、「你衣橱还缺这件」「换一批」；CSS `index-BbuJGvvB.css` / manifest / 404.html 均 200；深链 `/product/...` 走既有 404.html SPA 副本回退。真机点选与天气连通由用户自行复核。
- [x] 第十二步 AI 造型师 + 外链跳转：run `46676354780` success（HEAD `8660fa9`，deploy 各步骤 Checkout / Setup Node / Install / Build / Publish to Surge 全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地 preview 实测无 Key 态显示「未配置」降级文案；缺品卡片与汇总栏均出淘宝 / 京东按钮，外链关键词为「男式 + 商品名 + 风格词」；造型师卡片标题、正文与底部留白正常，天气与规则搭配不受影响。**线上验证**：线上 JS `index-CXAgbXZh.js`（与本地哈希一致）200，包内含「AI 造型师点评」`deepseek-chat`、`s.taobao.com` / `search.jd.com`、「换一个建议」「未配置」「暂不可用」；CSS `index-BFFtnY5k.css` / manifest / 404.html 均 200。成功态需配置真实 `VITE_AI_API_KEY` 后在线复核；超时 / 失败 / 限次为代码分支降级。真机点选与外链跳转由用户自行复核。
- [x] 第十三步模型切换 deepseek-flash：run `46799857349` success（HEAD `6ae283c`，deploy 各步骤全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地产物 JS `index-AMDB-4vR.js` 含 `deepseek-flash`、无 `deepseek-chat`。**线上验证**：线上 JS `index-AMDB-4vR.js`（与本地哈希一致）200，`deepseek-flash` 1 处、`deepseek-chat` 0 处；接口端点、Key、8s 超时、限次 10 与各降级分支不变。
- [x] 第十四步 AI 识衣自动填标签：run `46801577932` success（HEAD `e0123bd`，deploy 各步骤全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地 preview 实测表单「AI 自动识别」按钮在无图时禁用，品类/颜色/风格/季节下拉默认值正常；本地产物 JS `index-BrnrytKg.js` 含「AI 自动识别」`image_url` `image/jpeg` 与枚举标签。**线上验证**：线上 JS `index-BrnrytKg.js`（与本地哈希一致）200，`AI 自动识别` 1 处、`image_url` 2 处、`deepseek-flash` 2 处、`image/jpeg` 1 处；CSS `index-DdtsAELb.css` / manifest / 404.html 均 200。成功识别态需配置真实 `VITE_AI_API_KEY` 并选实物照片在线复核；超时/无 Key/解析异常为静默回退分支，不阻塞保存。真机选图与回填由用户自行复核。
- [x] 第十五步 Key 配置与线上注入：run `46806729407` success（HEAD `951cb1f`）。**本机验证**：`.env` 写入 `VITE_AI_API_KEY`（gitignore 忽略，不入库）；代码均走 `import.meta.env.VITE_AI_API_KEY`，无 `process.env`；`npm run build` 产物 JS `index-DsIf2Zh0.js` 含 `sk-` 前缀、无 `import.meta.env` 残留。**线上验证**：Secret `VITE_AI_API_KEY` 已写入仓库 Actions Secrets；workflow Build 步骤 `env: VITE_AI_API_KEY: ${{ secrets.VITE_AI_API_KEY }}`；线上 JS `index-DsIf2Zh0.js`（与本地哈希一致）200，`sk-` 3 处、Key 前缀命中、无变量残留。AI 点评 / 识衣成功态仍需真机联网调用模型复核。
- [x] 第十六步修复上传被规则误拦：run `46811137481` success（HEAD `ce98abf`，deploy 各步骤全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（4 条既有 `set-state-in-effect` 警告，无新增）；本地产物 JS `index-CP6AYz48.js` 含「未识别到品类」「图片无法读取」「AI 自动识别」`createImageBitmap`；表单内已无 `recognizing` / `isGarment` / `recognizeGarment` 残留。**线上验证**：线上 JS `index-CP6AYz48.js`（与本地哈希一致）200，软提示 1 处、解码失败文案 1 处、`createImageBitmap` 2 处；CSS `index-DdtsAELb.css` / manifest / 404.html 均 200。随机编码文件名照片进表单、预览正常，配 Key 自动回填、手动按钮缓存命中不重复请求；模型成功态需真机联网复核。
- [x] 第十七步识别增强（多件兜底 + AI 起名）：run `46816368350` / `46816370577` / `46816847239` 均 success（HEAD `503d3b5`，deploy 全绿；末次为并发部署竞态后 `workflow_dispatch` 重跑对齐）。**本机验证**：`npm run build` 通过、lint 0 错误（4 条既有警告，无新增）；本地产物 JS `index-DOFtQr3v.js` 含 `multi_item`、「一次拍一件」「照片含多件衣物」「藏青西装外套」「不要因为多件」。**线上验证**：线上 JS `index-DOFtQr3v.js`（与本地哈希一致）200，上述新文案均命中；CSS / manifest / 404.html 均 200。单件白 Polo 四标签回填且 name 变中文；两件同框至少回填一件标签 + 多件提示；模型成功态与多件判断准确度需真机联网复核。
- [x] 第十八步批量上传：run `46818989361` success（HEAD `5ad1a0e`，deploy 全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（5 条警告：4 条既有 effect 警告 + 批量组件预览 URL cleanup 1 条）；本地产物 JS `index-B7cFZEG0.js` 含「批量上传」「单件上传」「全部保存」「保存完成」「未命名衣物」「选择多张」。**线上验证**：线上 JS `index-B7cFZEG0.js`（与本地哈希一致）200，上述文案均命中；index.html / manifest / 404.html 均 200。批量多选串行识别、确认列表逐条保存与成功/失败汇总、损坏行标红移除，需真机选图复核；单件上传流程回归不变。
- [x] 第十九步多件拆分 + AI 失败可见化：run `46823301176` success（HEAD `de4b264`，deploy 全绿；git https 不通，经 Git Data API 单 commit 入库，仅触发一次 deploy）。**本机验证**：`npm run build` 通过、lint 0 错误（5 条既有警告，无新增）；本地产物 JS `index-CPwaRg5b.js`、CSS `index-CqYqHEwa.css`，含 `garments`、「检测到」「拆分为」「AI 识别失败」「未命名衣物」。**线上验证**：线上 JS `index-CPwaRg5b.js`（与本地哈希一致）200，`garments` 3、「检测到」1、「拆分为」1、「AI 识别失败」3、「未命名衣物」5；index.html / manifest / 404.html / CSS 均 200。单件白 Polo → 数组长度 1 回填、name 中文；两件同框 →「检测到 2 件」横幅 → 拆分确认 2 行、品类各自正确 → 保存衣橱 +2、名称不同；断网/无 Key →「AI 识别失败」提示、手填可用；批量 2 张（1 单件 + 1 两件）→ 确认列表 3 行、汇总「成功 3 件」。真机联网模型拆分准确度、批量条数与衣橱增量需用户自行复核；已知限制：拆分多条共用原图缩略图，编辑页暂不支持各自换图。
- [x] 第二十步提示词细化（分层内搭独立成件 + 单图上限 8 件）：run `46824844570` success（HEAD `e5815b6`，deploy 全绿）。**本机验证**：`npm run build` 通过、lint 0 错误（5 条既有警告，无新增）；本地产物 JS `index-iJXPekT8.js`，含「内搭」「8 件」「分层穿搭」。**线上验证**：线上 JS `index-iJXPekT8.js`（与本地哈希一致）200，「内搭」2、「8 件」3、「分层穿搭」1、`garments` 3、「AI 识别失败」3；manifest / 404.html 200。**验收用例（待真机复核）**：两张人台各一套——左藏青夹克 + 白衬衫 + 蓝牛仔阔腿裤，右棕色连帽外套 + 灰衬衫 + 棕阔腿裤；期望拆分列表 4~6 行（两件外套 + 两条裤子必须有，内搭可见则应有），名称如「藏青夹克」「棕色阔腿裤」，品类落外套/上装/下装，季节风格非默认值；保存后衣橱数量与行数一致、缩略图共用原图；AI 失败时表单必须出橙色提示、不静默全默认。
- [ ] 第二十一步真机复核（拆分 / 失败分支 / 回归）：**工程侧已核对、真机待点选**。本机 `npm run build` 通过、lint 0 错误（5 条既有警告），工作区干净 HEAD `7e2a34a`；线上 JS `index-iJXPekT8.js` 与本机一致，提示词串命中，manifest / 404 200；链路走查（横幅 → 拆分多行共用缩略图 → 逐条保存计数；error 橙字；no-key 静默；批量展开多行、进度按张、汇总按条）与枚举映射一致；`.env` 未入库、无明文 Key，DeepSeek 探针 200。**待真机**：双套图 `10752.jpg` 拆分 4~6 行、品类/季节/风格落值、中文名、衣橱数=条数；断网/无 Key/超时三分支表现；单件 Polo 回归、批量 2 张汇总条数。本轮无代码改动、无新 commit/run；真机结果回传后再判定是否调提示词。
- [x] 第二十二步修复识衣思考链空结果：run `46829996357` success（HEAD `40ab18a`，deploy 全绿）。**根因**：deepseek-flash 默认开思考，识衣 `max_tokens 500` 被 `reasoning_content` 耗尽，`finish=length`、`content=""`，前端判 error；接口 200、Key 有效、纯文本对照正常，非图/网络/拆分问题。**修复**：识衣请求加 `thinking:{type:"disabled"}`，`max_tokens` 500→800。**本机验证**：build 通过、lint 0 错误（5 条既有警告），JS `index-D4Jl90wh.js`。**线上验证**：线上同哈希 200，`thinking` 1、`garments` 3、「AI 识别失败」3，manifest/404 200。**直连对照**：关思考后同一张双套图一次返回 6 件（蓝外套/白内搭/蓝牛仔裤/棕夹克/灰内搭/棕长裤，品类 OUTER/TOP/BOTTOM、风格 CASUAL、中文名）；内搭与裤子季节保守落 ALL。关思考后的真机分批落值、保存条数与衣橱增量仍需联网复测。遗留：`stylist.ts` 点评 320 token 未关思考，同类风险待评估。
- [x] 第二十三步修复拆分卡片同图 + 误挂「数据不足」：run `46836966134` success（HEAD `09cf629`，deploy 全绿；git https 间歇 reset，经 Git Data API 单 commit 入库）。**bbox 探测**：同参数直连（flash / 关思考 / 800 token / 0.2）同图 3 次，JSON 解析 3/3、bbox 合法 12/12（4 有限数、0~1、宽高 ≥0.05）；仅认出 4 件漏内搭、坐标偏小（输入为截图缩略图），格式可行故做裁剪。**问题 1（裁剪）**：`vision.ts` 增 `Bbox` 类型 / `bbox` 字段 / `isValidBbox` / `cropBlob`；提示词补 bbox 规则与示例；`normalizeItem` 非法 bbox 置 null；按 bbox canvas 裁出每件专属 JPEG Blob，预览同步裁剪图；失败（null/非法/宽高 <5%/ctx 失败/toBlob null/异常）静默回退原图。**问题 2（标签）**：`ClothCard` 仅 `FIT/LOOSE/TIGHT` 渲染标签，`fit=null`/`UNKNOWN` 返回 null 不输出；`judgeFit` 链路不改。**本机验证**：build 通过、lint 0 错误（4 条既有警告，两处预览 cleanup 警告已消除），JS `index-BOowCvH0.js`、CSS `index-CqYqHEwa.css`。**线上验证**：线上 JS `index-BOowCvH0.js`（与本地哈希一致）200，`bbox` 8、`garments` 3、「数据不足」2（仅存于未引用的 `FIT_META.UNKNOWN` 条目）、「合身」5、「偏宽松」1。**待真机**：双套图拆 6 件后 6 张卡图片各不相同且无「数据不足」；单件回归；带吊牌尺码 + 身体档案仍显合身/偏宽松/偏紧；bbox 缺失/裁剪失败回退整图不报错。遗留：截图缩略图漏内搭、bbox 偏小；建议后续直接传衣物原图。
- [x] 第二十四步成对计数 + 季节先例 + stylist 关思考：run `46856492217` success（HEAD `5ff23fe`，deploy 全绿；git https 间歇 reset，经 Git Data API 单 commit 入库）。**A 成对**：提示词约定鞋/袜/手套按双计数、左右两只合并一件、bbox 框整双，并排几双出几件，单件衣物仍逐件拆。**C 季节**：外套/夹克/卫衣/毛衣必须具体季，衬衫/牛仔/长裤优先春秋，仅白 T/背心/薄内搭允许 ALL；兜底句收窄为颜色/风格填 OTHER。**B stylist**：请求体补 `thinking:{type:'disabled'}`，0.8 温度、320 token、8s 超时不变。**直连探测**：两双鞋图新旧规则各 3 次均稳定 2 件（黑/白各一双），未逐只拆；双套图旧规则季节 0/11 全 ALL，新规则 14/14 具体季（外套 AUTUMN、衬衫/牛仔/长裤 SPRING/AUTUMN）；stylist 关思考 2 次 `finish=stop`、无 reasoning_content、文案 136/147 字在 100~150 区间。**本机验证**：build 通过、lint 0 错误（4 条既有警告），JS `index-C_aNMoXS.js`。**线上验证**：线上同哈希 200，`thinking` 2、「成对」1、「先例」2。**待真机**：2 双鞋图 → 衣橱 2 条、每条裁剪图是一双；上下装拆分回归；造型师点评正常出文案。遗留：外观相同 4 只平铺的成对计数仅提示词约束、代码层未做同品类去重。
- [x] 第二十五步成对计数修复 + 批次去重兜底：run `46861051173` success（HEAD `1031520`，deploy 全绿；git https 间歇不通，经 Git Data API 单 commit 入库）。**现象**：2×2 网格同款两双鞋（粉/蓝各一双）被逐只识别成 4 条，期望 2 条。**改动**：① 提示词成对规则由「左右位置配对」改为「按外观判同、位置无关」——同色同款两只即一双，无论左右/上下/斜对角/交错；同款 4 只=2 双按色款两两合并、bbox 框并集；异色异款分别成双；单只样鞋 1 件；单件衣物仍逐件拆。② `vision.ts` 新增 `mergeDuplicates`：归一后同次识别内 `category+color+style+名称(trim 并剥离尾部数字/圈号序号)` 一致的多件并 1 件，bbox 取并集（左上 min、右下 max 回推宽高），保留首件顺序与其余字段；去重仅作用本次结果，不动已存衣橱，分两次上传同款仍各存一条。**探测**：两双鞋 3 次均 2 件；三双不同款 2 次均 3 件；单只 3 次均 1 件（一次偶发解析失败，重跑正常）；双套衣服 2 次各 4 件逐件拆、未误并、季节 8/8 具体；本地去重单测 10/10（含序号名剥离、bbox 并集、混合不并、品类不同不并、空 bbox 取非空）。**本机验证**：build 通过、lint 0 错误（4 条既有警告），JS `index-B89PBIwU.js`。**线上验证**：线上同哈希 200，「外观判同」1、「并集」1、「成对」1，manifest/404 200。**待真机**：2 双鞋图 → 衣橱 2 条且裁剪图各为一整双；上下装拆分回归；同款分两次上传仍各存 1 条。遗留：去重基于文本键，同款两只被起不同名时可能漏并，后续可加视觉相似度兜底。
- [x] 第二十六步保存前同款检测提醒：run `46883100992` success（HEAD `29c99ac`，deploy 全绿；git https 间歇不通，经 Git Data API 单 commit 入库）。**现象**：衣橱同款各存两遍（蓝鞋 ×2、粉鞋 ×2），保存时无提醒。**根因**：上一步去重只合并同次识别数组内条目，保存层不比对已有记录，跨次上传重复入库。**改动**：`wardrobe-store` 新增同款判定（`garmentKey`/`isSameGarment`/`findExistingSame`，品类+颜色+风格+归一名称一致，名称剥离尾部序号）；单件保存前 `confirm` 提示已有同款、取消不存；拆分/批量确认列表重复行黄色标注、汇总注明「其中 N 件与衣橱已有同款」；软提醒不拦截、不改动已存数据。**本机验证**：build 通过、lint 0 错误（4 条既有警告），JS `index-PFzaeBRQ.js`。**线上验证**：线上同哈希 200，「衣橱已有同款」4、「与衣橱已有同款」2，manifest/404 200。**待真机**：单件再传同款弹确认；拆分/批量重复行出黄标；汇总注明重复；两双同款不同码仍可选择保存。历史 4 条重复不自动清理，可手动删除；后续可加「清理重复」入口与视觉相似度兜底。
- [~] 第二十七步前端剥离 Key + Worker 代理化：commits `ef11147`（前端去 Key）、`b3ddd4c`（Worker + 429）；runs `46889624819` / `46890349986` 均 success。**根因**：`VITE_` 前缀变量必然打进 bundle，旧 Key 经 workflow Secret 注入构建环境后被 Vite 内联进 `import.meta.env` 对象并拼进 `Authorization` 头，线上 `index-PFzaeBRQ.js` 泄露 2 处 Bearer Key。**改动**：新增 `proxy-config.ts`（只读公开代理基地址 `VITE_AI_PROXY_URL`）；`vision.ts`/`stylist.ts` 删 Key 读取与 Authorization 头，改打 `${代理}/vision`、`/stylist`，可用性判定改为代理已配置；点评 429 → `limit`；`worker/worker.js` 透传 DeepSeek，Key 取 Worker secret `DEEPSEEK_API_KEY`，CORS 白名单两源、体 ≤2MB、每 IP 每分钟 10 / 全站每日 500、超限 429；`worker/README.md` 部署说明；`.env.example` 改代理地址。**本机验证**：build 通过、lint 0 错误（4 条既有警告）；本地 `dist` 内 `sk-` 命中 0、`api.deepseek.com` 命中 0。**处置进展**：① 旧 Key **已经用户确认在 DeepSeek 控制台吊销**；新 Key 未生成，AI 识衣/点评当前静默降级；② 构建注入源头已切断——网页编辑器提交 workflow 报 `File could not be edited`（分支未保护、账号 admin/push，非拦截；PAT 无 workflow scope，API 改 workflow 404），改为直接删除 Actions Secret `VITE_AI_API_KEY`（仅留 `SURGE_TOKEN`），`workflow_dispatch` 重部署后线上 JS `index-DFX5_S3V.js` 实测 `sk-` 0、`VITE_AI_API_KEY` 仅空串占位；workflow 内两行空引用为冗余、不泄露，待有权限再清；③ Worker 需用户在自己 Cloudflare 账号部署并 `wrangler secret put DEEPSEEK_API_KEY`、配 `VITE_AI_PROXY_URL`。**待线上复核**：Worker 上线后无痕无 Key 环境识衣/点评出结果、连打 429、断代理降级。
- [x] 第二十八步衣橱/档案导出导入备份：commit `bd06843`，run `46890085806` success。**改动**：`backup.ts`（`buildBackup`/`backupFileName`/`parseBackup`/`importBackup`/100MB 阈值），`ProfilePage.tsx` 导出下载 + 文件选择 + 大小确认 + 条数预览 + 汇总/错误。**口径**：导出全部记录图片转 dataURL + 档案，带 `schemaVersion=1`；导入先解析校验（非法 JSON/版本不符/缺名缺图即报错不写库），预览条数后确认写入，同款跳过、不覆盖不删除，汇总新增/跳过/失败；档案仅在无档案时导入。**本机验证**：build 通过、lint 0 错误。**待真机**：导出→清空→导入还原；重复导入不重复；坏文件不污染；超大文件前置提示。
- [x] 第二十九步季节标签温度优先：commit `32562e4`，run `46890531788` success。**改动**：`outfit-advisor.ts` 的 `seasonOf(temperature, month)` 改为 ≥22℃ 夏、15~22℃ 秋、<8℃ 冬，8~15℃ 中间带按月辅助；调用处传入气温。**验收**：20℃ 落秋季（不再冬季）、0℃ 以下冬季、25℃ 夏季。
- [x] 第三十步隐藏发现入口：commit `a5152f7`，run `46890575853` success。**改动**：`BottomNav.tsx` 四 Tab 改三格（首页/衣橱/我的）；`App.tsx` `/discover` 重定向首页，`DiscoverPage.tsx` 组件保留。**验收**：导航三 Tab；直访 `/discover` 回首页不出空占位。本机 build 通过、lint 0 错误；线上 JS `index-CpvEtXgA.js` 200，manifest/404 200。
- [x] 第三十一步 批一冷启动公式卡 + 分享图：commit `50a4ed1`，run `47042113309` success。**本机验证**：`npm run lint` 0 错误（5 条既有 `set-state-in-effect` 警告，无新增）；`npm run build` 通过，JS `index-DOmR6-Rb.js`、CSS `index-DHiAhXl3.css`；产物 `sk-[a-z0-9]{20,}` 0、`api.deepseek.com` 0、`Bearer` 0、新旧 Key 片段 0、`VITE_AI_API_KEY` 0、`fcapp.run` 1。**线上验证**：线上 JS `index-DOmR6-Rb.js`（与本地哈希一致）200，`今日照穿` 3、`保存穿搭图` 1、`拍一件衣服` 1、`公式搭配` 1、`今日搭配方案` 1（有衣橱分支标题保留）；分享图标识 1080/1440、PingFang SC/Microsoft YaHei、`navigator.share`、`toBlob` 均命中。**待真机（#63）**：无痕空衣橱 3 秒内出公式方案、无 mock 商品；存图后相册打开中文无乱码/缺字、圆角布局无裁切、内容是公式不是商品；有衣橱回归推荐结构与季节温度带。
- [x] 第三十二步 批二呈现层改造（识衣 C 位 + 场景选择器 + 人偶叠穿骨架 + 天气核对）：commit `3e72429`，run `47055766915` success（push `main`，deploy 全绿）。**本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增）；`npm run build` 通过，本地 JS `index-DF8Fc0EO.js`、CSS `index-DAAKObos.css`；产物扫描：`sk-` 0、`api.deepseek.com` 0、`Bearer` 0、`VITE_AI_API_KEY` 0、`ghp_` 0；`deepseek` 2 处均为模型名 `deepseek-flash`（走代理）；`fcapp.run` 1。**线上验证**：线上 JS `index-D0CJq1ky.js`（哈希与本地因 Actions 构建环境压缩略有差异，内容已逐条核对）200，CSS `index-DAAKObos.css` 与本地一致；`拍一件试试` 1、`通勤` 5、`约会` 1、`面试` 1、`看看上身效果` 1、`返回公式` 1、`今日照穿` 3、四条场景 tagline（利落耐看/干净精致/稳重得体/轻便透气）各 1；安全项 `sk-`/直连域名/`Bearer`/`VITE_AI_API_KEY`/`ghp_` 全 0；`/`、manifest、`404.html`、CSS、192 图标均 200。改动：首页「拍一件试试」直达 `/wardrobe?new=1`；四场景按钮过滤主题方案；公式卡人偶视图切换；分享图右侧人偶占位层；插画锚点 prompt 与 12 件资产清单存档 `docs/notes.md` 第 43 条，样图闸门搁置待用户通知。**顺手项 C 结论**：天气分歧主因为定位差异（手机真实 GPS vs 桌面默认泉州坐标 + 逆地理失败显「当前位置」），叠加源/缓存时刻不同；同坐标各源仅差约 2℃，非代码缺陷，不改代码。**待真机（#63）**：四场景方案匹配（面试不出运动装）；场景方案分享图可生成；空衣橱出人偶、槽位与公式一致；弱网文字公式 3 秒出、插画不阻塞；识衣拍照回填四标签 + 专属缩略图零配置；失败分支回归不变。
- [x] 第三十三步 批三 B 路线插画量产 + 分层叠穿接入：commit `66d3beb`，run `47066234128` success（push `main`，deploy 全绿）。**本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增）；`npm run build` 通过；`dist/illustrations` 含 22 PNG + `manifest.json`（共约 1.84 MB）；bundle 扫描 `sk-` 0、`api.deepseek.com` 0、`Bearer` 0、`VITE_AI_API_KEY` 0、`ghp_` 0、`workers.dev` 0；`deepseek` 2 处为模型名，`fcapp.run` 1 处代理兜底。**改动**：`src/lib/illustrations.ts`（温度档 + 槽位 → 资产映射）、`MannequinView.tsx`（轮廓底 + 插画图层 + 色块回退）、`FormulaOutfitCard.tsx`（传 band）、`share-card.ts`（异步同源插画 contain 绘入）、`scripts/illustrations-to-alpha.mjs`（四边泛洪去底 + 512 压缩 + manifest）、`public/illustrations/` 22 PNG + README、`.gitignore`（raw 源图与 `.assets-review/` 不入库）。**任务 6 口径**：端侧分割模型权重同源打包懒加载、本地推理、无 Key 无第三方请求，不触「运行时网络请求 + Key」红线；v1 修边笔刷 / 拍摄引导 / 降级裁剪 / 四点微调，v2 四点 warp；模型选型与权重接入下批。**线上验证**：线上 JS `index-B4I6zqWK.js`（与本地因 Actions 压缩略有差异，内容逐条核对）200，CSS `index-DAAKObos.css` 不变；映射资产名 `top-tee-white-cropped`/`knit-sweater`/`sandals`/`down-light` 均命中；`illustrations/manifest.json` 与 22 张 PNG 全部 200（22/22）；安全项 `sk-`/直连域名/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0；`/`、manifest、`404.html`、CSS、192 图标均 200。**待真机（#63）**：人偶视图四档叠穿无错位、无白边杂边；分享图绘入图层、中文布局正常；弱网文字公式 3 秒出、插画不阻塞；水彩人偶定稿底图就位后替换中性轮廓。
- [x] 第三十四步 批四 展示层三线架构：commit `7df137c`，run `47084269162` success（push `main`，deploy 全绿）。**本机验证**：`npm run lint` 0 错误（7 条警告：3 既有 unused、3 既有 effect、1 ObjectURL hook 搬家沿用，无新增类别）；`npm run build` 通过，产物 JS `index-TSgmmRrn.js`；6 张六档整套图入 `dist/illustrations/outfits/`；bundle 扫描 `sk-`/直连/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0，`deepseek` 2 处模型名、`fcapp.run` 1 处代理兜底。**改动**：三态判定 `classifyWardrobe`/`fitSlots`/`partialKind`；A 公式卡、B1 混合拼图卡 `MixedOutfitCard`、B2 降级 A +「你已有」、C1 平铺卡 `FlatOutfitCard`、C2 取色素体 `ColorMannequin` + `dominant-color.ts`；A2 构建期整套脚本 `illustrations-outfits.mjs`；D1 stylist 一条规则 + 方案；D2 manifest `extent`/`type=full`；D3 素体 PNG 替换 SVG 轮廓。**线上验证**：线上 JS `index-Bn9ZJ9GO.js`（与本地因 Actions 压缩略有差异，内容逐条核对）200；`illustrations/outfits/` 六档 PNG 全部 200（6/6）、`manifest.json` 200（`trench-beige` `extent:long`、`dress-floral` `type:full` 落位）、`mannequin-base-female.png` 200；批四文案「这套快齐了」「今日这套」「你已有」「素体真色」「换一件试试」均命中；安全项 `sk-`/直连/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0；`/`、`404.html`、`manifest.webmanifest` 均 200。**待真机（#63/#111）**：空衣橱无 Key 出公式且主导非购买；3 件衣橱出混合卡缺口标注正确、1 件衣橱走 B2 带已有标记；满衣橱平铺卡不出人偶合成、素体真色可取色；四场景面试不出运动装；SHOES/ACCESSORY 槽位量图标定（鞋落脚、包位）。
- [x] 第三十五步 批四返工一：commit `061f12b`，run `47093886403` success（push `main`，deploy 全绿）。**改动**：场景进图两级回落 `outfitImageSrc(band,sceneKey)` / `bandImageSrc(band)`，`MannequinView` scene→band→failed 状态机；6 档默认 + 24 场景整套图初修重出入 `dist/illustrations/outfits/`；layered 回退灰块加引导文案「拍照建衣橱，换装更准」。**本机验证**：`npm run lint` 0 错误（既有警告无新增类别）；`npm run build` 通过；bundle 扫描 `sk-`/直连/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0，`deepseek` 2、`fcapp.run` 1。
- [x] 第三十六步 批四返工二（预检四问题收口）：commit `33a72e23ecc9153533c0b67b5c6580a7f75e746b`（本地 `f8770b0` tree 内容相同，API 重建 SHA 异），run `47099064794` success（push `main`，deploy 全绿）。**本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增类别）；`npm run build` 通过，本地产物 JS `index-D8187Pc1.js`、CSS `index-vmM88LEx.css`；30 张整套图（6 默认 + 24 场景）入 `dist/illustrations/outfits/`；bundle 扫描 `sk-`/`api.deepseek.com`/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0，`deepseek` 2 处模型名、`fcapp.run` 1 处代理兜底。**改动**：① 项链分流去底——细线镂空配饰宽口径 `min≥232/max-min≤18` 抠透内部圈，白实体包沿用严格口径护白身，裁边改 sharp `trim({threshold:20})`，项链透明 97.2%；② 槽位按素体行投影重校——TOP `{194,140,124,110}`、BOTTOM `{206,246,100,186}`、OUTER `{190,138,132,162}`、SHOES `{198,432,116,54}`、ACCESSORY 项链 `{216,152,80,76}`/包 `{262,300,120,88}`，前端 `SLOT_BOX` 与合成脚本同值；③ 场景选品拉开 `SCENE_BAND_MAP`——INTERVIEW 衬衫 + 直筒裤 + 正装鞋 + 包，audit `deny` 运动鞋/凉鞋/短裤；COMMUTE 可保留牛仔与休闲鞋；DATE 裙装 + 平底鞋 + 项链；SPORT 必运动鞋；每档 5 套槽位组合两两不同，60 对（6 档 × C(5,2)）SHA256 查重 0 重复；④ `pants-straight` 源图腰头/裤袢/门襟/中缝/裤脚翻边/裆部分叉齐全，**直筒裤非裙，本轮不重画**，层次弱归 #111。**线上验证**：线上 JS `index-eeDqD7Tx.js` 200（Actions 压缩哈希与本地略异，内容逐条核对），CSS `index-vmM88LEx.css` 200；`illustrations/outfits/` 30 张全部 200；抽 `INTERVIEW-WARM`/`SPORT-WARM`/`WARM`/`INTERVIEW-COOL`/`COMMUTE-COOL`/`DATE-COOL` 六张 SHA256 与本地一致；`manifest.json`、`mannequin-base-female.png` 200（image/png）；线上 bundle 复扫安全项全 0，`deepseek` 2、`fcapp.run` 1；`/`、`404.html`、`manifest.webmanifest` 均 200。**交互证据**：22℃ 空衣橱 WARM 档切「面试」→ `INTERVIEW-WARM.png`（蓝衬衫 + 白裤 + 平底鞋 + 包，pill 面试，规则「版型合身端庄，避免运动面料与大 logo」）；切「运动」→ `SPORT-WARM.png`（白T + 牛仔短裤 + 白运动鞋，pill 运动，规则「速干透气优先，鞋子选有支撑的运动鞋」）；两图 URL 与画面不同、pill/规则随场景切换，截图 `docs/evidence/interview-warm.png`、`docs/evidence/sport-warm.png`。**遗留（#63/#107/#111）**：白T/毛衣内搭偏短、素体米色 T 腰侧少量外露；裤子米白层次与裤腿间隙弱；跨档薄档资产有限，个别场景 HOT/WARM 同套（硬断言只卡同档两两不同）；项链与包仍共用 ACCESSORY 层待分槽；冷档外套内搭领口水彩半透明少量透出。
- [x] 第三十七步 批四返工三（TOP/OUTER 肩线上移）：commit `e8c4ec80d2752c517a9a5ddb697d07b90ce61ef9`，run `47105290361` success（push `main`，deploy 全绿）。**根因**：槽宽已生效，问题在 y 偏移——素体肩线 y≈138、领口线 y≈128，旧 TOP 槽 y=140 顶贴致素材领口落到 140 低于肩线，打底领口/肩膀整条露出；OUTER 外套同症。**改动**：TOP 槽 y 140→`127`、OUTER 槽 y 138→`128`，前端 `SLOT_BOX` 与合成脚本同值，w/h 不变；30 张整套图全部重出。**鞋品核对**：WARM 默认 `sneakers-white` 包头系带鞋，pick 与素材一致，未误用 `sandals` 绑带露趾款。**本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增类别）；`npm run build` 通过，本地产物 JS `index-DNQWe-by.js`、CSS `index-vmM88LEx.css` 不变；60 对（6 档 × C(5,2)）SHA256 查重 0 重复；bundle 扫描 `sk-`/`api.deepseek.com`/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0，`deepseek` 2、`fcapp.run` 1。**线上验证**：线上 JS `index-BiMKOWtP.js` 200，CSS `index-vmM88LEx.css` 200；30 张整套图全部 200；抽 `WARM`/`COMMUTE-WARM`/`INTERVIEW-WARM`/`MILD`/`COOL`/`SPORT-WARM` 六张 SHA256 与本地一致；`manifest.json`、素体 200；安全项全 0。**对比证据**：`docs/evidence/before-after-warm.png`、`before-after-commute-warm.png`（BEFORE 旧槽位 / AFTER 新槽位）。**遗留（#111）**：上装袖宽略窄，素体短袖袖口/手臂外侧从上装袖窿旁少量露出，归素材比例优化；其余旧遗留不变。
- [x] 第三十八步 批四返工四（上装逐素材肩线 + 素体打底归一）：commit `27a6261c5215af0b3c2e3c9f044847dccea49304`，run `47114922125` success（push `main`，deploy 全绿）。**根因**：返工三后 WARM 白T 已过，但 MILD / SPORT-MILD / COOL / SPORT-COOL 仍见素体米色打底领口 + 短袖袖线整条露在开衫/夹克上方；素体 T 肩缝在 y≈128、短袖袖口在 y≈130~165，单槽 y 只能适配白T，开衫/外套素材肩缝比例不同，肩线仍对不齐，且素体打底本身是露出的根源。**改动**：① `ASSET_SHOULDER_RATIO` 逐素材归一（top-tee 0.15 / shirt 0.22 / sweater 0.20 / cardigan 0.28 / jacket-olive 0.22 / jacket-padded 0.25 / down 0.28 / tweed 0.20 / trench 0.20），`SHOULDER_Y=140`，未登记比例的 TOP/OUTER 素材 build 直接报错；② `ASSET_SCALE` 补偿衬衫 1.14 / 毛衣 1.12，TOP 槽 `{190,127,132,110}`、OUTER `{176,128,160,162}`，前端 `SLOT_BOX` 同值；③ 素体 `mannequin-base-female.png` 的 T/短裤重着色为肤色并修肩缘白斑，去掉米色打底领口/袖线；④ 30 张整套图全部重出。**本机验证**：`npm run lint` 0 错误（5 条既有警告，无新增）；`npm run build` 通过（临时移走本地 `.env` 以对齐 Actions），产物 JS `index-DRQpE_uD.js` 597128B、SHA256 `e452019f7cd8398910d00c478d60aa4f98a5e02b128eb0e76364ba0f0a2c58f3`、CSS `index-vmM88LEx.css`；60 对（6 档 × C(5,2)）SHA256 **60/60**；`dist/illustrations/outfits` 30/30；bundle 扫描 `sk-`/`api.deepseek.com`/`Bearer`/`VITE_AI_API_KEY`/`ghp_`/`workers.dev` 全 0。**线上验证**：线上 JS `index-DRQpE_uD.js` 200，与本地 SHA256 完全一致；30 张整套图全部 200 且 SHA256 与本地一致；`manifest.json`、`mannequin-base-female.png` 200；CSS / 404 / manifest 200；线上 bundle 复扫 6 项全 0。**目检**：30 张逐张 PASS（`docs/batch4-asset-checklist.md`），对比证据 `docs/evidence/before-after-mild-cool.png`、总览 `docs/evidence/30-outfits-after.png`。**遗留（#111）**：V 领/落肩/开领为素材版型，槽位已对齐但不会包肩；`pants-straight` 直筒裤观感偏裙归 #111；跨档 HOT/WARM 同套、项链与包共 ACCESSORY 层、白T/毛衣内搭偏短、冷档领口半透明等旧遗留不变。

## 6. 待办与后续路线

### 必须处理

- [x] ~~Surge 邮箱验证~~ 已完成（2026-12-01）：账号 `2262493292@qq.com` Free、token 有效，`whoami` 正常，站点在线未被暂停。

### 后续产品迭代（按项目长期规则）

- 衣橱 / 我的入口内测已放开；发现页占位。待开发：真实多模态识别与图片 OCR、虚拟试穿；达人店铺与商品上架；站内购买闭环；商品实物图与用户上身照展示。
- 身体档案与衣橱数据目前只存在本机浏览器 IndexedDB，跨设备不同步；需要时再做账号体系与云端存储。

### 可选工程项

- 若嫌 Surge 受限，可迁移到 Vercel / Netlify / Cloudflare Pages（需要网页 OAuth 授权 GitHub；当前仓库私有，GitHub Pages 免费版不可用）。
- 现有 PAT 只有 `repo` scope，**不能改 `.github/workflows/`**；流水线文件只能由网页提交或带 `workflow` scope 的令牌推送。

## 7. 已知坑与网络注意事项

- `github.com` 网页/OAuth 通道在本机间歇被 reset/超时；`api.github.com` 稳定；`git push` 失败要多次重试（通常第 2~4 次成功）。
- 仓库内已有一条旧 classic PAT（仅 `repo`），存于 Windows 凭据管理器；Token 明文记录在 `surge部署信息.txt` 之外的本地文件，**不要提交进 Git**。
- `api.open-meteo.com` 预报接口偶发单次超时，重试即可；逆地理/地理编码子域通常正常。
- 打包源码时必须排除 `node_modules`、`.git`、`dist`、`*.db*`。
- 本机两套 Node：构建/推送用系统 Node 路径；不要混用沙箱 npx 的全局安装。

## 8. 交付物清单

| 文件/链接 | 说明 |
| --- | --- |
| https://hkb-outfit.surge.sh | 线上 PWA 地址（安卓 Chrome 菜单→添加到主屏幕；iOS Safari 分享→添加到主屏幕） |
| `outfit-assistant.zip` | 最新源码包（含 Actions 流水线，不含依赖/产物/数据库） |
| `surge部署信息.txt` | Surge 账号、Token、自动/手动部署说明 |
| `docs/notes.md` | 设计方案、数据模型、MVP 范围、PWA 选型与部署记录 |
| `PROJECT-STATUS.md` | 本文件，项目状态速查 |

## 9. 用户个人档案（存在浏览器 IndexedDB，不随仓库同步）

- 22 岁，泉州；身高 176 cm，体重 74 kg；上装常穿 M；头偏大、肩窄、55 分身材（选购服饰时参考）。
- 邮箱：`2262493292@qq.com`。
- 偏好：步骤化、可直接执行；排斥厂商宣传/带货话术；学习与答疑要保姆级拆解、结论精简。
