import { Navigate, Route, Routes } from 'react-router-dom'
import BottomNav from './components/BottomNav'
import HomePage from './pages/HomePage'
import WardrobePage from './pages/WardrobePage'
import ProfilePage from './pages/ProfilePage'
import CoachPage from './pages/CoachPage'
import LookbookPage from './pages/LookbookPage'

export default function App() {
  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col bg-gray-50">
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
