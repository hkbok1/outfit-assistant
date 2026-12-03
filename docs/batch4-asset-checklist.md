# 批四返工 · 上装槽位修复 30 张全目检表

> 产出方：本轮实现（接管豆包上装槽位修复）
> 日期：2026-12-03
> 范围：`public/illustrations/outfits/` 全部 30 张（6 默认 + 4 场景 × 6 档），逐张目检，无抽样。
> 结论：**30/30 PASS**；同档 5 图（默认 + 4 场景）60 对 SHA-256 **60/60 不同**。

## 1. 判定口径

| 判据 | 通过标准 |
| --- | --- |
| 腰线对齐 | 上装下摆 / 裤腰 / 裙腰落在素体腰线（y≈246），无断层、无叠压错位 |
| 肩线对齐 | 上装/外套肩缝按素材比例归一至素体肩线 y≈140；V 领/落肩属素材版型，不算错位 |
| 打底覆盖 | 素体米色 T 的领口线、短袖袖线不得外露；本轮已把素体打底归一为肤色，30 张均无米色打底 |
| 鞋位 | 鞋底贴脚底，左右鞋落两脚，不悬空、不横移 |
| 配饰位 | 项链落领口居中；包落胯侧；不横在胸口 |

## 2. 30 张逐张结论

| # | 文件 | 场景/档 | 尺寸 | 腰线 | 肩线 | 打底 | 鞋位 | 配饰 | 结论 | 备注 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `HOT.png` | 默认 HOT | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T/牛仔短裤/凉鞋；白T 落肩为素材版型，肩缝已归一 |
| 2 | `WARM.png` | 默认 WARM | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T/阔腿牛仔/白鞋；包落胯侧 |
| 3 | `MILD.png` | 默认 MILD | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+开衫+直筒裤；无米色领口/袖线；V 领露肤为版型 |
| 4 | `COOL.png` | 默认 COOL | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+夹克+直筒裤；夹克肩线对齐，无米色打底 |
| 5 | `CHILLY.png` | 默认 CHILLY | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+棉服+直筒裤+短靴+项链 |
| 6 | `FREEZING.png` | 默认 FREEZING | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+羽绒+直筒裤+短靴+项链 |
| 7 | `COMMUTE-HOT.png` | 通勤 HOT | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+牛仔裤+乐福鞋+包；开领露肤为版型 |
| 8 | `COMMUTE-WARM.png` | 通勤 WARM | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+牛仔裤+乐福鞋+包 |
| 9 | `COMMUTE-MILD.png` | 通勤 MILD | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+开衫+直筒裤+包；无米色打底 |
| 10 | `COMMUTE-COOL.png` | 通勤 COOL | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+夹克+牛仔裤+包 |
| 11 | `COMMUTE-CHILLY.png` | 通勤 CHILLY | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+棉服+牛仔裤+短靴+包 |
| 12 | `COMMUTE-FREEZING.png` | 通勤 FREEZING | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+羽绒+牛仔裤+短靴+包 |
| 13 | `DATE-HOT.png` | 约会 HOT | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T+百褶裙+平底鞋+项链 |
| 14 | `DATE-WARM.png` | 约会 WARM | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T+百褶裙+平底鞋+项链 |
| 15 | `DATE-MILD.png` | 约会 MILD | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+开衫+百褶裙+平底鞋+项链 |
| 16 | `DATE-COOL.png` | 约会 COOL | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+粗花呢+百褶裙+平底鞋+项链 |
| 17 | `DATE-CHILLY.png` | 约会 CHILLY | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+棉服+直筒裤+短靴+项链 |
| 18 | `DATE-FREEZING.png` | 约会 FREEZING | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+羽绒+直筒裤+短靴+项链 |
| 19 | `INTERVIEW-HOT.png` | 面试 HOT | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+直筒裤+乐福鞋+包；无运动件 |
| 20 | `INTERVIEW-WARM.png` | 面试 WARM | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+直筒裤+乐福鞋+包 |
| 21 | `INTERVIEW-MILD.png` | 面试 MILD | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 衬衫+粗花呢+直筒裤+包 |
| 22 | `INTERVIEW-COOL.png` | 面试 COOL | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+夹克+直筒裤+包 |
| 23 | `INTERVIEW-CHILLY.png` | 面试 CHILLY | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+棉服+直筒裤+包 |
| 24 | `INTERVIEW-FREEZING.png` | 面试 FREEZING | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+羽绒+直筒裤+包 |
| 25 | `SPORT-HOT.png` | 运动 HOT | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T+牛仔短裤+白运动鞋；无配饰 |
| 26 | `SPORT-WARM.png` | 运动 WARM | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T+牛仔短裤+白运动鞋；无配饰 |
| 27 | `SPORT-MILD.png` | 运动 MILD | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 白T+卡其短裤+开衫+白运动鞋；无米色打底 |
| 28 | `SPORT-COOL.png` | 运动 COOL | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+夹克+直筒裤+白运动鞋 |
| 29 | `SPORT-CHILLY.png` | 运动 CHILLY | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+棉服+直筒裤+白运动鞋 |
| 30 | `SPORT-FREEZING.png` | 运动 FREEZING | 512×512 | PASS | PASS | PASS | PASS | PASS | PASS | 毛衣+羽绒+直筒裤+白运动鞋 |

### 2.1 全表备注（只记录，不改变 PASS 结论）

- **素体打底**：素体 T / 短裤已归一为肤色，30 张均无米色领口线、无短袖袖线外露。
- **肩线**：9 个 TOP/OUTER 素材按各自「肩缝/裁切高度」比例归一至 y140；V 领、落肩、开领是素材版型，不是槽位错位。
- **pants-straight**：源图腰头/裤袢/门襟/中缝/裤脚翻边/裆部分叉齐全，**直筒裤非裙**；观感层次归 #111，不重画。
- **跨档重复**：个别场景 HOT/WARM 同套（薄档资产有限）为已知遗留；硬断言只卡同档 5 图两两不同，跨档不 FAIL。

## 3. 60 对断言

| 档 | 10 对结果 | 重复对 |
| --- | --- | --- |
| HOT | 10/10 PASS | 无 |
| WARM | 10/10 PASS | 无 |
| MILD | 10/10 PASS | 无 |
| COOL | 10/10 PASS | 无 |
| CHILLY | 10/10 PASS | 无 |
| FREEZING | 10/10 PASS | 无 |
| **合计** | **60/60 PASS** | **无** |

## 4. 自动检查（本轮）

| 检查 | 结果 |
| --- | --- |
| 30 张存在 / 非空 / 512×512 / 尺寸一致 | PASS 30/30 |
| 同档默认 + 4 场景 60 对 SHA-256 | PASS 60/60 |
| 代码级 `outfitImageSrc` / `MannequinView` / 分享卡场景 key | PASS 5/5 |
| `npm run lint` | 0 errors / 5 warnings（既有） |
| `npm run build` | PASS：`index-DRQpE_uD.js` 597128B / SHA256 `e452019f…58f3`，CSS `index-vmM88LEx.css` |
| bundle 扫描 6 项 | 全 0 |
| 线上 30 张 200 / 尺寸 / SHA 与本地一致 | PASS 30/30 |
| 线上 JS / 核心资源 | PASS：`index-DRQpE_uD.js` 200 且 SHA256 与本地一致；`/`、CSS、manifest、404 均 200 |
| Actions success | run `47114922125` success @ `27a6261c` |
| 提交 | 代码 commit `27a6261c5215af0b3c2e3c9f044847dccea49304`；本表/证据随 docs 回填 commit |

## 5. 证据

- 30 张总览：`docs/evidence/30-outfits-after.png`
- 前后对比（含 `MILD.png`、`SPORT-MILD.png`、`COOL.png`、`SPORT-COOL.png`）：`docs/evidence/before-after-mild-cool.png`
- 返工三旧对比：`docs/evidence/before-after-warm.png`、`docs/evidence/before-after-commute-warm.png`

## 6. 遗留清单

- V 领 / 落肩 / 开领为素材版型；若要全部包肩，需要重画对应上装素材，不在本轮槽位修复范围。
- `pants-straight` 观感偏裙，归 #111（源图定论直筒裤，不重画）。
- 跨档薄档资产有限，个别场景 HOT/WARM 同套，归后续补场景专属单品。
- 项链与包仍共用 ACCESSORY 层，待分槽（#111）。
- 白 T/毛衣内搭偏短、冷档领口水彩半透明等旧遗留不变。
