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
