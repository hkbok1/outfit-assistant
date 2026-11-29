/** IndexedDB 共享连接：衣橱衣物 + 身体档案 */

export const DB_NAME = 'outfit-assistant'
export const DB_VERSION = 2
export const CLOTHES_STORE = 'clothes'
export const PROFILE_STORE = 'profile'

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
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
