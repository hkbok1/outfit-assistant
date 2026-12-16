import { Home, Shirt, UserRound } from 'lucide-react'
import { NavLink } from 'react-router-dom'

// 内测导航：首页 / 衣橱 / 我的；发现为占位功能，入口隐藏（页面组件保留，直访重定向首页）
const tabs = [
  { label: '首页', to: '/', icon: Home, end: true },
  { label: '衣橱', to: '/wardrobe', icon: Shirt, end: false },
  { label: '我的', to: '/profile', icon: UserRound, end: false },
]

export default function BottomNav() {
  return (
    <nav className="border-t border-gray-200 bg-white">
      {/* 桌面宽屏下导航按 448 居中收拢，避免三个 tab 被拉成 1440 宽 */}
      <div className="mx-auto grid w-full max-w-md grid-cols-3">
        {tabs.map(({ label, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `flex flex-col items-center gap-1 py-2 text-xs transition-colors ${
                isActive ? 'text-indigo-600' : 'text-gray-400'
              }`
            }
          >
            <Icon size={22} />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  )
}
