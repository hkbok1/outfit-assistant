import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import BottomNav from './components/BottomNav'
import HomePage from './pages/HomePage'

// 分具体页面按需加载：首屏只带首页依赖，4G 下少下载一大段、少解析一大段
const WardrobePage = lazy(() => import('./pages/WardrobePage'))
const ProfilePage = lazy(() => import('./pages/ProfilePage'))
const CoachPage = lazy(() => import('./pages/CoachPage'))
const LookbookPage = lazy(() => import('./pages/LookbookPage'))

/** 分包加载占位：用骨架占住版面，切页时不闪白 */
function PageSkeleton() {
  return (
    <div className="mx-auto w-full max-w-md space-y-3 p-4" aria-busy="true" aria-label="页面加载中">
      <div className="skeleton h-6 w-28 rounded-lg" />
      <div className="skeleton h-44 w-full rounded-2xl" />
      <div className="skeleton h-20 w-full rounded-2xl" />
    </div>
  )
}

export default function App() {
  const { pathname } = useLocation()
  // 首页与教练页桌面用宽版（首页两栏 / 教练页卡片两列）；其余页面保持窄栏，避免筛选条与表单被拉宽
  const wide = pathname === '/' || pathname === '/coach'
  return (
    <div
      className={
        wide
          ? 'mx-auto flex h-dvh w-full max-w-md flex-col bg-gray-50 lg:max-w-6xl'
          : 'mx-auto flex h-dvh w-full max-w-md flex-col bg-gray-50'
      }
    >
      <main className="flex-1 overflow-y-auto">
        <Suspense fallback={<PageSkeleton />}>
          <Routes>
            <Route index element={<HomePage />} />
            <Route path="wardrobe" element={<WardrobePage />} />
            <Route path="coach" element={<CoachPage />} />
            <Route path="coach/lookbook" element={<LookbookPage />} />
            {/* 发现为占位功能：入口已隐藏；直访 /discover 重定向首页，页面组件保留在 src/pages/DiscoverPage.tsx */}
            <Route path="discover" element={<Navigate to="/" replace />} />
            <Route path="profile" element={<ProfilePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </main>
      <BottomNav />
    </div>
  )
}
