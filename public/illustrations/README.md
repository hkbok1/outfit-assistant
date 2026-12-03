# 插画衣物资产目录（待量产）

本目录存放公式方案人偶叠穿用的衣物插画，全部为**本地自有资产**：

- 运行时不调 AI 生图、不接试穿 API、不发起外链请求；页面只引用本目录内文件。
- 禁止抓取网图、禁止引用外链图床。
- 插画为 AI 生成的自有资产，风格锚点 prompt、色板、版权凭据统一存档在 `docs/notes.md`（任务 5 条目）。

## 状态

样图闸门未启动：先用最终锚点出 单件 3 张（白 T / 直筒裤 / 运动鞋）+ 组合态 1 张（同三件上人偶），用户把关风格通过后才量产下列清单；风格被否只改锚点重出样，不全量返工。

## 命名规则（槽位-品类-色板序号，小写连字符）

| 槽位 | 规划资产 |
| --- | --- |
| TOP | tee-white, shirt-chambray, knit-gray, hoodie-navy |
| BOTTOM | pants-straight, chino-khaki, shorts-cotton, skirt-midi |
| OUTER | trench-beige, jacket-olive, jacket-padded, down-light |
| SHOES | sneakers-white, loafers-casual, boots-ankle, sandals |

## 去底与边缘要求

模型直出透明底若带白边/杂边，改为纯色底生成后程序化去底 + 边缘清理；交付物必须带真实 alpha 通道，真机相册核验，不以「文件是 PNG」代替。
