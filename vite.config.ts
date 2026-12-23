import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    base: './',
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        manifest: {
          id: '/',
          name: 'GEM Site Manager — إدارة ملاحظات الموقع',
          short_name: 'GEM الموقع',
          description: 'تطبيق ميداني دائم لتسجيل ملاحظات الموقع بالصوت والصور والمخطط والمزامنة السحابية',
          lang: 'ar',
          dir: 'rtl',
          theme_color: '#202733',
          background_color: '#f7f6f3',
          display: 'standalone',
          start_url: '/?mode=mobile',
          scope: '/',
          icons: [
            { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: '/pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          skipWaiting: true,
          clientsClaim: true,
          maximumFileSizeToCacheInBytes: 15 * 1024 * 1024,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,jpeg,jfif,webp,woff,woff2}'],
          globIgnores: [
            '**/assets/downloads/**',
            '**/assets/aistudio/*.pdf',
            '**/assets/aistudio/*.html',
            '**/assets/aistudio/*.md',
            '**/assets/aistudio/*.tsx',
            '**/assets/aistudio/*.json',
            '**/assets/aistudio/1_*.png',
            '**/assets/aistudio/3af9a1c2*.jpg',
            '**/assets/aistudio/Capture_*.PNG',
            '**/assets/aistudio/WhatsApp_Image_*.jpeg',
            '**/assets/aistudio/____________*.png',
            '**/assets/aistudio/Paste_*',
            '**/assets/aistudio/tt_*.PNG',
          ],
          navigateFallbackDenylist: [/^\/api\//, /^\/__/, /^\/assets\/downloads\//],
          runtimeCaching: [
            {
              urlPattern: ({ url }) =>
                url.pathname.startsWith('/api/') ||
                url.pathname.startsWith('/__/') ||
                url.pathname.startsWith('/assets/downloads/'),
              handler: 'NetworkOnly',
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: { maxEntries: 10, maxAgeSeconds: 60 * 60 * 24 * 365 },
                cacheableResponse: { statuses: [0, 200] },
              },
            },
          ],
        },
        devOptions: { enabled: false },
      }),
    ],
    resolve: {
      alias: { '@': path.resolve('.') },
      dedupe: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime'],
    },
    optimizeDeps: {
      include: [
        'react',
        'react-dom',
        'react-dom/client',
        'react/jsx-runtime',
        'react/jsx-dev-runtime',
        'lucide-react',
        'qrcode',
        'exceljs',
        'docx',
        'jspdf',
        'jszip',
        'html-to-image',
        'firebase/app',
        'firebase/auth',
        'firebase/firestore',
        'firebase/storage',
        'workbox-window',
      ],
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id: string) {
            if (!id.includes('node_modules')) return undefined;
            if (id.includes('/react/') || id.includes('/react-dom/') || id.includes('scheduler')) return 'vendor-react';
            if (id.includes('exceljs')) return 'vendor-excel';
            if (id.includes('jszip')) return 'vendor-zip';
            if (id.includes('/docx/')) return 'vendor-docx';
            if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('html-to-image') || id.includes('qrcode')) return 'vendor-pdf';
            if (id.includes('firebase')) return 'vendor-firebase';
            if (id.includes('lucide-react')) return 'vendor-icons';
            return undefined;
          },
        },
      },
    },
    server: { hmr: false },
  };
});
