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
