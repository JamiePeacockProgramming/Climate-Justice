export interface StorageReadResult {
  value: string | null
  available: boolean
}

let storageWarningReported = false

function reportStorageFailure(error: unknown): void {
  if (storageWarningReported) return
  storageWarningReported = true
  console.warn('Browser storage is unavailable or full; persistent features will use their in-session fallback.', error)
}

export function readLocalStorage(key: string): StorageReadResult {
  if (typeof window === 'undefined') return { value: null, available: false }
  try {
    return { value: window.localStorage.getItem(key), available: true }
  } catch (error) {
    reportStorageFailure(error)
    return { value: null, available: false }
  }
}

export function writeLocalStorage(key: string, value: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch (error) {
    reportStorageFailure(error)
    return false
  }
}

export function removeLocalStorage(key: string): boolean {
  if (typeof window === 'undefined') return false
  try {
    window.localStorage.removeItem(key)
    return true
  } catch (error) {
    reportStorageFailure(error)
    return false
  }
}
