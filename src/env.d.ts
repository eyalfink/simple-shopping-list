/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** "true" shows the Google button; the provider must be enabled in Supabase. */
  readonly VITE_GOOGLE_LOGIN?: string
}
