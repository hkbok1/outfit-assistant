# 插画衣物资产目录（B 路线 · 日系水彩手绘）

本目录存放公式方案人偶叠穿用的衣物插画，全部为**本地自有资产**：

- 运行时不调 AI 生图、不接试穿 API、不发起外链请求；页面只引用本目录内同源文件。
- 禁止抓取网图、禁止引用外链图床。
- 插画为 AI 生成的自有资产，风格锚点 prompt、四条人偶修正、色板与视角统一存档在 `docs/notes.md`（批三条目）。

## 风格锚点

日系水彩手绘：纤细褐色描边、柔和低饱和平涂 + 清水彩明暗、轻柔布料纹理；正面角度、统一构图；无品牌标识、无文字、无水印、无投影。单品图层纯白底生成，构建期去底输出真实 alpha。

## 资产清单（22 件，透明 PNG，最长边 512）

| 槽位 | 资产 |
| --- | --- |
| TOP | `top-tee-white-cropped` 白短T、`shirt-chambray` 浅蓝衬衫、`knit-sweater` 浅灰毛衣 |
| BOTTOM | `bottom-jeans-wide-blue` 阔腿牛仔裤、`pants-straight` 米白直筒裤、`shorts-cotton` 牛仔短裤、`shorts-khaki` 卡其短裤、`skirt-pleated` 百褶半裙、`dress-floral` 碎花连衣裙 |
| OUTER | `knit-cardigan` 针织开衫、`jacket-olive` 橄榄夹克、`jacket-padded` 夹棉外套、`down-light` 轻薄羽绒、`trench-beige` 风衣、`outer-tweed-beige` 粗花呢外套 |
| SHOES | `shoes-flats-white` 尖头单鞋、`sneakers-white` 帆布鞋、`loafers-casual` 乐福鞋、`boots-ankle` 短靴、`sandals` 凉鞋 |
| ACCESSORY | `accessory-bag-white-chain` 白链条包、`accessory-necklace-gold` 金项链 |

`manifest.json` 为构建脚本生成的资产名索引，供前端映射校验。

## 去底与边缘口径

- 源图（白底 JPG）位于 `scripts/illustrations/raw/`（不入库，可按 notes 锚点 prompt 重新生成）。
- 构建期脚本 `scripts/illustrations-to-alpha.mjs`：从四边泛洪连通近白背景置透明，被描边包围的衣物内部白色保留；缩至 512 输出压缩 PNG。
- 重跑：`node scripts/illustrations-to-alpha.mjs`。
- 交付物必须带真实 alpha 通道，真机相册核验，不以「文件是 PNG」代替。

## 待补

- 水彩人偶定稿底图（无脸、约 5 头身、双臂垂放）就位后，替换 `MannequinView` 内中性 SVG 轮廓；当前轮廓仅为占位。
