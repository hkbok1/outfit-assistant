import type { BodyProfile } from '../types/models'
import { openDb, PROFILE_STORE } from './db'

const PROFILE_ID = 'me'

type ProfileRecord = BodyProfile & { id: string }

/** 读取身体档案；未填写返回 null */
export async function getProfile(): Promise<BodyProfile | null> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = db.transaction(PROFILE_STORE, 'readonly').objectStore(PROFILE_STORE).get(PROFILE_ID)
    request.onsuccess = () => {
      const record = request.result as ProfileRecord | undefined
      if (!record) return resolve(null)
      const { id: _id, ...profile } = record
      resolve(profile)
    }
    request.onerror = () => reject(request.error)
  })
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
