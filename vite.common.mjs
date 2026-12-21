import { readFileSync } from 'node:fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const packageJson = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export const topBanner = `/*!
* ${packageJson.name} v${packageJson.version}
* Copyright 2023-${new Date().getUTCFullYear()} darainfo;
* Licensed ${packageJson.license}
*/`;

export const MODULE_NAME = 'daracl.sqlparser';

/** 공통 asset 설정 */
export const createAssetFileNames = (isProd) => {
  return (assetInfo) => {
    if ((assetInfo.names ?? [assetInfo.name]).some((name) => name?.endsWith('.css'))) {
      return isProd ? `${MODULE_NAME}.min.[ext]` : `${MODULE_NAME}.[ext]`;
    }
    return 'assets/[name].[ext]';
  };
};

export const createCommonConfig = () => ({
  // Vite 기본값(none)이 Rollup 배너까지 제거하지 않도록 배포 라이선스를 보존한다.
  esbuild: { legalComments: 'inline' },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@t': path.resolve(__dirname, 'src/types'),
    },
    extensions: ['.js', '.ts'],
  },

  define: {
    APP_VERSION: JSON.stringify(packageJson.version),
  },

  preview: { host: '127.0.0.1' },

  server: {
    host: '127.0.0.1',
    port: 5181,
    open: '/example/index.html',
  },
});
