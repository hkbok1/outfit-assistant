import { useCallback, useEffect, useRef, useState } from 'react'
import type { ComponentType, FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Camera,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  CloudSun,
  Droplets,
  Jacket,
  Layers,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Shirt,
  Sun,
  Umbrella,
  Wind,
} from 'lucide-react'
import {
  DEFAULT_COORD,
  formatCacheAge,
  loadWeather,
  locateCurrentPosition,
  searchCities,
} from '../lib/weather'
import type { CityOption, WeatherCondition, WeatherInfo } from '../lib/weather'
import { adviseOutfit } from '../lib/outfit-advisor'
import { getProfile } from '../lib/profile-store'
import { listClothes, type WardrobeRecord } from '../lib/wardrobe-store'
import OutfitRecommend from '../components/outfit/OutfitRecommend'
import StorageNotice from '../components/StorageNotice'
import { isSeasonChangeWeek } from '../lib/season'
import type { BodyProfile } from '../types/models'

type Icon = ComponentType<{ size?: number | string; className?: string }>

const CONDITION_ICON: Record<WeatherCondition, Icon> = {
  CLEAR: Sun,
  CLOUDY: CloudSun,
  OVERCAST: Cloud,
  FOG: CloudFog,
  RAIN: CloudRain,
  SNOW: CloudSnow,
  STORM: CloudLightning,
}

type Status = 'loading' | 'ready' | 'error'
type WeatherSource = 'live' | 'cache'

/** 首屏先渲染默认城市公式，定位/天气后台补刷后再替换；不阻塞第一帧 */
const PREVIEW_WEATHER: WeatherInfo = {
  city: DEFAULT_COORD.city,
  latitude: DEFAULT_COORD.latitude,
  longitude: DEFAULT_COORD.longitude,
  temperature: 23,
  weatherCode: 2,
  condition: 'CLOUDY',
  conditionLabel: '多云',
  windSpeed: 0,
  humidity: 0,
  precipitation: 0,
  observedAt: new Date().toISOString(),
}

export default function HomePage() {
  const navigate = useNavigate()
  const [status, setStatus] = useState<Status>('loading')
  const [weather, setWeather] = useState<WeatherInfo | null>(null)
  const [source, setSource] = useState<WeatherSource>('live')
  const [ageMinutes, setAgeMinutes] = useState(0)
  const [locationNote, setLocationNote] = useState('')
  const [errorMsg, setErrorMsg] = useState('')
  const [profile, setProfile] = useState<BodyProfile | null>(null)
  const [clothes, setClothes] = useState<WardrobeRecord[]>([])
  const [keyword, setKeyword] = useState('')
  const [results, setResults] = useState<CityOption[]>([])
  const [showResults, setShowResults] = useState(false)
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const searchTimer = useRef<number | null>(null)

  const loadingRef = useRef(false)

  const loadByCoords = useCallback(
    async (lat: number, lon: number, city?: string): Promise<WeatherInfo | null> => {
      const result = await loadWeather(lat, lon, city)
      setWeather(result.weather)
      setSource(result.source)
      setAgeMinutes(result.ageMinutes)
      return result.weather
    },
    [],
  )

  // 后台定位补刷：不占用首屏主链路，也不回退到 loading；失败仅记录提示
  const refreshByGeo = useCallback(async () => {
    try {
      const pos = await locateCurrentPosition()
      const loaded = await loadByCoords(pos.latitude, pos.longitude)
      if (loaded) {
        setStatus('ready')
        setErrorMsg('')
      }
    } catch {
      setLocationNote('定位不可用，已显示默认城市天气')
    }
  }, [loadByCoords])

  const init = useCallback(async () => {
    if (loadingRef.current) return
    loadingRef.current = true
    setStatus('loading')
    setErrorMsg('')
    setLocationNote('')
    let loaded: WeatherInfo | null = null
    try {
      // 先用默认坐标起天气，不等定位回调；定位结果在后台补刷
      loaded = await loadByCoords(DEFAULT_COORD.latitude, DEFAULT_COORD.longitude, DEFAULT_COORD.city)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '天气获取失败，请检查网络')
    } finally {
      // 档案与衣橱读取不阻断天气收尾；无论成功失败都必须结束 loading
      const p = await getProfile().catch(() => null)
      setProfile(p)
      const c = await listClothes().catch(() => [])
      setClothes(c)
      setStatus(loaded ? 'ready' : 'error')
      loadingRef.current = false
    }
    void refreshByGeo()
  }, [loadByCoords, refreshByGeo])

  useEffect(() => {
    void init()
    return () => {
      loadingRef.current = false
    }
  }, [init])

  async function runSearch() {
    const trimmed = keyword.trim()
    if (!trimmed) {
      setResults([])
      setSearchError('')
      return
    }
    setSearching(true)
    setSearchError('')
    try {
      const list = await searchCities(trimmed)
      setResults(list)
    } catch {
      setResults([])
      setSearchError('搜索暂时不可用，请检查网络后重试')
    } finally {
      setSearching(false)
    }
  }

  function handleSearch(event: FormEvent) {
    event.preventDefault()
    // 在线源 300ms 防抖：连续触发只发最后一次请求
    if (searchTimer.current) window.clearTimeout(searchTimer.current)
    searchTimer.current = window.setTimeout(() => void runSearch(), 300)
    setShowResults(true)
  }

  async function pickCity(city: CityOption) {
    if (searchTimer.current) window.clearTimeout(searchTimer.current)
    setShowResults(false)
    setKeyword('')
    setResults([])
    setSearchError('')
    setLocationNote('')
    setStatus('loading')
    let loaded = false
    try {
      await loadByCoords(city.latitude, city.longitude, city.name)
      loaded = true
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '天气获取失败，请检查网络')
    } finally {
      setStatus(loaded ? 'ready' : 'error')
    }
  }

  const advice = weather ? adviseOutfit(weather, profile) : null
  const ConditionIcon = weather ? CONDITION_ICON[weather.condition] : Sun
  const notes = [
    locationNote,
    source === 'cache' ? `天气数据可能不是最新（缓存于 ${formatCacheAge(ageMinutes)}）` : '',
  ].filter(Boolean)

  return (
    <div className="space-y-4 px-4 pb-20 pt-4">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold text-gray-800">穿搭助手</h1>
          <p className="text-xs text-gray-400">今天穿什么，看天气就知道</p>
        </div>
        <button
          onClick={() => void init()}
          aria-label="刷新天气"
          className="rounded-full border border-gray-200 p-2 text-gray-500 hover:text-indigo-600"
        >
          <RefreshCw size={18} />
        </button>
      </header>

      <StorageNotice />

      {/* 首屏文字公式：默认城市立即出现；天气 ready 后用真实数据替换 */}
      <div className="min-h-[360px] space-y-2">
        <OutfitRecommend weather={weather ?? PREVIEW_WEATHER} clothes={clothes} profile={profile} />
        <button
          type="button"
          onClick={() => navigate('/coach')}
          className="w-full rounded-xl border border-violet-100 bg-violet-50/60 px-3 py-2 text-xs text-violet-600 hover:bg-violet-100"
        >
          AI 教练 · 色彩诊断 / 购物顾问 / 换季复盘
        </button>
        {isSeasonChangeWeek() && (
          <button
            type="button"
            onClick={() => navigate('/coach')}
            className="w-full rounded-xl border border-sky-100 bg-sky-50 px-3 py-2 text-xs text-sky-700"
          >
            换季首周 · 去复盘这一季的衣橱
          </button>
        )}
      </div>

      {status === 'loading' && (
        <div className="rounded-2xl border border-gray-100 bg-white p-8 text-center text-sm text-gray-400">
          正在获取天气…
        </div>
      )}

      {status === 'error' && (
        <div className="rounded-2xl border border-red-100 bg-red-50 p-4 text-sm text-red-500">
          {errorMsg || '天气获取失败，请检查网络'}
          <button onClick={() => void init()} className="ml-2 underline">
            重试
          </button>
        </div>
      )}

      {status !== 'loading' && weather && (
        <>
          {/* 天气卡片 */}
          <section className="rounded-2xl bg-gradient-to-br from-indigo-500 to-sky-500 p-5 text-white shadow-sm">
            <div className="flex items-center gap-1.5 text-sm opacity-90">
              <MapPin size={15} />
              <span>{weather.city}</span>
              {notes.length > 0 && (
                <span className="text-xs opacity-75">（{notes.join('；')}）</span>
              )}
            </div>

            <div className="mt-3 flex items-center justify-between">
              <div className="flex items-end gap-2">
                <span className="text-5xl font-semibold">{weather.temperature}℃</span>
                <span className="pb-1 text-sm opacity-90">{weather.conditionLabel}</span>
              </div>
              <ConditionIcon size={44} className="opacity-90" />
            </div>

            <div className="mt-4 flex gap-4 text-xs opacity-90">
              <span className="inline-flex items-center gap-1">
                <Wind size={14} /> 风速 {weather.windSpeed} km/h
              </span>
              <span className="inline-flex items-center gap-1">
                <Droplets size={14} /> 湿度 {weather.humidity}%
              </span>
              <span className="inline-flex items-center gap-1">
                <Umbrella size={14} /> 降水 {weather.precipitation} mm
              </span>
            </div>

            <form onSubmit={handleSearch} className="relative mt-4">
              <div className="flex items-center gap-2 rounded-xl bg-white/15 px-3 py-2">
                <Search size={15} className="shrink-0 opacity-80" />
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder="搜索其他城市"
                  className="w-full bg-transparent text-sm text-white placeholder:text-white/60 outline-none"
                />
                <button
                  type="submit"
                  disabled={searching}
                  className="shrink-0 rounded-lg bg-white/20 px-3 py-1 text-xs text-white hover:bg-white/30 disabled:opacity-60"
                >
                  {searching ? '搜索中…' : '搜索'}
                </button>
              </div>
              {showResults && (
                <div className="absolute left-0 right-0 top-full z-10 mt-1 overflow-hidden rounded-xl bg-white text-gray-700 shadow-lg">
                  {searching && (
                    <p className="flex items-center gap-2 px-3 py-2.5 text-xs text-gray-500">
                      <Loader2 size={14} className="animate-spin" /> 正在搜索…
                    </p>
                  )}
                  {!searching && searchError && (
                    <p className="px-3 py-2.5 text-xs text-red-500">{searchError}</p>
                  )}
                  {!searching && !searchError && results.length > 0 && (
                    <p className="border-b border-gray-100 px-3 py-2 text-xs text-gray-400">
                      找到 {results.length} 个相关城市
                    </p>
                  )}
                  {!searching && !searchError && results.length === 0 && (
                    <p className="px-3 py-2.5 text-xs text-gray-400">
                      无结果，试试输入拼音或更完整名称
                    </p>
                  )}
                  {results.map((city) => (
                    <button
                      key={city.id}
                      onClick={() => void pickCity(city)}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm hover:bg-gray-50"
                    >
                      <MapPin size={14} className="text-gray-400" />
                      <span>{city.name}</span>
                      <span className="text-xs text-gray-400">
                        {[city.admin1, city.country].filter(Boolean).join(' · ')}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </form>
          </section>

          {/* 识衣 C 位入口：直达单件上传表单，开箱即用，不读前端 Key */}
          <button
            onClick={() => navigate('/wardrobe?new=1')}
            className="flex w-full items-center gap-3 rounded-2xl bg-indigo-600 p-4 text-left text-white shadow-sm hover:bg-indigo-500"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/15">
              <Camera size={22} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-semibold">拍一件试试</span>
              <span className="block text-xs opacity-85">拍照识衣，自动填品类 · 颜色 · 风格 · 季节</span>
            </span>
          </button>

          {/* 穿搭推荐卡片 */}
          {advice ? (
            <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <div>
                <h2 className="text-sm font-semibold text-gray-800">今日穿搭建议</h2>
                <p className="mt-0.5 text-xs text-gray-400">
                  {advice.season} · {advice.summary}
                </p>
              </div>

              <div className="space-y-2.5">
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 rounded-lg bg-indigo-50 p-1.5 text-indigo-500">
                    <Shirt size={17} />
                  </span>
                  <div>
                    <p className="text-xs text-gray-400">上装</p>
                    <p className="text-sm text-gray-700">{advice.top}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 rounded-lg bg-sky-50 p-1.5 text-sky-500">
                    <Layers size={17} />
                  </span>
                  <div>
                    <p className="text-xs text-gray-400">下装</p>
                    <p className="text-sm text-gray-700">{advice.bottom}</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 rounded-lg bg-amber-50 p-1.5 text-amber-500">
                    <Jacket size={17} />
                  </span>
                  <div>
                    <p className="text-xs text-gray-400">外套</p>
                    <p className="text-sm text-gray-700">{advice.outer}</p>
                  </div>
                </div>
              </div>

              {advice.tips.length > 0 && (
                <ul className="space-y-1.5 rounded-xl bg-gray-50 p-3">
                  {advice.tips.map((tip) => (
                    <li key={tip} className="flex items-start gap-2 text-xs text-gray-600">
                      <Umbrella size={13} className="mt-0.5 shrink-0 text-gray-400" />
                      {tip}
                    </li>
                  ))}
                </ul>
              )}

              <p className="rounded-xl bg-indigo-50/60 px-3 py-2.5 text-xs text-indigo-700">
                尺码提示：{advice.sizeHint}
              </p>
            </section>
          ) : (
            <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
              <h2 className="text-sm font-semibold text-gray-800">今日穿搭建议</h2>
              <p className="text-sm text-gray-400">
                暂时没有天气数据，无法生成穿搭建议；网络恢复后点右上角刷新即可。
              </p>
            </section>
          )}

        </>
      )}

      {status === 'error' && (
        <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
          <h2 className="text-sm font-semibold text-gray-800">今日穿搭建议</h2>
          <p className="text-sm text-gray-400">
            暂时没有天气数据，无法生成穿搭建议；网络恢复后点右上角刷新即可。
          </p>
        </section>
      )}
    </div>
  )
}
