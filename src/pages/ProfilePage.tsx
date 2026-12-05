import { useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router-dom'
import { Download, Upload } from 'lucide-react'
import BodyProfileForm from '../components/profile/BodyProfileForm'
import {
  buildBackup,
  backupFileName,
  parseBackup,
  importBackup,
  BACKUP_SIZE_WARN_BYTES,
  type ImportSummary,
} from '../lib/backup'

export default function ProfilePage() {
  const [busy, setBusy] = useState<'idle' | 'export' | 'import'>('idle')
  const [summary, setSummary] = useState<ImportSummary | null>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const handleExport = async () => {
    setBusy('export')
    setError('')
    setSummary(null)
    try {
      const backup = await buildBackup()
      const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = backupFileName()
      document.body.appendChild(link)
      link.click()
      link.remove()
      URL.revokeObjectURL(url)
    } catch {
      setError('导出失败，请重试')
    } finally {
      setBusy('idle')
    }
  }

  const handleFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setError('')
    setSummary(null)

    if (file.size > BACKUP_SIZE_WARN_BYTES) {
      const mb = (file.size / 1024 / 1024).toFixed(1)
      const goOn = window.confirm(`文件较大（${mb}MB），建议在桌面浏览器导入或按季度分批。仍要继续吗？`)
      if (!goOn) return
    }

    let text: string
    try {
      text = await file.text()
    } catch {
      setError('无法读取该文件')
      return
    }

    let backup
    try {
      backup = parseBackup(text)
    } catch (err) {
      setError(err instanceof Error ? err.message : '备份文件无效')
      return
    }
    if (backup.clothes.length === 0) {
      setError('备份中没有可导入的衣物')
      return
    }

    const goOn = window.confirm(`将导入 ${backup.clothes.length} 件衣物；已有同款会自动跳过，不会覆盖或删除现有数据。确认导入？`)
    if (!goOn) return

    setBusy('import')
    try {
      const result = await importBackup(backup)
      setSummary(result)
    } catch {
      setError('导入失败，现有数据未受影响')
    } finally {
      setBusy('idle')
    }
  }

  return (
    <div className="flex h-full flex-col gap-3 py-4">
      <div className="px-4">
        <h1 className="text-lg font-semibold text-gray-800">我的</h1>
      </div>
      <BodyProfileForm />

      <Link
        to="/coach"
        className="mx-4 rounded-2xl border border-violet-100 bg-violet-50/60 px-4 py-3 text-sm text-violet-700"
      >
        AI 教练 · 色彩 / 购物 / 换季与 lookbook
      </Link>

      <section className="mx-4 space-y-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <div>
          <h2 className="text-sm font-semibold text-gray-800">数据备份</h2>
          <p className="mt-1 text-xs text-gray-400">导出衣橱与身体档案，换设备或清缓存后可导回；导入只新增，不覆盖现有数据。</p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void handleExport()}
            disabled={busy !== 'idle'}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-50 px-3 py-2.5 text-sm text-indigo-600 hover:bg-indigo-100 disabled:opacity-50"
          >
            <Download size={16} /> {busy === 'export' ? '导出中…' : '导出备份'}
          </button>
          <button
            onClick={() => fileRef.current?.click()}
            disabled={busy !== 'idle'}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-gray-200 px-3 py-2.5 text-sm text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            <Upload size={16} /> {busy === 'import' ? '导入中…' : '导入备份'}
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void handleFile(e)} />
        </div>

        {summary && (
          <p className="text-xs text-gray-600">
            导入完成：新增 {summary.added} 件、跳过同款 {summary.skipped} 件、失败 {summary.failed} 件（共 {summary.total} 件）。
          </p>
        )}
        {error && <p className="text-xs text-amber-600">{error}</p>}
      </section>

      <section className="mx-4 space-y-2 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm">
        <h2 className="text-sm font-semibold text-gray-800">隐私与数据</h2>
        <p className="text-xs leading-5 text-gray-500">
          衣橱数据仅保存在这台设备的 IndexedDB。换设备、清理浏览器或使用无痕模式会导致数据不可用，请先在「数据备份」导出 JSON。
        </p>
        <p className="text-xs leading-5 text-gray-500">
          识别衣物时，图片经本应用自有代理一次性转发给模型服务处理；本应用与代理不持久化原图。模型服务自身的处理与留存政策以其官方隐私条款为准，我们无法代表其作出承诺。
        </p>
        <p className="text-xs leading-5 text-gray-500">
          API Key 仅保存在代理服务端环境变量，不进入前端代码或网络响应。
        </p>
        <p className="text-xs leading-5 text-gray-500">
          删除数据：衣橱页「管理」可多选删除；导出备份：「数据备份」→「导出备份」。
        </p>
      </section>
    </div>
  )
}
