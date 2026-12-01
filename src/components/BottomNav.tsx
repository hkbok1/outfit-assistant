import { Compass, Home, Shirt, UserRound } from 'lucide-react'
import { NavLink } from 'react-router-dom'

// 内测阶段放开全部入口：首页 / 衣橱 / 我的为已开发功能；发现为占位页，其中达人、店铺、订单、购买尚未开发
const tabs = [
  { label: '首页', to: '/', icon: Home, end: true },
  { label: '衣橱', to: '/wardrobe', icon: Shirt, end: false },
  { label: '发现', to: '/discover', icon: Compass, end: false },
  { label: '我的', to: '/profile', icon: UserRound, end: false },
]

export default function BottomNav() {
  return (
    <nav className="border-t border-gray-200 bg-white">
      <div className="grid grid-cols-4">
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
