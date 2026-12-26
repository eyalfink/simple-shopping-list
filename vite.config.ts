import vue from '@vitejs/plugin-vue'
import { copyFileSync, mkdirSync } from 'node:fs'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

/**
 * Supabase Auth sends users to <site>/oauth/consent to approve an AI agent.
 * GitHub Pages has no rewrites, so that address needs a file of its own.
 */
function consentPage(): Plugin {
  return {
    name: 'consent-page',
    apply: 'build',
    closeBundle() {
      mkdirSync('dist/oauth', { recursive: true })
      copyFileSync('dist/index.html', 'dist/oauth/consent.html')
    },
  }
}

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [
    vue(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icon.svg'],
      workbox: { globPatterns: ['**/*.{js,css,html,svg,png,woff2}'] },
      manifest: {
        name: 'רשימת קניות',
        short_name: 'קניות',
        lang: 'he',
        dir: 'rtl',
        display: 'standalone',
        background_color: '#f3f5f1',
        theme_color: '#14532d',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
    consentPage(),
  ],
})
