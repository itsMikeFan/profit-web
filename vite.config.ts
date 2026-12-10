import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  // Shown in Settings: the build date, like Android's version name.
  define: { __APP_VERSION__: JSON.stringify(new Date().toISOString().slice(0, 10)) },
  plugins: [
    preact(),
    VitePWA({
      registerType: 'prompt',
      includeAssets: ['icons/*.png', 'icons/icon.svg', 'seed/*.json'],
      manifest: {
        name: 'ProFit', short_name: 'ProFit', description: 'Training log for your plan, offline.',
        display: 'standalone', start_url: '/today', scope: '/', background_color: '#0F1115', theme_color: '#0F1115',
        icons: [{ src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' }, { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,json,woff2}'],
        navigateFallback: '/index.html',
        runtimeCaching: [{
          // Exercise photos: cached after the first view so they show offline.
          urlPattern: /^https:\/\/raw\.githubusercontent\.com\/yuhonas\/free-exercise-db\//,
          handler: 'CacheFirst',
          options: { cacheName: 'exercise-photos', expiration: { maxEntries: 400 }, cacheableResponse: { statuses: [0, 200] } },
        }],
      },
    }),
  ],
})
