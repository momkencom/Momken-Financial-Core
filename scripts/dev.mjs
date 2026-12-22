import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const apiDir = join(rootDir, 'apps', 'api');
const webDir = join(rootDir, 'apps', 'web');
const srcDir = join(apiDir, 'src');
const distEntry = join(apiDir, 'dist', 'main.js');
const tsconfigBuild = join(apiDir, 'tsconfig.build.json');
const tscJs = join(apiDir, 'node_modules', 'typescript', 'bin', 'tsc');
const nextJs = join(webDir, 'node_modules', 'next', 'dist', 'bin', 'next');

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

const webPort = process.env.PORT && process.env.PORT !== '3001' ? process.env.PORT : '3000';
const apiPort = process.env.API_PORT || '3001';

const children = [];
let shuttingDown = false;

function stopChildren(signal = 'SIGTERM') {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null && !child.killed) {
      try {
        process.kill(-child.pid, signal);
      } catch {
        try {
          child.kill(signal);
        } catch {
          // already exited
        }
      }
    }
  }
  setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            // already exited
          }
        }
      }
    }
  }, 4000).unref();
}

function startService(name, args, cwd, env) {
  const child = spawn(process.execPath, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: 'inherit',
    detached: true,
  });

  children.push(child);

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      console.error(`[dev] ${name} exited unexpectedly (code=${code ?? 'null'}, signal=${signal ?? 'none'})`);
      stopChildren('SIGTERM');
      process.exitCode = typeof code === 'number' && code !== 0 ? code : 1;
    }
  });

  return child;
}

process.on('SIGINT', () => {
  stopChildren('SIGTERM');
});
process.on('SIGTERM', () => {
  stopChildren('SIGTERM');
});
process.on('exit', () => {
  if (!shuttingDown) {
    stopChildren('SIGTERM');
  }
});

startService('api', [distEntry], apiDir, {
  NODE_ENV: 'development',
  PORT: apiPort,
  API_PORT: apiPort,
});

startService('web', [nextJs, 'dev', '-p', webPort, '-H', '0.0.0.0'], webDir, {
  NODE_ENV: 'development',
  PORT: webPort,
  API_PORT: apiPort,
});
