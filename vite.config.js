import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Drei Einstiegsseiten: Startseite, Verwaltungsportal, Zustellportal
export default defineConfig({
  // Für GitHub Pages wird VITE_BASE=/Postdienst/ gesetzt, für Firebase Hosting gilt '/'
  base: process.env.VITE_BASE || '/',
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
