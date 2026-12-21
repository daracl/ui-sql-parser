// ESLint 설정: 공통 규칙은 @daracl/lint-config 에서 관리한다(ui-grid 와 같은 값).
import daracl from '@daracl/lint-config/eslint';
import globals from '@daracl/lint-config/globals';

export default daracl(
  {
    vue: false,
    html: false,
    autoImport: false,
    ignores: ['docs/**', 'example/**', '.tmp/**'],
    browser: ['src/**'],
    node: ['*.{js,mjs,cjs,ts,mts,cts}', 'scripts/**'],
    format: {
      quotes: 'single',
      commaDangle: 'always-multiline',
      arrowParens: true,
      quoteProps: 'as-needed',
    },
  },
  {
    files: ['src/**/*.ts'],
    rules: { 'no-console': 'warn' },
  },
  {
    files: ['test/**/*.{js,ts}'],
    languageOptions: { globals: { ...globals.jest, ...globals.node, ...globals.browser } },
    rules: { '@stylistic/max-statements-per-line': 'off' },
  },
);
