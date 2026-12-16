import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import BottomNav from './components/BottomNav'
import HomePage from './pages/HomePage'
import WardrobePage from './pages/WardrobePage'
import ProfilePage from './pages/ProfilePage'
import CoachPage from './pages/CoachPage'
import LookbookPage from './pages/LookbookPage'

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
      </main>
      <BottomNav />
    </div>
  )
}
