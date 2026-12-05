# CHANGELOG / 学习留痕

> 借鉴 MIT 开源项目 mise（`preference_inference.py` / `recommend.py`）与 wardrobe（`import-flow.jsx`）的机制，
> 在本地技术栈（TS + React 19 + IndexedDB + localStorage）适配；不引入 Python / LangGraph / Supabase。
> 规则口径、阈值、踩坑在此留痕；规则口径变更必须补一条。

## 2026-12-05 · 批十一：运动场景剔除正装，微调不脱离场合

### 背景
- 选「运动」场景后再点「更正式」，场合规则与风格微调两套叠加，把西装 / 西裤等正装顶出来搭运动鞋。口径：运动场景下可以偏利落精神，但不脱离运动属性，不直接出西装之类。

### 改动
- `SCENE_REQUIRE.SPORT.denyKeywords` 补正装词：西装 / 西服 / 正装 / 西裤 / 西装裤 / 礼服 / 燕尾服，运动场合整体剔除正装件。
- 补缺公式 `SCENE_BAND_MAP.SPORT` 本就是 T 恤 / 短裤 / 休闲裤 / 运动夹克 / 运动鞋，不补正装；微调只在场景允许的单品范围内加权，顶不出被禁忌剔除的正装。

### 边界与已知限制
- `INTERVIEW` 原有「禁运动鞋 / 破洞 / 大面积印花」红线不变。
- 禁忌关键词为名字子串匹配，命名带「正装」的运动件会一并剔除（运动件一般不这样命名，可接受）。

### 验收
- `verify-bug2-scene-shoes.mjs` 补 `sportBanFormal` 断言，9 条全过；本地 `npm run build` 全绿，lint 0 error；密钥扫描 0 匹配。

## 2026-12-05 · 批十：满衣橱放开场景筛选

### 背景
- 满衣橱（FULL）态原先把通勤 / 约会 / 面试 / 运动选择器置灰禁用，平铺卡与日报卡不传 `sceneKey`，只能按实拍平铺搭配；本轮放开，满衣橱也能按场合筛一套。

### 改动
- `OutfitRecommend`：去掉 `SceneSelector` 的 FULL 禁用；`DailyReportCard` 在 FULL 态也传 `sceneKey`；`FlatOutfitCard` 调用处补传 `sceneKey`。
- `FlatOutfitCard`：新增 `sceneKey` prop，透传给 `fitSlots` 与 `buildFormulaOutfit`。
- 候选生成本就按 `scene` 过滤（`outfitCandidates` 第 4 参），并保留「场景无适配件回落日常方案」兜底，无需改选款引擎。

### 边界与已知限制
- `FeedbackBar` 仍不绑场景：满衣橱日常反馈不误记成面试 / 运动偏好。
- `SceneSelector` 的 `disabled` prop 保留兼容、默认 false；现有调用方均不传。

### 验收
- 本地 `npm run build` 全绿，lint 0 error（仅既有 3 条 set-state-in-effect warning）；硬编码密钥扫描 0 匹配。
- CI Actions run #124（commit `b314520`，同次推送含 `efcb67c` / `a51cb9d`）completed / success；线上 `https://hkb-outfit.surge.sh/` 返回 200。

## 2026-12-05 · 批九：男性整套视觉素材平行落地并按性别接入选路

### 背景

- 批八规则层（选款 / 补缺 / 公式卡回退 / 文案）已按男性口径走通，但右侧整套插画与素体底图仍是女向素材；本轮按女版现有标准平行产出一套男性素材，并把选路按档案性别切到男性目录。

### 一、男性整套立绘（`public/illustrations/outfits-male/`）

- 共 30 张：6 张默认档（HOT / WARM / MILD / COOL / CHILLY / FREEZING）+ 24 张场景图（COMMUTE / DATE / INTERVIEW / SPORT × 6 档），命名与女版一致 `<SCENE>-<BAND>.png`。
- 规格对齐女版整套图：512×512、PNG 无损、单张 ≤300KB、纯白背景 + 脚下浅灰投影；独立 `manifest.json`（`anchor-male-v1`），逐条记录字节数 / SHA-256 / 非白像素数。
- 画风沿用现有淡彩水彩 + 干净黑色线稿：年轻亚洲男性、黑色短碎发、偏瘦窄肩、自然站立；低饱和、无文字 / 水印 / logo。
- 场景差异化沿用女版红线：面试正装向（衬衫 / 西裤 / 正装鞋，禁运动鞋 / 凉鞋 / 短裤），运动必须运动鞋，通勤可休闲，约会得体休闲。

### 二、男素体底图

- 新增 `public/illustrations/mannequin-base-male.png`：与女素体同一画法，男性体型、黑发、无五官、贴身短袖短裤打底、赤脚；米白纸底不抠透明，仅描边加深。

### 三、代码按性别接入选路

- `illustrations.ts`：`outfitImageSrc` / `bandImageSrc` 新增可选 `gender`，`MALE` 走 `outfits-male/`，其余走 `outfits/`。
- `outfit-selection.mjs`：`resolveCardOutfit` 的整套图路径按性别目录切换。
- 组件透传：`MannequinView` 接收 `gender`；`FormulaOutfitCard` 把 `profile?.gender` 传给大图与分享卡；`ColorMannequin` 按性别切男 / 女素体；`FlatOutfitCard` 透传性别；`share-card.ts` 渲染分享图时按性别取整套图。

### 四、边界与已知限制

- **男装单品透明图层暂缓**：当前分层叠图链路无组件消费女版图层 PNG（同为预留资产），男装图层未单独产出；待分层叠图链路重启时，再按男素体体型重校肩 / 腰 / 下摆槽位锚点。
- 已有衣橱实拍件仍不按性别剔除（同批八口径）。

### 验收与 CI

- 新增 `scripts/verify-male-outfits.mjs` 并接入 `npm run build` 链：30 张男性整套图存在、512×512、≤300KB、SHA-256 / bytes 与 manifest 一致；`verify-today-card.mjs` 补性别目录口径断言（男性 30/30 走 `outfits-male`，女性走 `outfits`）。
- 本地 `npm run build` 全绿：lint 0 error（仅既有 3 条 `set-state-in-effect` warning，未新增）、tsc 过、vite 打包成功；证据 `docs/evidence/male-assets.json`。

## 2026-12-05 · 批八：性别口径接入推荐选款与补缺

### 背景

- 此前档案 `gender` 只拼进缺品商品的外链搜索词（男式 / 女式），**推荐选款、补缺商品池、冷启动公式卡均不消费性别**；用户改性别档案后，成搭结果与页面呈现没有任何变化，观感上"只推女生衣服"。

### 一、补缺商品池按性别分变体（`recommend.ts`）

- `MockPoolItem` 新增可选 `gender` 专属标记：缺省为中性通用；标记 `MALE` / `FEMALE` 后只在对应性别口径下补缺。
- 女专属：A 字半身裙、连衣裙、通勤托特包；男专属：直筒西裤、工装短裤、商务休闲皮鞋、帆布腰带；其余基础款（T 恤 / 衬衫 / 毛衣 / 卫衣 / 牛仔 / 长裤 / 短裤 / 外套 / 鞋 / 帽 / 围巾 / 腰带）保持中性通用。
- `pickMock` 按口径过滤；某槽过滤为空时回退全量，避免男 / 女用户个别槽位无补缺可选。

### 二、公式卡按性别回退女向专属单品（`outfit-selection.mjs`）

- `resolveCardOutfit` / `resolveOutfitPieces` / `buildFormulaOutfit` 新增可选 `gender` 入参。
- 男性口径回退：半裙 → 直筒长裤、浅口平底鞋 → 乐福鞋、项链 / 链条包等女配饰去掉；`FEMALE` / `UNSPECIFIED` 维持原选品不变。
- 透传链贯通：`pickMock` / `mockForSlot` / `generateOutfits` 接收 `gender`；`OutfitRecommend` 下空衣橱 / 半衣橱 / 满衣橱各卡与穿搭建议文案（`outfit-advisor.ts`）按性别调整；档案表单标注由"仅用于缺品搜索"改为"影响推荐选款与补缺"。

### 三、边界与已知限制

- **已有衣橱实拍件不过滤性别**：用户自己上传的衣服不按性别剔除，选款只按风格 / 季节 / 合身度打分。
- **男性视觉素材本轮未重出**：男素体底图、男装单品图层、男款整套静态图仍为现有女向素材；规则与文案已按男性口径走，右侧插画 / 素体形象留待后续素材批次补齐。

### 验收与 CI

- 新增 `scripts/verify-gender-pool.mjs` 并接入 `npm run build` 链：男性池不含女专属、女性池不含男专属、男性各槽补缺无空池、男性公式卡回退正确、默认不限性别口径不回归；证据 `docs/evidence/gender-pool.json`。
- 本地 `npm run build` 全绿：lint 0 error（仅既有 3 条 `set-state-in-effect` warning，未新增）、tsc 过、vite 打包成功。
- CI：GitHub Actions run #122（deploy-surge，commit `1ae995b`）completed / success；`deploy` job 全步骤 success。

## 2026-12-05 · 批七：花纹五档 + 配色白名单 + 理由一致性校验

### 一、花纹五档字段（P0-①②）

- **类型链路**：`types/models.ts` 新增 `Pattern = 'SOLID' | 'DECAL' | 'ALLOVER' | 'STRIPE' | 'CHECK'`；`WardrobeRecord` / `WardrobeDraft` 加 `pattern?`。
- **规则与识别归一**：`tagging.ts` 加 `PATTERN_OPTIONS` / `patternLabel()` / `matchPattern(name)` 关键词兜底；`vision.ts` 加 `PATTERN_VALUES` / `mapPattern()` 归一（枚举值 / 中文 label / 别名），识别不到按 `SOLID`；提示词补花纹口径——局部小面积图案按 DECAL、整件覆盖印花按 ALLOVER，T 恤底色按主色报，不因带图案把颜色全报成印花。
- **表单与备份**：`ClothForm` / `ClothEditForm` / `GarmentConfirmList` / `BatchUploadForm` 均加花纹下拉并回填；备份 `BackupCloth` 带 `pattern?`，导出带上、导入 `pickEnum(..., 'SOLID')` 兜底；沿用 schema 3，不升版本号。
- **旧数据口径**：无 `pattern` 的老记录一律按 `SOLID` 兜底；原有 `PRINT` 色老记录不批量重标，用户编辑或 AI 重识别时才按五档补全。

### 二、花纹禁配硬规则（P0-③，挂 `outfitCandidates` 组合层剔除）

- **响纹档位**：`ALLOVER` / `STRIPE` / `CHECK` 任意两件同现即剔除（含 ALLOVER×ALLOVER、条纹×条纹、格纹×格纹、条纹×格纹）；`DECAL`（贴布/小图案）视同准纯色，`SOLID` 不占名额。
- **名额范围**：只统计上装 / 下装 / 外套三槽；包 / 帽 / 围巾 / 鞋等配饰不计名额。
- **通道**：与 `coord.valid === false` 同通道 `return` 剔除；同时接入既有 `excludeKeys` / 组合墓碑拉黑层，踩过的组合永不出现。

### 三、配色白名单硬校验（P0-④，改 `aesthetic.ts` `coordination()`）

- **PRINT 不再按中性放过**：满印 / 条纹 / 格纹按 `color` 字段的底色主色进色族；`PRINT` / `OTHER` 缺主色时信息不足，不参与跨族判定（老数据兼容兜底）。
- **放行三选一**：全中性 / 同色系（非中性同族）/ 白名单，三者之一才 `valid`；跨族非白名单直接 `valid === false` 剔除，不做 bonus 降分。
- **白名单固定对**：黑+白、黑+灰、白+灰、牛仔蓝+黑/白/灰/米/深棕、卡其+米白、军绿+黑。深棕仅在白名单配对中按中性对待，不全局当中性色放过。
- **回归保护**：既有全中性、同色系 monochrome 用例保持原放行；跨族冲突用例照旧判死，不误伤 batch6 / batch9 已通过用例。

### 四、推荐理由一致性（P0-⑤）

- **逐件点名**：沿用 `aiMentionsPieces` 校验每个实拍件名称都被提到；缺口件不参与校验；不通过重跑一次，二次仍不过降级本地规则文案（`reasonForCandidate` 逐件说作用）。
- **套话规避**：候选含花纹件时，理由段禁止出现“沉稳 / 低调 / 素净 / 纯色 / 素雅 / 干净利落”等与选品矛盾的套话；`DAILY_SYSTEM_PROMPT` 同步补花纹外观点评口径。

### 五、验收对照（a–g）

| 验收项 | 口径 | 脚本断言 |
| --- | --- | --- |
| a) DECAL + ALLOVER 通过 | 贴布不占名额，单件响纹不冲突 | `decalWithAlloverAllowed` |
| b) 两类响纹同现不出候选 | ALLOVER×ALLOVER、STRIPE×CHECK 组合剔除 | `alloverPairBlocked` / `stripeCheckPairBlocked` |
| c) 配色不过白名单剔除并换件 | 冲突对不出现，替代件成搭，理由与选品一致 | `clashingPairAbsent` / `fallbackComboExists` / `reasonMatchesPicked` |
| d) 反馈 9 条不生成偏好，第 10 条起每条 ≥3 证据 | 门槛 + 证据强制（批六已落地） | `noInferredUnderThreshold` / `inferredHasEnoughEvidence` |
| e) rejected 偏好重算后不复活 | 墓碑归一化拦截 | `rejectedPreservedOnRelearn` / `rejectedNotResurrected` |
| f) 被踩组合后续不出现 | 组合级拉黑 | `blockedComboAbsent` |
| g) batch6 / batch9 回归 | 全中性 / 同色系放行，跨族判死，廓形分不变 | `neutralAllowed` / `monoAllowed` / `crossFamilyBlocked` + batch9 脚本 |

新增验收脚本 `scripts/verify-pattern-color.mjs`，接入 `npm run build` 链；证据 `docs/evidence/pattern-color.json`。

### 六、踩坑记录（CI 路径硬编码）

- 首批推送后 Actions 两次 failure，挂在 build 链首个 SSR 脚本：`ssrLoadModule('/src/lib/recommend.ts')` 报 “Does the file exist”。根因是验收脚本把项目根 `ROOT` 硬编码成本机 Windows 绝对路径——本地路径恰好存在所以能跑，CI（Linux runner）上该路径不存在、vite root 失效。
- 修复：全部 SSR 脚本改为 `fileURLToPath(new URL('../', import.meta.url))` 相对推导，不再依赖本机绝对路径。
- **CI 结果**：Actions run #120（commit `acd5b24`）completed / success，Build production bundle 与 Publish to Surge 全步骤通过。

## 2026-12-05 · 批六：偏好护栏 + 推荐管线 + 识别状态机 + 维护流程

### 一、偏好四道护栏（对应 mise `preference_inference.py`）

新增 `src/lib/preference-store.ts`，localStorage 键 `outfit-preference-v1`。

- **反馈硬门槛**：累计反馈不足 `MIN_FEEDBACK_FOR_PREF = 10` 条时，不生成任何长期推断偏好条目，只做即时换一套，不写偏好库，防止前几条反馈带偏系统。
- **证据强制**：每条 `inferred` 偏好必须携带 ≥ `MIN_EVIDENCE = 3` 条支撑反馈记录 ID；不足 3 条的模式直接丢弃，宁缺毋滥。
- **软硬分层**：
  - `user`（用户手写）= 硬约束，候选必须满足；AI 重算永不改、永不删。
  - `inferred`（AI 从反馈推断）= 软加权，只影响排序，不剔除候选；推断错时不会变成系统性偏见。
- **三类状态 + 墓碑**：条目分 `user` / `inferred` / `rejected`。
  - `inferred` 每次整体重算替换，不增量追加；本场景把 mise 的“每周重算”改为：反馈累计跨门槛时随反馈落库触发一次重算（后续可补手动“重新学习”入口）。
  - `rejected`（用户点不认可 / 被踩组合）按归一化文本永久拦截；重算不复活，换个说法重新出现也被归一化比对拦掉。
- **归一化口径**：`normalizeText` = 小写 + 去空白/标点/数字；组合签名 `normalizeOutfitKey` = 槽位排序后拼接再归一化。

### 二、推荐管线候选喂料顺序（对应 mise `recommend.py`）

`src/lib/recommend.ts` 的 `outfitCandidates` 扩展上下文，挂在现有规则引擎外层，不动评分核心：

- 极端天气 / 场景禁忌 gate 先行（沿用现有 `sceneAllows` 与季节适配）。
- **近期冷却**：7 天内已穿单品 `recentPicks` 降权（-0.5），不直接剔除，解决“两日不重样”。
- **组合级硬黑名单**：`blockedCombos` + 偏好表墓碑组合归一化比对，被踩整套直接拉黑；**否决整套，不连带否决其中单品**（踩 A+B 这套 ≠ 踩 A）。
- **新入库曝光**：`recentAdditions` 显式传入时 +0.8；未穿过、未跳过过的新件纯派生 +0.5，给新衣服露出机会。
- **软硬偏好优先级**：用户硬偏好 > AI 软偏好 > 模型自由发挥；硬约束在 `topForSlot` 剔除不满足单品，软偏好只在 `scoreCloth` 排序加权。
- **配置指纹**：每次生成挂 `fingerprint`（FNV-1a：规则版本 + 温度档 + 场景 + 偏好 + 采样参数），规则版本常量 `RULE_VERSION = 'prefs-v1'`；出问题可定位“哪一版规则生成的这套搭配”，回归可用老配置复现。

`src/components/outfit/OutfitRecommend.tsx` 从 lookbook 拉近期反馈派生 `recentPicks`（7 天内已穿）、`blockedCombos`（被踩整套），传入候选引擎。

### 三、识别确认状态机增强（对应 wardrobe `import-flow.jsx`）

- **带指令的重新识别**：`requestVisionRecognize(file, instruction?)` 新增可选修改指令，拼进 user 文本引导纠偏（如“这是卫衣不是毛衣”）；缓存 key 带指令，避免带指令重跑命中无指令缓存。
- **逐行重识别入口**：`GarmentConfirmList` 每行挂指令输入框 + 「重新识别」按钮，`onRetry(id, instruction?)` 透传；`BatchUploadForm.retryRow` 把指令带给识别接口。
- **先存元数据再入库**：用户改完的字段先写本地行状态，保存时读取行状态落库；顺序保持“先 PATCH 元数据、后 approve 入库”。
- **失败条目不阻塞整批**：单条 `broken` / `aiError` 不影响其他条目保存；批量过滤无效行后逐条落库。
- **空识别明确提示**：整图没识别到衣物时给明确文案“没找到可识别的衣物，试试更清晰或取景更紧的图”，而不是空列表；整批无可识别衣物时出横幅提示。

### 四、维护流程（对应 mise 工程习惯）

- 本文件即 CHANGELOG 式留痕：每次改动记录“改了什么、为什么、踩了什么坑”，规则口径变更全部留痕。
- 推荐结果落库带配置指纹，配合验收脚本可回归“用老配置还能不能复现这个 bug”。
- 新增验收脚本 `scripts/verify-preference-pipeline.mjs`，接入 `npm run build` 链。

### 口径与踩坑记录

- **新件曝光口径偏差**：原计划按 `createdAt` 最近 7 天加权；但 render 期调用 `Date.now()` 触发 react(purity) 告警，effect 内 `setState` 又触发 set-state-in-effect 告警（本仓既有 3 条同类遗留，不新增）。最终改为“未穿过 / 未跳过过的新件”纯派生加权；引擎仍保留 `recentAdditions` 入参，后续如需按时间窗接入只需在上层传 id 集合。
- **硬约束剔除边界**：硬主题非空时，风格不在其中的单品在槽位候选阶段直接剔除；软偏好不剔除。脚本取干净指纹样本必须在硬偏好落库之前，否则候选会被硬约束剔光。
- **组合拉黑是整套维度**：被踩记录只进 `rejected` 组合签名墓碑，不写单品黑名单；单品累计穿着 / 跳过计数仍走原 `wornCount` / `skippedCount` 体系。
- **识别缓存按指令隔离**：同一张图有无指令是两条缓存，避免纠偏结果被旧缓存覆盖。

### 验收对照（a–e）

| 验收项 | 口径 | 脚本断言 |
| --- | --- | --- |
| a) 反馈 <10 条不生成偏好条目 | 门槛内 `inferred` 为空 | `noInferredUnderThreshold` |
| b) 每条推断偏好带 ≥3 证据 ID | 证据不足的风格丢弃 | `inferredHasEnoughEvidence` / `weakStyleDropped` |
| c) 用户改过 / 踩掉的偏好重算不动、不再出现 | `user` / `rejected` 保留，墓碑不复活 | `userPreservedOnRelearn` / `rejectedPreservedOnRelearn` / `rejectedNotResurrected` |
| d) 被踩组合不再出现在任何推荐里 | 组合级拉黑归一化拦截 | `blockedComboAbsent` |
| e) 识别单条失败不阻塞其他条目入库 | 无效行过滤后逐条保存 | 既有批量容错 + 空识别横幅；`verify-vision-batch` 覆盖 |

证据：`docs/evidence/preference-pipeline.json`。
