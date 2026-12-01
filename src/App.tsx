import { Navigate, Route, Routes } from 'react-router-dom'
import BottomNav from './components/BottomNav'
import HomePage from './pages/HomePage'
import WardrobePage from './pages/WardrobePage'
import DiscoverPage from './pages/DiscoverPage'
import ProfilePage from './pages/ProfilePage'
import ProductPage from './pages/ProductPage'

export default function App() {
  return (
    <div className="mx-auto flex h-dvh max-w-md flex-col bg-gray-50">
      <main className="flex-1 overflow-y-auto">
        <Routes>
          <Route index element={<HomePage />} />
          <Route path="wardrobe" element={<WardrobePage />} />
          <Route path="discover" element={<DiscoverPage />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="product/:productId" element={<ProductPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <BottomNav />
    </div>
  )
}
