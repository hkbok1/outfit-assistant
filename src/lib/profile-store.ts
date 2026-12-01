import type { BodyProfile } from '../types/models'
import { openDb, PROFILE_STORE } from './db'

const PROFILE_ID = 'me'
/** 档案读取超时：超时按无档案处理，不阻断天气与推荐 */
const PROFILE_TIMEOUT_MS = 3000

type ProfileRecord = BodyProfile & { id: string }

/** Promise 竞速超时：到点返回兜底值，避免 IndexedDB 不回调造成挂起 */
function withTimeout<T>(p: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: number | undefined
  const timeout = new Promise<T>((resolve) => {
    timer = window.setTimeout(() => resolve(fallback), ms)
  })
  return Promise.race([p, timeout]).finally(() => {
    if (timer !== undefined) window.clearTimeout(timer)
  })
}

/** 读取身体档案；未填写或读取超时返回 null */
export async function getProfile(): Promise<BodyProfile | null> {
  try {
    const db = await withTimeout(openDb(), PROFILE_TIMEOUT_MS, null)
    if (!db) return null
    const recordP = new Promise<ProfileRecord | undefined>((resolve, reject) => {
      const request = db
        .transaction(PROFILE_STORE, 'readonly')
        .objectStore(PROFILE_STORE)
        .get(PROFILE_ID)
      request.onsuccess = () => resolve(request.result as ProfileRecord | undefined)
      request.onerror = () => reject(request.error)
    })
    const record = await withTimeout(recordP, PROFILE_TIMEOUT_MS, undefined)
    if (!record) return null
    const { id: _id, ...profile } = record
    return profile
  } catch {
    return null
  }
}

/** 保存身体档案（单条覆盖） */
export async function saveProfile(profile: BodyProfile): Promise<void> {
  const db = await openDb()
  const record: ProfileRecord = { ...profile, id: PROFILE_ID }
  return new Promise((resolve, reject) => {
    const request = db.transaction(PROFILE_STORE, 'readwrite').objectStore(PROFILE_STORE).put(record)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}
