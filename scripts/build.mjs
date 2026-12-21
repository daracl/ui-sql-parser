import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// 배포 빌드: dist 를 비우고 ES/CJS, UMD(min / unmin), 선언 파일을 만든다(ui-grid 의 build.mjs 를 줄인 것)
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

function run(entry, args) {
  return new Promise((done, reject) => {
    const child = spawn(process.execPath, [require.resolve(entry), ...args], { cwd: root, stdio: 'inherit', shell: false });
    child.once('error', reject);
    child.once('exit', (code, signal) => (code === 0 ? done() : reject(new Error(`${entry}: ${code ?? signal}`))));
  });
}

rmSync(resolve(root, 'dist'), { recursive: true, force: true });

// 같은 CSS 파일을 쓰므로 차례로 빌드한다
for (const config of ['vite.config.mjs', 'vite.config.umd.mjs']) {
  for (const mode of ['production', 'development']) {
    await build({ root, configFile: resolve(root, config), mode, logLevel: 'warn' });
  }
}
await run('typescript/bin/tsc', ['-p', 'tsconfig-build.json', '--emitDeclarationOnly']);
await run('tsc-alias/dist/bin/index.js', ['-p', 'tsconfig-build.json']);
