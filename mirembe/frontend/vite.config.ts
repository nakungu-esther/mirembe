import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss()],
    resolve: { alias: { '@': path.resolve(import.meta.dirname, 'src') } },
    server: {
      port: 5173,
      // In development the API is reached through this proxy, so the browser sees one origin
      // and the HttpOnly refresh cookie works without cross-site settings.
      proxy: { '/api': { target: env.VITE_API_PROXY_TARGET || 'http://localhost:5000', changeOrigin: true } },
    },
  };
});
