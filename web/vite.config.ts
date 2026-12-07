import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The dev server listens on loopback only; /api is proxied to the local Studio server (also bound to 127.0.0.1 only).
export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    // /media: blob-store files (same origin as the app, like CloudFront in the cloud)
    proxy: Object.fromEntries(
      ['/api', '/media'].map((p) => [p, { target: `http://127.0.0.1:${process.env.KILOFRAME_PORT ?? 8787}`, changeOrigin: false }]),
    ),
  },
  build: { chunkSizeWarningLimit: 2500 },
});
