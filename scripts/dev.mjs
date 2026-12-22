import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = join(rootDir, 'apps', 'api');
const srcDir = join(apiDir, 'src');
const distEntry = join(apiDir, 'dist', 'main.js');
const tsconfigBuild = join(apiDir, 'tsconfig.build.json');
const tscJs = join(apiDir, 'node_modules', 'typescript', 'bin', 'tsc');

function newestSourceMtimeMs(dir) {
  let newest = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name);
    if (entry.isDirectory()) {
      newest = Math.max(newest, newestSourceMtimeMs(fullPath));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.spec.ts')) {
      newest = Math.max(newest, statSync(fullPath).mtimeMs);
    }
  }
  return newest;
}

const needsBuild =
  !existsSync(distEntry) || newestSourceMtimeMs(srcDir) > statSync(distEntry).mtimeMs;

if (needsBuild) {
  execFileSync(process.execPath, [tscJs, '-p', tsconfigBuild], {
    cwd: apiDir,
    stdio: 'inherit',
  });
}

process.env.NODE_ENV = 'development';
await import(pathToFileURL(distEntry).href);
