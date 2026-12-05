# 功能优先级路线（Bug1 · 批六 · 遗留项）

> 口径：分级按「先稳已上线 → 再补规则短板 → 后做体验增强 → 远期内容沉淀」排序。
> 改动量：**S** ≤0.5 天 / 单文件内规则或文案或真机核对；**M** 0.5–1.5 天 / 跨 2–4 文件；**L** >1.5 天 / 新能力或端侧算法。
> 已完成（2026-12-05）：Bug2 场景鞋履禁忌表、Bug3 AI 点评三分支链路、日报 stale 当天手动重试；Actions #113/#114/#115/#116 全绿。

## 步骤总览

| 步骤 | 优先级 | 主题 | 性质 |
| --- | --- | --- | --- |
| Step 1 | P0 | 真机验收回归 | 不改选品逻辑，核对已上线功能在真机不空卡、不回退 |
| Step 2 | P1 | Bug1 图案分级 + 花纹禁配 + 配色白名单 | 本地规则闭环，提升选品质量 |
| Step 3 | P2 | 上身效果增强：素体槽位微调、端侧抠图 | 依赖视图/算法与资产 |
| Step 4 | P3 | 穿搭知识素材转产品内容 | 远期文案/建议库沉淀 |

---

## Step 1 · P0 真机验收回归（S，先稳线上）

代码侧基本完成，本批以真机核对 + 截图回填为主；发现问题再做小修。

| # | 事项 | 现有模块 | 改动量 | 验收口径 |
| --- | --- | --- | --- | --- |
| 1.1 | 日报文案观感（满衣橱 / 半衣橱实际观感） | `DailyReportCard.tsx`、`OutfitRecommend.tsx` | S | 满/半衣橱各出一套真实点评，三段【方案】【原则】【小变化】完整，不残留旧方案 |
| 1.2 | 「穿了/没穿」按钮手感与误触 | `FeedbackBar.tsx`、`lookbook-store.ts` | S | 反馈写入 lookbook 与 worn/skipped 计数；连点不误触；5 条后出偏好画像 |
| 1.3 | 色板观感与断网可见性 | `ColorDiagnosisCard.tsx` | S | 色板纯本地渲染，断网下仍可见；色彩 AI 不可见时本地色板不消失 |
| 1.4 | 无 Key / 断网 / 429 耗尽全链路回退不空卡 | `stylist.ts`、`coach-store.ts`、三张 Coach 卡、`DailyReportCard.tsx` | S | 三卡 no-key/error/limit 均有可见提示（Bug3 已修三卡）；日报、反馈画像、429 耗尽同样不空卡、不静默 |
| 1.5 | 跨两个自然日方案去重 / 点评角度变化 | `coach-store.ts`（recentOutfitKeys）、`stylist.ts` prompt | S | 昨日已推组合当日降权；换日后方案不重复、点评角度有变化 |
| 1.6 | 反馈 5 条后日报携带偏好摘要的日志边界 | `coach-store.ts`、`stylist.ts`、`FeedbackBar.tsx` | S | 摘要进入日报 prompt；不足 5 条不带；日志可核对 |
| 1.7 | scoreCloth skippedCount 降权与档案惩罚回归 | `recommend.ts`、`fit.ts`、档案 `profile-store.ts` | S | 没穿次数降权生效；档案围度惩罚不回归；排序与基线一致 |
| 1.8 | lookbook + 备份 v2→v3 往返 | `backup.ts`、`lookbook-store.ts` | S | v1/v2 旧备份可解析导入；v3 导出再导入条数与字段一致 |
| 1.9 | 识衣拆分 / 失败分支真机复核（#63） | `vision.ts`、`BatchUploadForm.tsx`、`ClothForm.tsx`、`GarmentConfirmList.tsx` | S | 多件拆分确认、429/断网失败行可重试、已识别行不丢；补真机验收图 |
| 1.10 | 批九真机：真实 AI 选 2 号、断网/429 回退、monochrome/撞色观感、长外套+长裙关键词、81 组合低端耗时 | `recommend.ts`、`DailyReportCard.tsx`、`aesthetic.ts` | S | 自然模型返回选中序号正确；断网回落 combo0；组合数与低端机耗时在可接受范围 |

## Step 2 · P1 Bug1 规则落地（M，本地闭环）

依赖顺序：**2.1 字段先行 → 2.2 花纹禁配 → 2.3 配色校验**（后两项引用 2.1 的 pattern 与主色）。

| # | 事项 | 现有模块 | 改动量 | 依赖 | 验收口径 |
| --- | --- | --- | --- | --- | --- |
| 2.1 | **pattern 五档分级**：SOLID 纯色 / DECAL 局部装饰（字母·小 logo·小图形，底色为主色）/ ALLOVER 满印 / STRIPE 条纹 / CHECK 格纹。表单下拉与 AI 识别提示词同一口径；旧记录兜底 SOLID，旧 PRINT 标签不批量重标，编辑或重新识别时补全 | `tagging.ts`（枚举/标签）、`types/models.ts` 或 `wardrobe-store.ts`（pattern 字段）、`vision.ts`（提示词 + 归一）、`ClothForm.tsx`、`GarmentConfirmList.tsx` | M | — | 覆盖率低的报 DECAL，T 恤底色按主色；老数据无 pattern 按 SOLID；历史 PRINT 不被动 |
| 2.2 | **花纹禁配硬规则**：ALLOVER/STRIPE/CHECK 任意两件（仅统计上装/下装/外套，配饰不计名额）同套出现即剔除候选池；DECAL 视同准纯色不占名额 | `recommend.ts`（topForSlot/outfitCandidates 过滤）、`aesthetic.ts` | M | 2.1 | 双满印、满印+格纹/条纹永不进推荐位；配饰花纹不限；字母 T + 满印裤允许 |
| 2.3 | **配色校验 + 8 组经典撞色白名单**：满印按底色/图案主色参与配色；主色与对搭单品满足 同色系 / 中性色 / 白名单 之一放行，不满足降分或换件；白名单固定 8 组：黑+白、黑+灰、白+灰、牛仔蓝+黑/白/灰/米/深棕、卡其+米白、军绿+黑，其余跨色族判不通过；推荐理由必须与实际选品一致 | `aesthetic.ts`（coordination/colorFamily）、`recommend.ts`（选品与理由文案） | M | 2.1 | 藏青 T + 棕花纹裤校验不过时自动换素色下装或同色系上装；不出现「沉稳」配双花纹的矛盾文案 |
| 2.4 | （遗留小项）默认无场景也禁拖鞋/居家鞋底线：未选场景时鞋槽仍排除拖凉/居家鞋，不再只在选中场景后过滤 | `aesthetic.ts`、`recommend.ts` | S | — | 无场景态拖鞋类也不进鞋履槽；场景态既有禁忌不变 |

## Step 3 · P2 上身效果增强

| # | 事项 | 现有模块 | 改动量 | 依赖 | 验收口径 |
| --- | --- | --- | --- | --- | --- |
| 3.1 | 槽位微调接入素体底图（#111） | `MannequinView.tsx`、`ColorMannequin.tsx`、锚点/资产映射 `illustrations.ts` | M | 叠穿视图既有锚点 | 槽位在素体上可按肩/腰/下摆微调；微调后贴合不脱肩、不掉位；回退态不裂图 |
| 3.2 | 用户照片端侧抠图 v1（#107） | `vision.ts`、叠穿视图、`ClothForm.tsx` | L | 3.1 视情况 | 用户自拍/衣橱照端侧分离主体（不依赖服务端分割），抠图结果可叠到素体；坏图/低质有兜底 |

## Step 4 · P3 远期内容沉淀

| # | 事项 | 现有模块 | 改动量 | 说明 |
| --- | --- | --- | --- | --- |
| 4.1 | 穿搭知识素材转产品内容：配色四模型（同色系 / 点缀替换 / 颜色呼应 / 撞色）、万能色与避坑、版型/帽子/鞋型/洗护建议 | `outfit-advisor.ts`、`FormulaOutfitCard.tsx`、`BodyProfileForm.tsx`、建议文案库 | L | 先做本地规则文案库，再按身材/肤色/场景套用；不阻塞 Step 1–3 |

## 已落地（2026-12-05）

| 事项 | 模块 | 改动量 | 状态 |
| --- | --- | --- | --- |
| 推荐纠偏三件套：换一套 + 更年轻/更休闲/更正式微调 + 偏好落库；多候选轮换去重；理由逐件点名与校验兜底 | `style-prefs.ts`、`RerollBar.tsx`、`recommend.ts`、`OutfitRecommend.tsx`、`DailyReportCard.tsx` | M | 已上线验收（脚本 6 断言 + 浏览器实测，证据 `evidence/reroll-reason.json`、`reroll-bar.png`） |

## 依赖与排期备注

- Step 1 验收不阻塞 Step 2，但优先完成，避免在未验稳的链路上叠规则改动。
- Bug1 的 2.2 / 2.3 必须在 2.1 字段落定后开工；旧数据兜底 SOLID，不做批量迁移。
- 3.2 端侧抠图为新能力，需先评估端侧分割方案（轻量本地算法或导入成熟库），再定 v1 范围。
- 所有改动收口仍过既有门禁：`npm run lint` 0 error（既有 3 条 set-state warning 不新增）、`npm run build` 通过、Actions 全绿；`.env`/明文 Key 不入库。
