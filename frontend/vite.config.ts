import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// During `npm run dev`, /api is proxied to a running backend (Node on :3000 by
// default, or the ASP.NET API — override with VITE_API_TARGET). The production
// build emits plain static assets that either backend serves from its web root.
const apiTarget = process.env.VITE_API_TARGET || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: 5173,
    proxy: {
      '/api': { target: apiTarget, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
