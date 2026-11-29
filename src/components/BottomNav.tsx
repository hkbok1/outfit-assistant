import { Home } from 'lucide-react'
import { NavLink } from 'react-router-dom'

// MVP 阶段只暴露「首页」；衣橱 / 发现 / 我的入口隐藏，路由与源码保留，后续版本开放
const tabs = [{ label: '首页', to: '/', icon: Home, end: true }]

export default function BottomNav() {
  return (
    <nav className="border-t border-gray-200 bg-white">
      <div className="grid grid-cols-1">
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
