import {hashText} from './src/hash.ts'
import {picnicSet} from './src/picnic.ts'
import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// base './' lets the same build work at a domain root (Cloudflare Pages)
// and in a subfolder (GitHub Pages).
export default defineConfig({
  base: './',
  // Все материалы входят в офлайн-кэш. Изменение темы обновляет только её группу.
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'dependencies', test: /node_modules/ },
            { name: 'topics-01-06', test: /topics[/\\]0[1-6]-/ },
            { name: 'topics-07-12', test: /topics[/\\](0[7-9]|1[0-2])-/ },
            { name: 'topics-13-18', test: /topics[/\\]1[3-8]-/ },
            { name: 'topics-19-22', test: /topics[/\\](19|2[0-2])-/ }
          ]
        }
      }
    }
  },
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
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,json}', 'solo/*.mp3'],
        // Рисунки всех сцен и пикника доступны сразу, слова и значки загружаются по мере показа.
        globIgnores: [`img/!(scene-*|${picnicSet.map(hashText).join('|')}).webp`, 'audio/*.mp3'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/audio\/[a-f0-9]{14}(-me|-partner)?\.mp3$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'korean-course-v1', rangeRequests: true, cacheableResponse: { statuses: [200] } }
          },
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/img\/[^/]+\.webp$/.test(url.pathname),
            handler: 'CacheFirst',
            options: { cacheName: 'korean-media-v1', rangeRequests: true, cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 6000 } }
          }
        ]
      }
    })
  ],
  test: { environment: 'node', setupFiles: ['tests/setup.ts'] }
})
