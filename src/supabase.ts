import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const isConfigured = Boolean(url && key)

// The placeholders only keep the module loadable; App.vue stops before using them.
/**
 * Holds token refreshes until the device is online. If one fails, the auth
 * library reuses the failure for a minute, which would delay queued edits long
 * after the connection is back.
 */
const patientFetch: typeof fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input)
  if (!navigator.onLine && address.includes('grant_type=refresh_token')) {
    await new Promise((resolve) => window.addEventListener('online', resolve, { once: true }))
  }
  return fetch(input, init)
}

export const AUTH_STORAGE_KEY = 'shopping-auth'
export const supabase = createClient(url || 'http://localhost', key || 'missing', {
  auth: { storageKey: AUTH_STORAGE_KEY },
  global: { fetch: patientFetch },
})
