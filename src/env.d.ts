/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string
  /** "true" replaces the Google button with an email and password form, for local development. */
  readonly VITE_PASSWORD_LOGIN?: string
}
