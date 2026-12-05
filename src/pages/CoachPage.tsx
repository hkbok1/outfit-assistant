import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen } from 'lucide-react'
import ColorDiagnosisCard from '../components/coach/ColorDiagnosisCard'
import ShoppingAdvisorCard from '../components/coach/ShoppingAdvisorCard'
import SeasonalReviewCard from '../components/coach/SeasonalReviewCard'
import { listClothes, type WardrobeRecord } from '../lib/wardrobe-store'
import { getProfile } from '../lib/profile-store'
import type { BodyProfile } from '../types/models'
import type { WeatherInfo } from '../lib/weather'

const LOCAL_WEATHER: WeatherInfo = {
  city: '泉州', latitude: 24.93, longitude: 118.61, temperature: 23, weatherCode: 2,
  condition: 'CLOUDY', conditionLabel: '多云', windSpeed: 0, humidity: 0, precipitation: 0,
  observedAt: new Date().toISOString(),
}

export default function CoachPage() {
  const [clothes, setClothes] = useState<WardrobeRecord[]>([])
  const [profile, setProfile] = useState<BodyProfile | null>(null)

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

  return (
    <div className="space-y-3 px-4 pb-20 pt-4">
      <header className="flex items-center gap-2">
        <Link to="/" aria-label="返回首页" className="text-gray-400">
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="text-lg font-semibold text-gray-800">AI 教练</h1>
          <p className="text-xs text-gray-400">色彩、购物、换季与历史搭配</p>
        </div>
      </header>

      <Link
        to="/coach/lookbook"
        className="flex items-center gap-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm"
      >
        <BookOpen size={20} className="text-indigo-500" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-gray-800">穿搭 lookbook</p>
          <p className="text-xs text-gray-400">回看穿过的组合与反馈</p>
        </div>
      </Link>

      <ColorDiagnosisCard clothes={clothes} weather={LOCAL_WEATHER} profile={profile} />
      <ShoppingAdvisorCard clothes={clothes} weather={LOCAL_WEATHER} profile={profile} />
      <SeasonalReviewCard clothes={clothes} weather={LOCAL_WEATHER} profile={profile} />
    </div>
  )
}
