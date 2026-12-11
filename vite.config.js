import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Drei Einstiegsseiten: Startseite, Verwaltungsportal, Zustellportal
export default defineConfig({
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        index: resolve(__dirname, 'index.html'),
        admin: resolve(__dirname, 'admin/index.html'),
        zustellung: resolve(__dirname, 'zustellung/index.html'),
      },
    },
  },
});
