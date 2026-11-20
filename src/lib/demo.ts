const DEMO_MODE_KEY = 'soma-smart-demo-mode'

export function isDemoModeAllowed(): boolean {
  if (typeof window === 'undefined') return false
  if (import.meta.env.PROD) return false
  if (!import.meta.env.DEV) return false
  const host = window.location.hostname
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]'
}

export function isDemoModeEnabled(): boolean {
  if (!isDemoModeAllowed()) return false
  try {
    return window.sessionStorage.getItem(DEMO_MODE_KEY) === '1'
  } catch {
    return false
  }
}

export function enableDemoMode(): boolean {
  if (!isDemoModeAllowed()) return false
  try {
    window.sessionStorage.setItem(DEMO_MODE_KEY, '1')
    return true
  } catch {
    return false
  }
}

export function disableDemoMode(): void {
  try {
    window.sessionStorage.removeItem(DEMO_MODE_KEY)
  } catch {
    // Ignore storage errors during cleanup.
  }
}
