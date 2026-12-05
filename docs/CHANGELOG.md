# CHANGELOG / 学习留痕

> 借鉴 MIT 开源项目 mise（`preference_inference.py` / `recommend.py`）与 wardrobe（`import-flow.jsx`）的机制，
> 在本地技术栈（TS + React 19 + IndexedDB + localStorage）适配；不引入 Python / LangGraph / Supabase。
> 规则口径、阈值、踩坑在此留痕；规则口径变更必须补一条。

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
