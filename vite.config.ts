import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const PDFJS_WASM_FILES = [
  'jbig2.wasm',
  'jbig2_nowasm_fallback.js',
  'openjpeg.wasm',
  'openjpeg_nowasm_fallback.js',
  'qcms_bg.wasm',
];

/**
 * Serves and copies pdfjs-dist WASM image decoders (JBIG2, OpenJPEG, QCMS)
 * required for rendering scanned Hong Kong Companies Registry PDFs in the browser.
 */
function pdfjsWasmPlugin(): Plugin {
  const srcDir = path.resolve(__dirname, 'node_modules/pdfjs-dist/wasm');
  const distWasmDir = path.resolve(__dirname, 'dist/pdfjs-wasm');

  return {
    name: 'pdfjs-wasm-assets',
    configureServer(server) {
      server.middlewares.use('/pdfjs-wasm', (req, res, next) => {
        const cleanName = path.basename((req.url || '').split('?')[0]);
        if (!PDFJS_WASM_FILES.includes(cleanName)) {
          next();
          return;
        }
        const filePath = path.join(srcDir, cleanName);
        if (!fs.existsSync(filePath)) {
          next();
          return;
        }
        res.setHeader(
          'Content-Type',
          cleanName.endsWith('.wasm') ? 'application/wasm' : 'application/javascript'
        );
        fs.createReadStream(filePath).pipe(res);
      });
    },
    closeBundle() {
      fs.mkdirSync(distWasmDir, { recursive: true });
      for (const file of PDFJS_WASM_FILES) {
        const src = path.join(srcDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, path.join(distWasmDir, file));
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), pdfjsWasmPlugin()],
  // Relative base ensures the app works both locally and on GitHub Pages (/aml/)
  base: './',
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
