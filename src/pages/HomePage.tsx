import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Droplets, Loader2, MapPin, MoreHorizontal, RefreshCw, Search, Umbrella, Wind } from 'lucide-react'
import {
  DEFAULT_COORD,
  formatCacheAge,
  loadWeather,
  locateCurrentPosition,
  readSavedCity,
  saveCity,
  searchCities,
} from '../lib/weather'
import type { CityOption, WeatherInfo } from '../lib/weather'
import { adviseOutfit } from '../lib/outfit-advisor'
import { getProfile } from '../lib/profile-store'
import { listClothes, type WardrobeRecord } from '../lib/wardrobe-store'
import OutfitRecommend, { type OutfitControls } from '../components/outfit/OutfitRecommend'
import FirstOutfitWow from '../components/outfit/FirstOutfitWow'
import StarterKitWizard from '../components/wardrobe/StarterKitWizard'
import StorageNotice from '../components/StorageNotice'
import HomeActionSheet from '../components/home/HomeActionSheet'
import { isSeasonChangeWeek } from '../lib/season'
import type { StyleAdjustment } from '../lib/style-prefs'
import type { BodyProfile } from '../types/models'

const WOW_KEY = 'outfit-first-wow-v1'

function readWowPending(): boolean {
  try {
    return localStorage.getItem(WOW_KEY) === 'pending'
  } catch {
    return false
  }
}

function writeWowState(state: 'pending' | 'done') {
  try {
    localStorage.setItem(WOW_KEY, state)
  } catch {
    // 隐私模式禁用存储时仅本次会话生效
  }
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
    // 手动选过城市就优先用它（刷新 / 下次打开仍生效）；没选过才用默认城市 + 后台定位
    const saved = readSavedCity()
    try {
      loaded = saved
        ? await loadByCoords(saved.latitude, saved.longitude, saved.name)
        : await loadByCoords(DEFAULT_COORD.latitude, DEFAULT_COORD.longitude, DEFAULT_COORD.city)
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
    if (!saved) void refreshByGeo()
  }, [loadByCoords, refreshByGeo])

  useEffect(() => {
    void init()
    return () => {
      loadingRef.current = false
    }
  }, [init])

  async function runSearch(term: string = keyword) {
    const trimmed = term.trim()
    if (!trimmed) {
      setResults([])
      setSearchError('')
      setShowResults(false)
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
    setSearchOpen(false)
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
      saveCity({ name: city.name, latitude: city.latitude, longitude: city.longitude })
      setLocationNote(`已切换到${city.name}，下次打开仍按这里算`)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '天气获取失败，请检查网络')
    } finally {
      setStatus(loaded ? 'ready' : 'error')
    }
  }

  const [searchOpen, setSearchOpen] = useState(false)
  const [dryToast, setDryToast] = useState(false)
  const [dryCopy, setDryCopy] = useState({ note: '', action: '去拍一件' })
  const [dryShake, setDryShake] = useState(0)
  const toastTimer = useRef<number | null>(null)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [sheetAdjustment, setSheetAdjustment] = useState<StyleAdjustment | null>(null)
  const [kitOpen, setKitOpen] = useState(false)
  const [wowPending, setWowPending] = useState(readWowPending)

  async function finishKit() {
    setKitOpen(false)
    const next = await listClothes().catch(() => null)
    if (next) setClothes(next)
    // 存满 3 件才亮「前后对比」；存完的第 3 件此时应已写入 IndexedDB
    if (next && next.length >= 3) {
      writeWowState('pending')
      setWowPending(true)
    }
  }

  function dismissWow() {
    writeWowState('done')
    setWowPending(false)
  }
  const controlsRef = useRef<OutfitControls | null>(null)

  const advice = weather ? adviseOutfit(weather, profile) : null
  const notes = [
    locationNote,
    source === 'cache' ? `天气数据可能不是最新（缓存于 ${formatCacheAge(ageMinutes)}）` : '',
  ].filter(Boolean)

  return (
    <div className="home">
      {/* SECTION: home-top */}
      <header className="home-top">
        <button
          type="button"
          className="home-weather"
          onClick={() => setSearchOpen((v) => !v)}
          aria-expanded={searchOpen}
          aria-label="切换城市"
        >
          <MapPin size={13} className="home-pin" />
          {weather ? (
            <>
              <span className="home-city">{weather.city}</span>
              <span className="home-sep">·</span>
              <span className="home-temp">{weather.temperature}℃</span>
              <span className="home-cond">{weather.conditionLabel}</span>
            </>
          ) : (
            <>
              <span className="home-city-skeleton skeleton" aria-hidden="true" />
              <span className="home-cond">正在定位</span>
            </>
          )}
        </button>
        <div className="home-top-actions">
          <button
            type="button"
            className="home-icon"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="搜索城市"
          >
            <Search size={17} />
          </button>
          <button type="button" className="home-icon" onClick={() => void init()} aria-label="刷新天气">
            <RefreshCw size={17} />
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="home-search">
          <form onSubmit={handleSearch} className="home-search-form">
            <Search size={15} className="home-search-ico" />
            <input
              value={keyword}
              onChange={(e) => {
                const next = e.target.value
                setKeyword(next)
                setShowResults(true)
                // 边输边给反馈：空词收面板，有词 400ms 后自动搜一次（按「搜索」仍然立即触发）
                if (searchTimer.current) window.clearTimeout(searchTimer.current)
                searchTimer.current = window.setTimeout(() => void runSearch(next), 400)
              }}
              placeholder="搜索其他城市"
              className="home-search-input"
            />
            <button type="submit" disabled={searching} className="home-search-btn">
              {searching ? '搜索中' : '搜索'}
            </button>
          </form>
          {showResults && (
            <ul className="home-results">
              {searching && (
                <li className="home-result-note">
                  <Loader2 size={13} className="animate-spin" /> 正在搜索…
                </li>
              )}
              {!searching && searchError && <li className="home-result-note home-result-err">{searchError}</li>}
              {!searching && !searchError && results.length === 0 && (
                <li className="home-result-note">无结果，试试拼音或更完整的名称</li>
              )}
              {results.map((city) => (
                <li key={city.id}>
                  <button type="button" className="home-result" onClick={() => void pickCity(city)}>
                    <MapPin size={13} />
                    <span>{city.name}</span>
                    <span className="home-result-sub">
                      {[city.admin1, city.country].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {notes.length > 0 && <p className="home-notes">{notes.join(' · ')}</p>}

      {/* SECTION: home-main */}
      <div className="home-main">
        <section className="home-answer">
          {wowPending && clothes.length >= 3 && (
            <FirstOutfitWow
              clothes={clothes}
              weather={weather ?? PREVIEW_WEATHER}
              onDismiss={dismissWow}
              onAddMore={() => navigate('/wardrobe?new=1')}
            />
          )}
          <OutfitRecommend
            weather={weather ?? PREVIEW_WEATHER}
            clothes={clothes}
            profile={profile}
            hideReroll
            controlsRef={controlsRef}
            onStartKit={() => setKitOpen(true)}
          />
        </section>

        <aside className="home-side">
          {status === 'loading' && <p className="home-hint">正在获取天气…</p>}
          {status === 'error' && (
            <div className="home-error">
              <span>{errorMsg || '天气获取失败，请检查网络'}</span>
              <button type="button" onClick={() => void init()}>重试</button>
            </div>
          )}

          {advice && (
            <details className="home-why" open>
              <summary className="home-why-head">温度档参考</summary>
              <p className="home-why-note">
                按今天 {weather ? `${Math.round(weather.temperature)}℃` : '当前温度'} 所在温度档给的品类建议；具体穿哪件，以上方这套为准。
              </p>
              <ul className="home-why-list">
                <li><span>上装</span><b>{advice.top}</b></li>
                <li><span>下装</span><b>{advice.bottom}</b></li>
                <li><span>外套</span><b>{advice.outer}</b></li>
              </ul>
              {advice.tips.length > 0 && (
                <ul className="home-tips">
                  {advice.tips.map((tip) => (
                    <li key={tip}>
                      <Umbrella size={12} /> {tip}
                    </li>
                  ))}
                </ul>
              )}
              <p className="home-size">尺码提示：{advice.sizeHint}</p>
              {weather && (
                <p className="home-meta">
                  <span><Wind size={12} /> 风速 {weather.windSpeed} km/h</span>
                  <span><Droplets size={12} /> 湿度 {weather.humidity}%</span>
                  <span><Umbrella size={12} /> 降水 {weather.precipitation} mm</span>
                </p>
              )}
            </details>
          )}

          {/* SECTION: home-actions */}
          {dryToast && (
            <div className="home-toast" role="status">
              <span>{dryCopy.note}</span>
              <button
                type="button"
                onClick={() => {
                  setDryToast(false)
                  navigate('/wardrobe?new=1')
                }}
              >
                {dryCopy.action}
              </button>
            </div>
          )}

          <div className="home-actions">
            <button
              type="button"
              className={`home-cta${dryShake > 0 ? ' is-dry' : ''}`}
              key={dryShake}
              onClick={() => {
                if (controlsRef.current?.canReroll) {
                  controlsRef.current.reroll()
                  return
                }
                // 公式卡/凑不出第二套时不再空转：说清楚为什么，并给出下一步
                setDryCopy({
                  note:
                    controlsRef.current?.dryNote ??
                    '这套按今天温度算好的，就这一套。拍一件你自己的衣服，才能真的换。',
                  action: controlsRef.current?.dryAction ?? '去拍一件',
                })
                setDryShake((n) => n + 1)
                setDryToast(true)
                if (toastTimer.current) window.clearTimeout(toastTimer.current)
                toastTimer.current = window.setTimeout(() => setDryToast(false), 4200)
              }}
            >
              换一套
            </button>
            <button
              type="button"
              className="home-more"
              onClick={() => {
                // 打开抽屉时在事件里取最新微调状态（不在渲染期读 ref，避免 react(refs) 告警）
                setSheetAdjustment(controlsRef.current?.activeAdjustment ?? null)
                setSheetOpen(true)
              }}
              aria-label="更多操作"
            >
              <MoreHorizontal size={20} />
            </button>
          </div>
        </aside>
      </div>

      <StorageNotice />

      {kitOpen && <StarterKitWizard onClose={() => setKitOpen(false)} onDone={() => void finishKit()} />}

      <HomeActionSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        onCapture={() => {
          setSheetOpen(false)
          navigate('/wardrobe?new=1')
        }}
        onAdjust={(adj) => {
          setSheetAdjustment(adj)
          setSheetOpen(false)
          controlsRef.current?.adjust(adj)
        }}
        onCoach={() => {
          setSheetOpen(false)
          navigate('/coach')
        }}
        seasonChange={isSeasonChangeWeek()}
        activeAdjustment={sheetAdjustment}
      />
    </div>
  )
}
