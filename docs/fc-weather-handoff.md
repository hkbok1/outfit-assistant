# FC `/weather` 部署交接包

## 1. 函数与入口

| 项 | 值 |
|---|---|
| 函数名 | `outfit-proxy`（当前 fcapp.run 域名前缀；以阿里云控制台显示名为准） |
| 入口文件 | `functions/aliyun-fc/index.mjs` |
| Handler | `index.handler` |
| 运行时 | Node.js 18+（事件函数，非 Web 函数） |
| 超时 | 60s |
| HTTP 触发器 | 根路径 `/`，匿名访问，不加 `/prod` 前缀 |
| 现有域名 | `https://outfit-proxy-efcmerkyvb.cn-hangzhou.fcapp.run` |

## 2. 路由清单

| 方法 | 路径 | 用途 |
|---|---|---|
| POST | `/vision` | DeepSeek 识衣 |
| POST | `/stylist` | DeepSeek 造型师点评 |
| GET | `/weather?type=now\|3d&location=lat,lon` | 和风天气代理 |

## 3. 环境变量

| 名称 | 用途 |
|---|---|
| `DEEPSEEK_API_KEY` | `/vision`、`/stylist` |
| `QWEATHER_KEY` | `/weather`，和风控制台个人项目 Key |

`QWEATHER_HOST` 已在代码中固定为 `nw4ewwcnq8.re.qweatherapi.com`（以代码实际常量为准），不需要配置。

## 4. 部署后验证

```bash
curl -i -H "Origin: https://hkb-outfit.surge.sh" \
  "https://outfit-proxy-efcmerkyvb.cn-hangzhou.fcapp.run/weather?type=now&location=116.4,39.9"
```

预期：

- HTTP `200`；
- JSON 含 `code: "200"`、`now.temp`、`now.text`、`now.humidity`、`now.windSpeed` 等和风字段；
- 前端 `/weather` 成功，天气来源为和风（`[weather] 天气源 qweather 成功`）。

失败码：

- `500 {"error":"weather_not_configured"}` → 未配 `QWEATHER_KEY`；
- `403 Forbidden` → Origin 不在 `ALLOWED_ORIGINS`；
- `404 Not Found` → 触发器路径/路由不匹配；
- `502 {"error":"weather_upstream_error"}` → 和风上游异常。

## 5. 回落 Open-Meteo / wttr 确认

前端 `src/lib/weather.ts` 顺序：

1. 和风（`/weather`）
2. Open-Meteo：`https://api.open-meteo.com/v1/forecast?...current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,precipitation...`
3. wttr.in：`https://wttr.in/{lat},{lon}?format=j1&lang=zh`
4. 本地缓存 `outfit-weather-cache-v1`
5. 全部失败才显示“天气获取失败，请检查网络”

已做直连确认：Open-Meteo 与 wttr 均返回 200（见交付回执日志）。`/weather` 未部署/500 时，前端记 `[weather] 天气源 qweather 失败：...`，继续 Open-Meteo；成功时天气卡正常显示，不出现错误条。
