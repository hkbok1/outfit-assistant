# UI 级 30 张入库 + 天气回落验受

## 1. 30 张 UI 入库（真实 Edge headless）

- 环境：`http://localhost:5199`，真实 Edge 157 headless（CDP），本地 Vite dev。
- 输入：30 张单件图（同一 `top-tee-white-cropped.png` 复制 30 份，文件名唯一；用于隔离“单图多件拆分”对记录数的干扰）。
- 流程：清空 IndexedDB `outfit-assistant/clothes` → 衣橱「批量上传」→ DataTransfer 注入 30 File → 等待 review（约 225s）→「全部保存（30）」。
- 结果：
  - IndexedDB `clothes.count()` = **30**；
  - `getAll()` = **30** 条，名称均 `白色短袖T恤`，`TOP / WHITE`；
  - 衣橱列表文案：**共 30 件衣物**；
  - 控制台 error：**0**；
  - 无卡住、无报错。
- 截图：`docs/evidence/wardrobe-30-saved.png`、`docs/evidence/wardrobe-30-list.png`。
- 原始结果：`docs/evidence/ui-30-result.json`。
- 说明：30 张**不同**资产的批量识别在 `docs/evidence/vision-batch30.json`（30/30、0 默认）；本 UI 验受使用同一单件资产重复，确保记录数严格=30。

## 2. 天气回落（FC `/weather` 不可用）

- 真实 Edge 中通过 CDP `Fetch.failRequest` 阻断 `*fcapp.run/weather*`，刷新首页。
- 结果：
  - 页面无“天气获取失败”；天气卡正常：泉州 23℃ 多云；
  - 控制台 `[weather]`：qweather 失败 → 切 openmeteo → **openmeteo 成功 泉州**；
  - 控制台 error：**0**。
- 截图：`docs/evidence/weather-fallback-ui.png`；原始结果：`docs/evidence/ui-fallback-result.json`。
- 直连备用源：Open-Meteo 200 / 1956ms；wttr 200 / 2811ms（泉州 24.93,118.61）。
## 3. A/B 视觉回归（2026-12-04 口径修订）

- prompt 新规则：一体衣计 1 件、禁止拆上装+下装；人台素体/假人/衣架 → `garments:[]`。
- A：`dress-floral` 3 次 → **1/1/1 条**；`mannequin-base-female` → **0 条、HTTP 200、无异常**。
- B 组①：一体衣 5 张（`dress-floral` 实际资产 ×5）→ **5/5 条**。
- B 组②：多件同框 3 张 → `HOT.png` **3 件**、`COMMUTE-WARM.png` **4 件**、`FREEZING.png` **6 件**，与人工核对真实件数一致。
- B 组③：非衣物 5 张（`mannequin-base-female` ×5）→ **0/0/0/0/0 条、HTTP 200、无异常**。
- 断言原文：`scripts/verify-vision-groups.mjs`（真实代理 + 真实 `VISION_SYSTEM_PROMPT`，不接入 build 的实时模型测试）；`scripts/verify-vision-batch.mjs` 仅断言节流/来源/规则，不含“30 进 30”计数断言。
- 证据：`docs/evidence/vision-groups.json`。

## 4. C 保存计数同步

- 点「全部保存（30）」后：父页顶部 **共 30 件衣物**，批量表单保持打开、汇总照显；
- 保存后「全部保存」按钮不再存在（`saveButtonAfter:''`），无二次入库；
- IndexedDB count=30；error=0。
- 截图：`docs/evidence/wardrobe-30-saved-sync.png`；结果：`docs/evidence/ui-30-csync-result.json`。

## 5. lint

- 第 6 条（functions `/weather` catch 169）已消除；
- D 删除 `functions/aliyun-fc/index.mjs:178` unused catch 后：**0 errors / 4 warnings**（4 条均为 `set-state-in-effect`）。
