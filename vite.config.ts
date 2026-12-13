import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base './' lets the same build work at a domain root (Cloudflare Pages)
// and in a subfolder (GitHub Pages).
export default defineConfig({
  base: './',
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/apple-touch-icon.png', 'icons/icon.svg'],
      manifest: {
        name: 'Корейский для жизни',
        short_name: 'Корейский',
        description: 'Корейский для жизни в Корее: ситуации, карточки, подготовка к TOPIK',
        lang: 'ru',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        theme_color: '#F3F5F8',
        background_color: '#F3F5F8',
        icons: [
          { src: 'icons/pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
        ]
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,json}'],
        // картинок и озвучки будут тысячи: в кэш они попадают по мере показа, а не при установке
        globIgnores: ['img/*.webp', 'audio/*.mp3'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/audio/') || url.pathname.includes('/img/'),
            handler: 'CacheFirst',
            options: { cacheName: 'media', expiration: { maxEntries: 6000 } }
          }
        ]
      }
    })
  ],
  test: { environment: 'node', setupFiles: ['tests/setup.ts'] }
})
