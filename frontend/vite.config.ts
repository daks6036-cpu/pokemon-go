import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script',
      devOptions: {
        enabled: false
      },
      workbox: {
        globPatterns: ['**/*'],
        // 3D models (~86 MB) are loaded on demand by Three.js, precaching them
        // would make the service worker install unusably slow.
        globIgnores: ['models/**'],
        maximumFileSizeToCacheInBytes: 500000000
      },
      strategies: 'generateSW',
      includeAssets: ['**/*'],
      manifest: {
        name: 'Pokemon Go',
        short_name: 'PokeGo',
        description: 'Pokemon Go Clone PWA',
        theme_color: '#F0F3D1',
        icons: [
          {
            src: '/images/pokeball.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: 'images/pokeball.png',
            sizes: '512x512',
            type: 'image/png'
          }
        ]
      }
    })
  ],

  server: {
    port: 5173,
    host: '0.0.0.0',
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true
      },
      '/.well-known/mercure': {
        target: 'http://127.0.0.1:3000'
      }
    }
  }
});
