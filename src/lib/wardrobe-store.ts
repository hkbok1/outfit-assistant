import type { ClothCategory, FitResult, Season, SizeParsed } from '../types/models'
import { openDb, CLOTHES_STORE } from './db'

/** 衣橱衣物本地记录（对应 Prisma 的 ClothItem，图片以 Blob 存 IndexedDB） */
export interface WardrobeRecord {
  id: string
  name: string
  category: ClothCategory
  color: string
  style: string
  season: Season
  sizeLabel: string
  sizeParsed: SizeParsed | null
  note: string
  imageBlob: Blob
  labelBlob: Blob | null
  fit: FitResult | null
  wornCount: number
  createdAt: number
}

export type WardrobeDraft = Omit<WardrobeRecord, 'id' | 'createdAt' | 'wornCount' | 'fit'> & {
  fit?: FitResult | null
}

function getStore(db: IDBDatabase, mode: IDBTransactionMode): IDBObjectStore {
  return db.transaction(CLOTHES_STORE, mode).objectStore(CLOTHES_STORE)
}

/** 列出全部衣物，按上传时间倒序 */
export async function listClothes(): Promise<WardrobeRecord[]> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = getStore(db, 'readonly').getAll()
    request.onsuccess = () => {
      const rows = (request.result as WardrobeRecord[]).sort((a, b) => b.createdAt - a.createdAt)
      resolve(rows)
    }
    request.onerror = () => reject(request.error)
  })
}

/** 保存一件衣物，返回带 id 和时间戳的完整记录 */
export async function saveClothes(draft: WardrobeDraft): Promise<WardrobeRecord> {
  const record: WardrobeRecord = {
    ...draft,
    fit: draft.fit ?? null,
    id: crypto.randomUUID(),
    wornCount: 0,
    createdAt: Date.now(),
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = getStore(db, 'readwrite').put(record)
    request.onsuccess = () => resolve(record)
    request.onerror = () => reject(request.error)
  })
}

/** 删除一件衣物 */
export async function removeClothes(id: string): Promise<void> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = getStore(db, 'readwrite').delete(id)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}
