// 天气数据层：主源和风天气（国内直连，带 key）→ 备用 Open-Meteo → wttr.in，BigDataCloud 仅做逆推城市名
// 含 8 秒超时、每源重试 1 次、源间自动切换、localStorage 缓存兜底（见 docs/notes.md 第 17、19 节）
// 城市搜索：先匹配内置中国城市离线库，未命中再走 Open-Meteo 在线兜底（见第 18 节）
import citiesCn from './cities-cn.json'
import { proxyBaseUrl } from './proxy-config'

export type WeatherCondition =
  | 'CLEAR'
  | 'CLOUDY'
  | 'OVERCAST'
  | 'FOG'
  | 'RAIN'
  | 'SNOW'
  | 'STORM'

export type WeatherProvider = 'qweather' | 'openmeteo' | 'wttr'

export interface WeatherInfo {
  city: string
  latitude: number
  longitude: number
  temperature: number
  weatherCode: number
  condition: WeatherCondition
  conditionLabel: string
  windSpeed: number
  humidity: number
  precipitation: number
  observedAt: string
}

export interface CityOption {
  id: number
  name: string
  admin1?: string
  country?: string
  latitude: number
  longitude: number
}

/** 天气读取结果：live 为接口数据（provider 标注来源），cache 为本地兜底缓存 */
export interface WeatherResult {
  weather: WeatherInfo
  source: 'live' | 'cache'
  provider: WeatherProvider | null
  /** 缓存写入时间戳（live 为本次获取时间） */
  savedAt: number
  /** 距上次成功获取的分钟数；live 为 0 */
  ageMinutes: number
}

/** 定位不可用时的默认城市：泉州 */
export const DEFAULT_COORD = { latitude: 24.93, longitude: 118.61, city: '泉州' }

/**
 * 和风天气（国内主源）走自家 FC 代理；Key/Host 只在 functions/aliyun-fc 环境变量，
 * 前端 bundle 不再包含和风 Key。代理未配置时该源失败，自动回落 Open-Meteo / wttr。
 */
function weatherProxyUrl(type: 'now' | '3d', location: string): string {
  return `${proxyBaseUrl()}/weather?type=${type}&location=${encodeURIComponent(location)}`
}

/** 预报接口超时：8 秒 */
const FORECAST_TIMEOUT_MS = 8000
/** 每个源首次失败后再重试 1 次 */
const FORECAST_RETRY = 1
/** 重试间隔 */
const RETRY_DELAY_MS = 400
/** 整个天气加载流程（主源 + 备源 + 缓存）的全局硬上限：15 秒 */
const TOTAL_TIMEOUT_MS = 15_000
/** 定位兜底超时（浏览器回调不响应时强制结束） */
const GEO_TIMEOUT_MS = 10_000
/** 天气缓存 localStorage key */
const WEATHER_CACHE_KEY = 'outfit-weather-cache-v1'

function log(message: string, extra?: unknown): void {
  // 保留分级日志，便于下次定位加载链路问题
  console.info(`[weather] ${message}`, extra ?? '')
}

/** 总超时错误：区别于普通网络错误，页面按降级处理 */
class WeatherTotalTimeoutError extends Error {
  constructor() {
    super('天气加载超时')
    this.name = 'WeatherTotalTimeoutError'
  }
}

interface CachedWeather {
  savedAt: number
  weather: WeatherInfo
  provider?: WeatherProvider | null
}

/** WMO weather_code（Open-Meteo）→ 条件归类与中文文案 */
export function describeWeather(code: number): { condition: WeatherCondition; label: string } {
  if (code === 0) return { condition: 'CLEAR', label: '晴' }
  if (code === 1 || code === 2) return { condition: 'CLOUDY', label: '多云' }
  if (code === 3) return { condition: 'OVERCAST', label: '阴' }
  if (code === 45 || code === 48) return { condition: 'FOG', label: '雾' }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { condition: 'SNOW', label: '雪' }
  }
  if (code >= 95) return { condition: 'STORM', label: '雷暴' }
  if (
    (code >= 51 && code <= 57) ||
    (code >= 61 && code <= 67) ||
    (code >= 80 && code <= 82)
  ) {
    return { condition: 'RAIN', label: '雨' }
  }
  return { condition: 'CLOUDY', label: '多云' }
}

/** WWO weather_code（wttr.in）→ 条件归类与中文文案；标签走本地映射，不依赖接口描述 */
export function describeWttr(code: number): { condition: WeatherCondition; label: string } {
  if (code === 113) return { condition: 'CLEAR', label: '晴' }
  if (code === 119 || code === 122) return { condition: 'OVERCAST', label: '阴' }
  if ([143, 149, 248, 260].includes(code)) return { condition: 'FOG', label: '雾' }
  if (
    [
      179, 182, 185, 227, 230, 317, 320, 323, 326, 329, 332, 335, 338, 362, 365, 368, 371, 374,
      377,
    ].includes(code)
  ) {
    return { condition: 'SNOW', label: '雪' }
  }
  if ([200, 386, 389, 392, 395].includes(code)) return { condition: 'STORM', label: '雷暴' }
  if (
    [
      176, 263, 266, 281, 284, 293, 296, 299, 302, 305, 308, 311, 314, 350, 353, 356, 359,
    ].includes(code)
  ) {
    return { condition: 'RAIN', label: '雨' }
  }
  return { condition: 'CLOUDY', label: '多云' }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchJson(
  url: string,
  timeoutMs: number,
  controllers: Set<AbortController>,
): Promise<unknown> {
  const controller = new AbortController()
  controllers.add(controller)
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`接口返回 ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
    controllers.delete(controller)
  }
}

/** 带重试的 JSON 请求；每次尝试都受 timeoutMs 超时控制 */
async function fetchJsonWithRetry(
  url: string,
  timeoutMs: number,
  retries: number,
  controllers: Set<AbortController>,
): Promise<unknown> {
  let lastError: unknown
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fetchJson(url, timeoutMs, controllers)
    } catch (err) {
      lastError = err
      if (attempt < retries) await sleep(RETRY_DELAY_MS)
    }
  }
  throw lastError instanceof Error ? lastError : new Error('请求失败')
}

/** 全局硬上限竞速：到点 abort 本批次进行中请求并抛总超时错误 */
function withTotalTimeout<T>(
  task: Promise<T>,
  controllers: Set<AbortController>,
): Promise<T> {
  let timer: number | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = window.setTimeout(() => {
      controllers.forEach((controller) => controller.abort())
      log(`全局 ${TOTAL_TIMEOUT_MS / 1000}s 硬超时，强制进入降级`)
      reject(new WeatherTotalTimeoutError())
    }, TOTAL_TIMEOUT_MS)
  })
  return Promise.race([task, timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer)
  })
}

/** 根据经纬度逆推城市名；失败返回「当前位置」 */
async function resolveCity(
  latitude: number,
  longitude: number,
  controllers: Set<AbortController>,
): Promise<string> {
  try {
    const data = (await fetchJson(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`,
      10000,
      controllers,
    )) as { city?: string; locality?: string }
    return data.city || data.locality || '当前位置'
  } catch {
    return '当前位置'
  }
}

/** 和风中文天气文案 → 条件归类（其 icon 码与 WMO/WWO 不同套，按文案归类更稳） */
function conditionFromQWeatherText(text: string): WeatherCondition {
  const t = text || ''
  if (t.includes('雷')) return 'STORM'
  if (t.includes('雪')) return 'SNOW'
  if (t.includes('雨')) return 'RAIN'
  if (t.includes('雾') || t.includes('霾')) return 'FOG'
  if (t.includes('阴')) return 'OVERCAST'
  if (t.includes('云')) return 'CLOUDY'
  if (t.includes('晴')) return 'CLEAR'
  return 'CLOUDY'
}

/** 主源：和风天气（国内直连）。实时 now 优先；实时未开通 / 缺数据时退 3d 首日近似 */
async function fetchQWeather(
  latitude: number,
  longitude: number,
  cityHint: string | undefined,
  controllers: Set<AbortController>,
): Promise<WeatherInfo> {
  // 和风 location 参数为「经度,纬度」
  const loc = `${longitude},${latitude}`
  const nowUrl = weatherProxyUrl('now', loc)
  const nowData = (await fetchJsonWithRetry(
    nowUrl,
    FORECAST_TIMEOUT_MS,
    FORECAST_RETRY,
    controllers,
  )) as {
    code?: string
    now?: {
      temp: string
      text: string
      icon: string
      windSpeed: string
      humidity: string
      precip: string
      obsTime: string
    }
  }

  if (nowData.code === '200' && nowData.now) {
    const n = nowData.now
    const city = cityHint ?? (await resolveCity(latitude, longitude, controllers))
    return {
      city,
      latitude,
      longitude,
      temperature: Math.round(Number(n.temp)),
      weatherCode: Number(n.icon),
      condition: conditionFromQWeatherText(n.text),
      conditionLabel: n.text,
      windSpeed: Math.round(Number(n.windSpeed)),
      humidity: Math.round(Number(n.humidity)),
      precipitation: Number(n.precip) || 0,
      observedAt: n.obsTime,
    }
  }

  // 实时不可用：退 3 天预报首日，用高低温均值近似当前气温、白天天气状况近似当前状况
  const dailyUrl = weatherProxyUrl('3d', loc)
  const dailyData = (await fetchJsonWithRetry(
    dailyUrl,
    FORECAST_TIMEOUT_MS,
    FORECAST_RETRY,
    controllers,
  )) as {
    code?: string
    daily?: Array<{
      fxDate: string
      tempMax: string
      tempMin: string
      textDay: string
      iconDay: string
      windSpeedDay: string
      humidity: string
    }>
  }
  const d = dailyData.code === '200' ? dailyData.daily?.[0] : undefined
  if (!d) throw new Error('和风天气数据为空')
  const city = cityHint ?? (await resolveCity(latitude, longitude, controllers))
  return {
    city,
    latitude,
    longitude,
    temperature: Math.round((Number(d.tempMax) + Number(d.tempMin)) / 2),
    weatherCode: Number(d.iconDay),
    condition: conditionFromQWeatherText(d.textDay),
    conditionLabel: d.textDay,
    windSpeed: Math.round(Number(d.windSpeedDay)),
    humidity: Math.round(Number(d.humidity)),
    precipitation: 0,
    observedAt: `${d.fxDate}T12:00:00+08:00`,
  }
}

/** 备源：Open-Meteo 当前天气（仅走接口，不读缓存） */
async function fetchOpenMeteo(
  latitude: number,
  longitude: number,
  cityHint: string | undefined,
  controllers: Set<AbortController>,
): Promise<WeatherInfo> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,precipitation&timezone=auto`
  const data = (await fetchJsonWithRetry(url, FORECAST_TIMEOUT_MS, FORECAST_RETRY, controllers)) as {
    current: {
      temperature_2m: number
      weather_code: number
      wind_speed_10m: number
      relative_humidity_2m: number
      precipitation: number
      time: string
    }
  }
  const current = data.current
  const { condition, label } = describeWeather(current.weather_code)
  const city = cityHint ?? (await resolveCity(latitude, longitude, controllers))
  return {
    city,
    latitude,
    longitude,
    temperature: Math.round(current.temperature_2m),
    weatherCode: current.weather_code,
    condition,
    conditionLabel: label,
    windSpeed: Math.round(current.wind_speed_10m),
    humidity: Math.round(current.relative_humidity_2m),
    precipitation: current.precipitation,
    observedAt: current.time,
  }
}

/** 备用源：wttr.in j1（免 key；城市名沿用传入提示，失败时给「当前位置」） */
async function fetchWttr(
  latitude: number,
  longitude: number,
  cityHint: string | undefined,
  controllers: Set<AbortController>,
): Promise<WeatherInfo> {
  const url = `https://wttr.in/${latitude},${longitude}?format=j1&lang=zh`
  const data = (await fetchJsonWithRetry(url, FORECAST_TIMEOUT_MS, FORECAST_RETRY, controllers)) as {
    current_condition?: Array<{
      temp_C: string
      weatherCode: string
      windspeedKmph: string
      humidity: string
      precipMM: string
    }>
  }
  const current = data.current_condition?.[0]
  if (!current) throw new Error('备用天气接口数据为空')
  const code = Number(current.weatherCode)
  const { condition, label } = describeWttr(code)
  return {
    city: cityHint ?? '当前位置',
    latitude,
    longitude,
    temperature: Math.round(Number(current.temp_C)),
    weatherCode: code,
    condition,
    conditionLabel: label,
    windSpeed: Math.round(Number(current.windspeedKmph)),
    humidity: Math.round(Number(current.humidity)),
    precipitation: Number(current.precipMM),
    observedAt: new Date().toISOString(),
  }
}

function saveWeatherCache(weather: WeatherInfo, provider: WeatherProvider | null): void {
  try {
    const payload: CachedWeather = { savedAt: Date.now(), weather, provider }
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(payload))
  } catch {
    // 存储被禁用 / 已满时不阻断主流程，本次数据不落盘即可
  }
}

function readWeatherCache(): CachedWeather | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as CachedWeather
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      !parsed.weather ||
      typeof parsed.weather.temperature !== 'number'
    ) {
      return null
    }
    return parsed
  } catch {
    return null
  }
}

/** 距缓存写入的分钟数（向下取正） */
export function cacheAgeMinutes(savedAt: number): number {
  return Math.max(0, Math.round((Date.now() - savedAt) / 60_000))
}

/** 手动选过的城市（持久化到 localStorage，刷新 / 下次打开仍生效） */
export interface SavedCity {
  name: string
  latitude: number
  longitude: number
}

const SAVED_CITY_KEY = 'outfit-city-v1'

export function readSavedCity(): SavedCity | null {
  try {
    const raw = localStorage.getItem(SAVED_CITY_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as SavedCity
    if (
      !parsed ||
      typeof parsed.name !== 'string' ||
      !parsed.name.trim() ||
      typeof parsed.latitude !== 'number' ||
      typeof parsed.longitude !== 'number' ||
      !Number.isFinite(parsed.latitude) ||
      !Number.isFinite(parsed.longitude)
    ) {
      return null
    }
    return { name: parsed.name, latitude: parsed.latitude, longitude: parsed.longitude }
  } catch {
    return null
  }
}

export function saveCity(city: SavedCity): void {
  try {
    localStorage.setItem(SAVED_CITY_KEY, JSON.stringify(city))
  } catch {
    // 存储被禁用时本次选择仍生效，只是不持久化
  }
}

/** 读取上次缓存的天气（不发请求），供教练页等其它页面立即对齐首页的天气 */
export function readCachedWeather(): WeatherInfo | null {
  return readWeatherCache()?.weather ?? null
}

/** 缓存时效文案：不足 1 分钟显示「刚刚」，超 1 小时换算成小时 / 天 */
export function formatCacheAge(ageMinutes: number): string {
  if (ageMinutes < 1) return '刚刚'
  if (ageMinutes < 60) return `${ageMinutes} 分钟前`
  const hours = Math.floor(ageMinutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.floor(hours / 24)} 天前`
}

/** 多源 + 缓存的内层流程（不含全局硬上限）：和风 → Open-Meteo → wttr → 缓存 */
async function loadWeatherInner(
  latitude: number,
  longitude: number,
  cityHint: string | undefined,
  controllers: Set<AbortController>,
): Promise<WeatherResult> {
  const providers: Array<{ name: WeatherProvider; fetch: () => Promise<WeatherInfo> }> = [
    { name: 'qweather', fetch: () => fetchQWeather(latitude, longitude, cityHint, controllers) },
    { name: 'openmeteo', fetch: () => fetchOpenMeteo(latitude, longitude, cityHint, controllers) },
    { name: 'wttr', fetch: () => fetchWttr(latitude, longitude, cityHint, controllers) },
  ]

  for (const [index, provider] of providers.entries()) {
    log(`请求天气源：${provider.name}（${latitude},${longitude}）`)
    try {
      const weather = await provider.fetch()
      log(`天气源 ${provider.name} 成功`, weather.city)
      saveWeatherCache(weather, provider.name)
      return {
        weather,
        source: 'live',
        provider: provider.name,
        savedAt: Date.now(),
        ageMinutes: 0,
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err)
      log(`天气源 ${provider.name} 失败：${reason}`)
      if (index < providers.length - 1) log('切换到下一个天气源')
    }
  }

  const cached = readWeatherCache()
  if (cached) {
    const age = cacheAgeMinutes(cached.savedAt)
    log(`全部在线源均失败，使用本地缓存（${formatCacheAge(age)}）`)
    return {
      weather: cached.weather,
      source: 'cache',
      provider: cached.provider ?? null,
      savedAt: cached.savedAt,
      ageMinutes: age,
    }
  }
  log('无本地缓存，进入失败兜底')
  throw new Error('天气获取失败，请检查网络')
}

/**
 * 读取天气：按顺序尝试 主源 和风天气 → 备用 Open-Meteo → 备用 wttr.in；
 * 每个源 8 秒超时 + 重试 1 次，失败切下一个源；
 * 整体受 15 秒全局硬上限约束，到点强制 abort 并降级；
 * 全部在线源失败才读本地缓存；缓存也没有则抛出固定失败错误，由页面兜底展示。
 */
export function loadWeather(
  latitude: number,
  longitude: number,
  cityHint?: string,
): Promise<WeatherResult> {
  log(`开始加载天气（${latitude},${longitude}${cityHint ? `，${cityHint}` : ''}）`)
  const controllers = new Set<AbortController>()
  return withTotalTimeout(
    loadWeatherInner(latitude, longitude, cityHint, controllers),
    controllers,
  )
}

interface LocalCity {
  id: number
  name: string
  admin1: string
  country: string
  latitude: number
  longitude: number
}

/** 归一化地名：去空白、去掉结尾「市」，便于本地匹配 */
function normalizeName(s: string): string {
  return s.trim().replace(/\s+/g, '').replace(/市$/, '')
}

/** 本地离线库匹配：精确 > 前缀 > 包含，最多 8 条 */
function matchLocalCities(keyword: string): CityOption[] {
  const q = normalizeName(keyword)
  if (!q) return []
  const scored: Array<{ city: CityOption; score: number }> = []
  for (const c of citiesCn as LocalCity[]) {
    const name = normalizeName(c.name)
    let score: number
    if (name === q) score = 0
    else if (name.startsWith(q)) score = 1
    else if (name.includes(q)) score = 2
    else continue
    scored.push({ city: c, score })
  }
  return scored
    .sort((a, b) => a.score - b.score || a.city.name.length - b.city.name.length)
    .slice(0, 8)
    .map((x) => x.city)
}

/**
 * 按关键字搜索城市：先查内置中国城市离线库（瞬时）；
 * 未命中再走 Open-Meteo 在线兜底（拼音/英文、国外城市），8 秒超时，失败由页面提示。
 */
export async function searchCities(keyword: string): Promise<CityOption[]> {
  const trimmed = keyword.trim()
  if (!trimmed) return []

  const local = matchLocalCities(trimmed)
  if (local.length > 0) return local

  const controllers = new Set<AbortController>()
  const data = (await fetchJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=5&language=zh&format=json`,
    8000,
    controllers,
  )) as { results?: Array<{ id: number; name: string; admin1?: string; country?: string; latitude: number; longitude: number }> }
  return (data.results ?? []).map((r) => ({
    id: r.id,
    name: r.name,
    admin1: r.admin1,
    country: r.country,
    latitude: r.latitude,
    longitude: r.longitude,
  }))
}

/** 浏览器定位；Promise 自带兜底超时，回调不响应时也一定会 settle，由页面回退默认城市 */
export function locateCurrentPosition(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    let settled = false
    const timer = window.setTimeout(() => {
      if (settled) return
      settled = true
      log('定位超时，回退默认城市')
      reject(new Error('定位超时'))
    }, GEO_TIMEOUT_MS)

    if (!navigator.geolocation) {
      window.clearTimeout(timer)
      reject(new Error('浏览器不支持定位'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude })
      },
      (err) => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        reject(new Error(err.message || '定位失败'))
      },
      { timeout: GEO_TIMEOUT_MS, maximumAge: 600_000 },
    )
  })
}
