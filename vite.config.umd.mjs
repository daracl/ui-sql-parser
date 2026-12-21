import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';
import { createAssetFileNames, createCommonConfig, MODULE_NAME, topBanner } from './vite.common.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// UMD 번들: script 태그 하나로 쓴다(window.Daracl.sqlParser)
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
        entry: path.resolve(__dirname, 'src/index.umd.ts'),
        name: 'Daracl',
        formats: ['umd'],
        fileName: () => (isProd ? `${MODULE_NAME}.min.umd.js` : `${MODULE_NAME}.umd.js`),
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
