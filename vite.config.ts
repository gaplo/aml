import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative base ensures the app works both locally and on GitHub Pages (/aml/)
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
