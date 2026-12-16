import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, CloudSun, RefreshCw } from 'lucide-react'
import MemoryCard from '../components/coach/MemoryCard'
import ColorDiagnosisCard from '../components/coach/ColorDiagnosisCard'
import ShoppingAdvisorCard from '../components/coach/ShoppingAdvisorCard'
import SeasonalReviewCard from '../components/coach/SeasonalReviewCard'
import { listClothes, type WardrobeRecord } from '../lib/wardrobe-store'
import { getProfile } from '../lib/profile-store'
import { DEFAULT_COORD, loadWeather, readCachedWeather, readSavedCity } from '../lib/weather'
import type { BodyProfile } from '../types/models'
import type { WeatherInfo } from '../lib/weather'

export default function CoachPage() {
  const [clothes, setClothes] = useState<WardrobeRecord[]>([])
  const [profile, setProfile] = useState<BodyProfile | null>(null)
  // 先用首页刚缓存的同一份天气（如果有），再按「手选城市 / 默认城市」静默刷新
  const [weather, setWeather] = useState<WeatherInfo | null>(() => readCachedWeather())
  const [weatherFailed, setWeatherFailed] = useState(false)
  const [weatherTick, setWeatherTick] = useState(0)

  useEffect(() => {
    let active = true
    void Promise.all([listClothes().catch(() => []), getProfile().catch(() => null)]).then(([rows, p]) => {
      if (!active) return
      setClothes(rows)
      setProfile(p)
    })
    return () => {
      active = false
    }
  }, [])

  const refreshWeather = useCallback(() => {
    setWeatherTick((t) => t + 1)
  }, [])

  useEffect(() => {
    let active = true
    const saved = readSavedCity()
    const lat = saved?.latitude ?? DEFAULT_COORD.latitude
    const lon = saved?.longitude ?? DEFAULT_COORD.longitude
    const city = saved?.name ?? DEFAULT_COORD.city
    loadWeather(lat, lon, city)
      .then((result) => {
        if (!active) return
        setWeather(result.weather)
        setWeatherFailed(false)
      })
      .catch(() => {
        if (!active) return
        setWeatherFailed(true)
      })
    return () => {
      active = false
    }
  }, [weatherTick])

  return (
    <div className="px-4 pb-20 pt-4 lg:mx-auto lg:max-w-4xl lg:px-8 lg:py-8">
      <header className="flex items-center gap-2">
        <Link to="/" aria-label="返回首页" className="text-gray-400">
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="text-lg font-semibold text-gray-800">AI 教练</h1>
          <p className="text-xs text-gray-400">色彩、购物、换季与历史搭配</p>
        </div>
      </header>

      {weather && (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-gray-400">
          <CloudSun size={13} />
          以下按 {weather.city} {weather.temperature}℃ {weather.conditionLabel} 计算
        </p>
      )}

      <Link
        to="/coach/lookbook"
        className="mt-3 flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"
      >
        <BookOpen size={20} className="text-indigo-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-800">穿搭 lookbook</p>
          <p className="text-xs text-gray-400">回看穿过的组合与反馈</p>
        </div>
      </Link>

      {weather ? (
        <div className="mt-3 grid gap-3 lg:grid-cols-2 lg:items-start">
          <div className="lg:col-span-2">
            <MemoryCard clothes={clothes} />
          </div>
          <ColorDiagnosisCard clothes={clothes} weather={weather} profile={profile} />
          <ShoppingAdvisorCard clothes={clothes} weather={weather} profile={profile} />
          <SeasonalReviewCard clothes={clothes} weather={weather} profile={profile} />
        </div>
      ) : (
        <div className="mt-3 rounded-2xl border border-gray-100 bg-white p-5 text-center shadow-sm">
          <p className="text-sm text-gray-600">
            {weatherFailed ? '暂时没拿到天气，教练的购物和换季建议要按当天温度算。' : '正在获取当天天气…'}
          </p>
          {weatherFailed && (
            <button
              type="button"
              onClick={refreshWeather}
              className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs text-indigo-600"
            >
              <RefreshCw size={13} />
              重试
            </button>
          )}
        </div>
      )}
    </div>
  )
}