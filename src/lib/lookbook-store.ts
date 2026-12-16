import { openDb, LOOKBOOK_STORE } from './db'

/** 一条“穿过吗”反馈；同时作为 lookbook 历史记录 */
export interface LookbookEntry {
  id: string
  /** 本地日期 YYYY-MM-DD */
  date: string
  /** 方案签名（槽位+名称），用于降权同款组合/两日去重 */
  outfitKey: string
  outfitLabel: string
  itemIds: string[]
  worn: boolean
  weatherBand: string
  sceneKey?: string | null
  createdAt: number
}

export type LookbookDraft = Omit<LookbookEntry, 'id' | 'createdAt'>

export async function addLookbookEntry(draft: LookbookDraft): Promise<LookbookEntry> {
  const entry: LookbookEntry = { ...draft, id: crypto.randomUUID(), createdAt: Date.now() }
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(LOOKBOOK_STORE, 'readwrite')
    tx.objectStore(LOOKBOOK_STORE).put(entry)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
  return entry
}

export async function listLookbook(): Promise<LookbookEntry[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = db.transaction(LOOKBOOK_STORE, 'readonly').objectStore(LOOKBOOK_STORE).getAll()
    request.onsuccess = () =>
      resolve((request.result as LookbookEntry[]).sort((a, b) => b.createdAt - a.createdAt))
    request.onerror = () => reject(request.error)
  })
}

export async function importLookbookEntry(entry: LookbookEntry): Promise<void> {
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(LOOKBOOK_STORE, 'readwrite')
    tx.objectStore(LOOKBOOK_STORE).put(entry)
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** 近 7 天 lookbook 已记录的套数（真实计数，用于分享卡 / 记忆卡） */
export function countRecentLookbook(entries: LookbookEntry[], days = 7): number {
  const since = Date.now() - days * 24 * 3600 * 1000
  return entries.filter((e) => e.createdAt >= since).length
}
