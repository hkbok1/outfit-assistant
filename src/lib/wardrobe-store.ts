import type { ClothCategory, FitResult, Pattern, Season, SizeParsed } from '../types/models'
import { openDb, CLOTHES_STORE } from './db'

/** 衣橱衣物本地记录（对应 Prisma 的 ClothItem，图片以 Blob 存 IndexedDB） */
export interface WardrobeRecord {
  id: string
  name: string
  category: ClothCategory
  color: string
  style: string
  season: Season
  /** 花纹五档；旧记录缺值按 SOLID 兜底，不批量重标 */
  pattern?: Pattern
  /** 品牌参考：仅 AI 在 logo 清晰时填写；可空，未经核验 */
  brand?: string
  /** 场合：home/commute/sport/formal/general；home 即家居服 */
  occasion?: 'home' | 'commute' | 'sport' | 'formal' | 'general'
  /** 家居服标记；四场景禁入 */
  homeWear?: boolean
  sizeLabel: string
  sizeParsed: SizeParsed | null
  note: string
  imageBlob: Blob
  labelBlob: Blob | null
  fit: FitResult | null
  wornCount: number
  /** 被「没穿」反馈累计的次数；用于 scoreCloth 组合降权 */
  skippedCount?: number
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

/** 配额不足的定向文案：不静默失败 */
export const QUOTA_HINT = '设备空间不足，请先导出备份并清理旧图'

/** 入库前压到 512px JPEG；识别链路仍用原图，压缩失败回退原图 */
export async function compressImageBlob(blob: Blob, maxEdge = 512): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(blob)
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      bitmap.close()
      return blob
    }
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, width, height)
    ctx.drawImage(bitmap, 0, 0, width, height)
    bitmap.close()
    const compressed = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.82),
    )
    return compressed && compressed.size < blob.size ? compressed : blob
  } catch {
    return blob
  }
}

function isQuotaError(error: unknown): boolean {
  return (
    error instanceof DOMException &&
    (error.name === 'QuotaExceededError' || error.name === 'NS_ERROR_DOM_QUOTA_REACHED')
  )
}

/** 保存一件衣物，返回带 id 和时间戳的完整记录 */
export async function saveClothes(draft: WardrobeDraft): Promise<WardrobeRecord> {
  const imageBlob = await compressImageBlob(draft.imageBlob)
  const record: WardrobeRecord = {
    ...draft,
    imageBlob,
    fit: draft.fit ?? null,
    id: crypto.randomUUID(),
    wornCount: 0,
    skippedCount: 0,
    createdAt: Date.now(),
  }
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const request = getStore(db, 'readwrite').put(record)
    request.onsuccess = () => resolve(record)
    request.onerror = () => {
      reject(isQuotaError(request.error) ? new Error(QUOTA_HINT) : request.error)
    }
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

/** 穿了：wornCount +1；按 id 批量更新 */
export async function incrementWornCounts(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CLOTHES_STORE, 'readwrite')
    const store = tx.objectStore(CLOTHES_STORE)
    for (const id of ids) {
      const get = store.get(id)
      get.onsuccess = () => {
        const row = get.result as WardrobeRecord | undefined
        if (row) store.put({ ...row, wornCount: (row.wornCount ?? 0) + 1 })
      }
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** 没穿：skippedCount +1，供 scoreCloth 组合降权 */
export async function incrementSkippedCounts(ids: string[]): Promise<void> {
  if (ids.length === 0) return
  const db = await openDb()
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(CLOTHES_STORE, 'readwrite')
    const store = tx.objectStore(CLOTHES_STORE)
    for (const id of ids) {
      const get = store.get(id)
      get.onsuccess = () => {
        const row = get.result as WardrobeRecord | undefined
        if (row) store.put({ ...row, skippedCount: (row.skippedCount ?? 0) + 1 })
      }
    }
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
  })
}

/** 存量家居服回填一次：按名称关键词写 homeWear/occasion，不改其他字段 */
export async function backfillHomeWear(): Promise<void> {
  try {
    if (localStorage.getItem('outfit-homewear-backfill-v1') === '1') return
    const rows = await listClothes()
    for (const row of rows) {
      if (row.homeWear === undefined && !row.occasion) {
        const home = /睡衣|家居|睡裤|居家|loungewear/i.test(row.name)
        await updateClothes({ ...row, homeWear: home, occasion: home ? 'home' : 'general' })
      }
    }
    localStorage.setItem('outfit-homewear-backfill-v1', '1')
  } catch {
    // 回填失败不阻断列表
  }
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
