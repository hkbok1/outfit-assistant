import { useEffect, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { colorLabel } from '../../lib/tagging'
import { localDateKey } from '../../lib/coach-store'
import { countRecentLookbook, listLookbook, type LookbookEntry } from '../../lib/lookbook-store'
import { MIN_FEEDBACK_FOR_PREF, listPreferences } from '../../lib/preference-store'
import type { WardrobeRecord } from '../../lib/wardrobe-store'
import { WardrobeImage } from '../outfit/outfit-common'

interface MemoryCardProps {
  clothes: WardrobeRecord[]
}

/** 从有反馈的日期往回数连续天数；今天还没记就从昨天开始数，不让断签感太强 */
function streakDays(entries: LookbookEntry[]): number {
  const days = new Set(entries.map((e) => e.date))
  if (days.size === 0) return 0
  const cursor = new Date()
  if (!days.has(localDateKey(cursor))) cursor.setDate(cursor.getDate() - 1)
  let streak = 0
  while (days.has(localDateKey(cursor))) {
    streak += 1
    cursor.setDate(cursor.getDate() - 1)
  }
  return streak
}

/**
 * 「它记住的你」：只展示能核对的事实——真实穿着次数、真实颜色统计、真实反馈条数，
 * 不编百分比、不编「被夸过」这类系统里没有的数据。
 */
export default function MemoryCard({ clothes }: MemoryCardProps) {
  const [entries, setEntries] = useState<LookbookEntry[] | null>(null)

  useEffect(() => {
    let alive = true
    void listLookbook()
      .then((rows) => {
        if (alive) setEntries(rows)
      })
      .catch(() => {
        if (alive) setEntries([])
      })
    return () => {
      alive = false
    }
  }, [clothes])

  const worn = clothes
    .filter((c) => c.wornCount > 0)
    .sort((a, b) => b.wornCount - a.wornCount || b.createdAt - a.createdAt)
  const colorCounts = new Map<string, number>()
  for (const c of worn) {
    colorCounts.set(c.color, (colorCounts.get(c.color) ?? 0) + c.wornCount)
  }
  const topColors = [...colorCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3)
  const prefs = listPreferences().filter((p) => p.kind !== 'rejected')
  const list = entries ?? []
  const feedbackCount = list.length
  const rejectedCount = list.filter((e) => !e.worn).length
  const streak = streakDays(list)

  return (
    <section className="space-y-3 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
      <div className="flex items-center gap-1.5">
        <Sparkles size={15} className="text-violet-500" />
        <h2 className="text-sm font-semibold text-gray-800">它记住的你</h2>
        <span className="ml-auto text-[11px] text-gray-400">来自你点过的穿了 / 没穿</span>
      </div>

      {entries === null ? (
        <p className="text-xs text-gray-400">正在读取你的记录…</p>
      ) : worn.length === 0 && feedbackCount === 0 && prefs.length === 0 ? (
        <p className="text-xs leading-relaxed text-gray-500">
          还没有记录。在首页给今日搭配点「穿了」或「没穿」，这里会慢慢记住你常穿哪件、爱穿什么颜色、哪套不用再推。
        </p>
      ) : (
        <>
          {worn.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs text-gray-400">你常穿的单品</p>
              <div className="flex flex-wrap gap-2">
                {worn.slice(0, 3).map((c) => (
                  <div key={c.id} className="flex items-center gap-2 rounded-xl border border-gray-100 bg-gray-50 p-1.5 pr-2.5">
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-white">
                      <WardrobeImage blob={c.imageBlob} alt={c.name} />
                    </div>
                    <div className="min-w-0">
                      <p className="max-w-[8.5em] truncate text-xs text-gray-700">{c.name}</p>
                      <p className="text-[11px] text-emerald-600">穿过 {c.wornCount} 次</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {topColors.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-gray-400">常穿颜色</span>
              {topColors.map(([color, count]) => (
                <span key={color} className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-600">
                  {colorLabel(color)} ×{count}
                </span>
              ))}
            </div>
          )}

          <div className="space-y-1">
            <p className="text-xs text-gray-400">学到的风格偏好</p>
            {prefs.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {prefs.slice(0, 4).map((p) => (
                  <span key={p.id} className="rounded-full bg-violet-50 px-2 py-0.5 text-[11px] text-violet-600">
                    {p.label}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-gray-400">
                {feedbackCount < MIN_FEEDBACK_FOR_PREF
                  ? `已记录 ${feedbackCount} / ${MIN_FEEDBACK_FOR_PREF} 次反馈，满 ${MIN_FEEDBACK_FOR_PREF} 次后开始总结你的风格偏好。`
                  : `已记录 ${feedbackCount} 次反馈，还没总结出稳定的风格偏好，再多点几次「穿了」。`}
              </p>
            )}
          </div>

          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400">
            {streak > 0 && <span>连续记录 {streak} 天</span>}
            <span>近 7 天记录 {countRecentLookbook(list)} 套</span>
            {rejectedCount > 0 && <span>已记住不推 {rejectedCount} 套</span>}
          </p>
        </>
      )}
    </section>
  )
}