# CI 门禁说明（lint 串入 build）

## 偏离

原计划在 `.github/workflows/deploy-surge.yml` 显式加 `npm run lint` + 批量断言。当前 GitHub PAT 仅有 `repo` scope，无 `workflow` scope；Git Data API 更新 `.github/workflows/*` 返回 404，无法提交 workflow 文件。

## 变通（已落地）

`npm run build` 现在依次执行：

1. `node scripts/check-outfit-assets.mjs`
2. `node scripts/verify-today-card.mjs`（24 场景 + 6 公式逐槽位、B1 同源、30/30）
3. `node scripts/verify-vision-batch.mjs`（6500ms 窗口、429/逐行重试、低质图、P1/P2 共享解释器）
4. `node scripts/verify-vision-retry.mjs`（429→Retry-After→200；连续 429 rateLimited）
5. `npm run lint`（0 errors；基线 warnings）
6. `tsc -b`
7. `vite build` + `scripts/fallback.mjs`

既有 deploy workflow 的 `npm run build` 因此实际执行 lint 与批量/429 断言；CI run `47270524237`（旧）与后续 run 均为 success。

## 口径

接受该变通：**build 内含 lint 即门禁**；待 PAT 有 workflow scope 后，可把 1–4 步拆成显式 job，不影响当前门禁有效性。
