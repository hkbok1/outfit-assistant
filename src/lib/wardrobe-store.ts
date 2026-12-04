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
  /** 品牌参考：仅 AI 在 logo 清晰时填写；可空，未经核验 */
  brand?: string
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

/** 同款判定所用的身份字段（记录 / 草稿 / 确认行均可提供） */
export interface GarmentIdentity {
  category: ClothCategory
  color: string
  style: string
  name: string
}

/** 名称归一用于同款比对：trim 并剥离尾部纯数字 / 圈号序号（如「板鞋 2」「板鞋②」） */
export function normalizeGarmentName(name: string): string {
  return name
    .trim()
    .replace(/\s*\d+$/, '')
    .replace(/[①-⑳]$/, '')
    .trim()
}

/** 同款键：品类 + 颜色 + 风格 + 归一名称 */
export function garmentKey(g: GarmentIdentity): string {
  return [g.category, g.color, g.style, normalizeGarmentName(g.name)].join('|')
}

/** 判断两件是否为同款（同一次识别内去重与跨次保存前重复提醒共用同一口径） */
export function isSameGarment(a: GarmentIdentity, b: GarmentIdentity): boolean {
  return garmentKey(a) === garmentKey(b)
}

/** 在已有记录中查找与候选同款的一条；找不到返回 null */
export function findExistingSame(
  candidate: GarmentIdentity,
  existing: WardrobeRecord[],
): WardrobeRecord | null {
  return existing.find((r) => isSameGarment(r, candidate)) ?? null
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

/** 更新一件衣物的标签/名称，保留 id、图片、创建时间与穿着次数 */
export async function updateClothes(record: WardrobeRecord): Promise<WardrobeRecord> {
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
