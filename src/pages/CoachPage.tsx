import { Link } from 'react-router-dom'
import { ArrowLeft, BookOpen, Palette, ShoppingBag, Snowflake } from 'lucide-react'

export default function CoachPage() {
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

      <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
          <Palette size={16} className="text-rose-500" /> 色彩诊断
        </h2>
        <p className="text-xs text-gray-400">色板本地渲染，AI 诊断稍后接入</p>
      </section>
      <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
          <ShoppingBag size={16} className="text-amber-500" /> 购物顾问
        </h2>
        <p className="text-xs text-gray-400">缺口收益先算，AI 理由稍后接入</p>
      </section>
      <section className="space-y-2 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-gray-800">
          <Snowflake size={16} className="text-sky-500" /> 换季复盘
        </h2>
        <p className="text-xs text-gray-400">换季首周入口，稍后接入</p>
      </section>
    </div>
  )
}
