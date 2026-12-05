/** IndexedDB 共享连接：衣橱衣物 + 身体档案 */

export const DB_NAME = 'outfit-assistant'
export const DB_VERSION = 3
export const CLOTHES_STORE = 'clothes'
export const PROFILE_STORE = 'profile'
export const LOOKBOOK_STORE = 'lookbook'

export function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(CLOTHES_STORE)) {
        db.createObjectStore(CLOTHES_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(PROFILE_STORE)) {
        db.createObjectStore(PROFILE_STORE, { keyPath: 'id' })
      }
      if (!db.objectStoreNames.contains(LOOKBOOK_STORE)) {
        db.createObjectStore(LOOKBOOK_STORE, { keyPath: 'id' })
      }
    }
    request.onblocked = () => reject(new Error('数据库被其他标签页占用，请关闭后重试'))
    request.onsuccess = () => {
      const db = request.result
      db.onversionchange = () => db.close()
      resolve(db)
    }
    request.onerror = () => reject(request.error)
  })
}
