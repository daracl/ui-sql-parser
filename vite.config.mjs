import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { createAssetFileNames, createCommonConfig, topBanner } from './vite.common.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ES / CJS 번들. 런타임 의존성이 없다
export default defineConfig(({ mode }) => {
  const isProd = mode === 'production';

  return {
    ...createCommonConfig(isProd),

    build: {
      outDir: 'dist',
      emptyOutDir: false,
      sourcemap: true,
      reportCompressedSize: false,
      copyPublicDir: false,
      minify: isProd ? 'esbuild' : false,

      lib: {
        entry: path.resolve(__dirname, 'src/index.ts'),
        name: 'Daracl',
        formats: ['es', 'cjs'],
        fileName: (format) => {
          if (format === 'es') return isProd ? 'index.min.js' : 'index.js';
          return isProd ? 'index.min.cjs' : 'index.cjs';
        },
      },
      rollupOptions: {
        output: {
          banner: topBanner,
          extend: true,
          assetFileNames: createAssetFileNames(isProd),
        },
      },
    },
  };
});
