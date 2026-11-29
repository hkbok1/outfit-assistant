// 天气数据层：Open-Meteo（当前天气 + 城市搜索）+ BigDataCloud（逆推城市名），均无需 API key

export type WeatherCondition =
  | 'CLEAR'
  | 'CLOUDY'
  | 'OVERCAST'
  | 'FOG'
  | 'RAIN'
  | 'SNOW'
  | 'STORM'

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

/** 定位不可用时的默认城市：泉州 */
export const DEFAULT_COORD = { latitude: 24.93, longitude: 118.61, city: '泉州' }

/** WMO weather_code → 条件归类与中文文案 */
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

async function fetchJson(url: string, timeoutMs = 10000): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`接口返回 ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

/** 根据经纬度逆推城市名；失败返回「当前位置」 */
async function resolveCity(latitude: number, longitude: number): Promise<string> {
  try {
    const data = (await fetchJson(
      `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=zh`,
    )) as { city?: string; locality?: string }
    return data.city || data.locality || '当前位置'
  } catch {
    return '当前位置'
  }
}

/** 拉取指定经纬度的当前天气 */
export async function fetchWeather(
  latitude: number,
  longitude: number,
  cityHint?: string,
): Promise<WeatherInfo> {
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m,precipitation&timezone=auto`
  const data = (await fetchJson(url)) as {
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
  const city = cityHint ?? (await resolveCity(latitude, longitude))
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

/** 按关键字搜索城市 */
export async function searchCities(keyword: string): Promise<CityOption[]> {
  const trimmed = keyword.trim()
  if (!trimmed) return []
  const data = (await fetchJson(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(trimmed)}&count=5&language=zh&format=json`,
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

/** 浏览器定位；失败抛出错误，由页面回退默认城市 */
export function locateCurrentPosition(): Promise<{ latitude: number; longitude: number }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('浏览器不支持定位'))
      return
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ latitude: pos.coords.latitude, longitude: pos.coords.longitude }),
      (err) => reject(new Error(err.message || '定位失败')),
      { timeout: 10000, maximumAge: 600_000 },
    )
  })
}
