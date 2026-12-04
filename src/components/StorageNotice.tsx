import { useEffect, useState } from 'react'

const NOTICE_KEY = 'outfit-data-notice-v1'

function readNoticeSeen(): boolean {
  try {
    return localStorage.getItem(NOTICE_KEY) === '1'
  } catch {
    return false
  }
}

async function probeStorage(): Promise<boolean> {
  try {
    localStorage.setItem('__outfit_probe', '1')
    localStorage.removeItem('__outfit_probe')
  } catch {
    return false
  }
  if (typeof indexedDB === 'undefined') return false
  return new Promise((resolve) => {
    let settled = false
    const done = (ok: boolean) => {
      if (settled) return
      settled = true
      resolve(ok)
    }
    const timer = window.setTimeout(() => done(false), 3000)
    try {
      const request = indexedDB.open('__outfit_storage_probe', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('probe')
      }
      request.onerror = () => {
        window.clearTimeout(timer)
        done(false)
      }
      request.onsuccess = () => {
        const db = request.result
        try {
          const tx = db.transaction('probe', 'readwrite')
          tx.objectStore('probe').put('ok', 'k')
          tx.oncomplete = () => {
            window.clearTimeout(timer)
            db.close()
            indexedDB.deleteDatabase('__outfit_storage_probe')
            done(true)
          }
          tx.onerror = () => {
            window.clearTimeout(timer)
            db.close()
            done(false)
          }
        } catch {
          window.clearTimeout(timer)
          db.close()
          done(false)
        }
      }
    } catch {
      window.clearTimeout(timer)
      done(false)
    }
  })
}

export default function StorageNotice() {
  const [storageOk, setStorageOk] = useState(true)
  const [showNotice, setShowNotice] = useState(() => !readNoticeSeen())

  useEffect(() => {
    let active = true
    void probeStorage().then((ok) => {
      if (active) setStorageOk(ok)
    })
    return () => {
      active = false
    }
  }, [])

  function dismiss() {
    setShowNotice(false)
    try {
      localStorage.setItem(NOTICE_KEY, '1')
    } catch {
      // 存储不可用时本次关闭即可；下次仍会提示
    }
  }

  return (
    <div className="space-y-2">
      {!storageOk && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
          当前浏览模式不保存数据
        </div>
      )}
      {showNotice && (
        <div className="flex items-start gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-3 py-2 text-xs text-indigo-700">
          <p className="flex-1">
            你的衣橱数据保存在这台设备上，换设备前请用导出备份带走
          </p>
          <button type="button" onClick={dismiss} className="shrink-0 underline">
            知道了
          </button>
        </div>
      )}
    </div>
  )
}
