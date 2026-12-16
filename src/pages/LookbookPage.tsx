import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Check, X } from 'lucide-react'
import { listLookbook, type LookbookEntry } from '../lib/lookbook-store'

export default function LookbookPage() {
  const [entries, setEntries] = useState<LookbookEntry[]>([])
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    void listLookbook()
      .then((rows) => {
        if (active) setEntries(rows)
      })
      .catch(() => {
        if (active) setError('lookbook 读取失败')
      })
    return () => {
      active = false
    }
  }, [])

  return (
    <div className="space-y-3 px-4 pb-20 pt-4">
      <header className="flex items-center gap-2">
        <Link to="/coach" aria-label="返回 AI 教练" className="text-gray-400">
          <ArrowLeft size={18} />
        </Link>
        <div>
          <h1 className="text-lg font-semibold text-gray-800">穿搭 lookbook</h1>
          <p className="text-xs text-gray-400">每天点过「穿了/没穿」的方案都在这里</p>
        </div>
      </header>

      {error && <p className="text-xs text-amber-600">{error}</p>}
      {entries.length === 0 && !error && (
        <p className="rounded-xl bg-gray-50 px-3 py-6 text-center text-sm text-gray-400">
          还没有记录，去首页给今日方案点「穿了」或「没穿」
        </p>
      )}
      <div className="space-y-2">
        {entries.map((entry) => (
          <article key={entry.id} className="rounded-xl border border-gray-100 bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-gray-400">{entry.date}</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] ${
                  entry.worn ? 'bg-emerald-50 text-emerald-600' : 'bg-orange-50 text-orange-600'
                }`}
              >
                {entry.worn ? <Check size={11} /> : <X size={11} />}
                {entry.worn ? '穿了' : '没穿'}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-gray-600">{entry.outfitLabel}</p>
            <p className={`mt-1 text-[11px] ${entry.worn ? 'text-emerald-600' : 'text-orange-500'}`}>
              {entry.worn
                ? `已记下：这 ${entry.itemIds.length} 件各 +1 次穿着，近 7 天少推`
                : '已记下：没穿的这套已拉黑，不会再出现在推荐里'}
            </p>
          </article>
        ))}
      </div>
    </div>
  )
}
