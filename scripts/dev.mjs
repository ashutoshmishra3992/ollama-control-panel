import { spawn } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';
const npmCmd = isWin ? 'npm.cmd' : 'npm';
const npxCmd = isWin ? 'npx.cmd' : 'npx';

function runStep(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd: root, stdio: 'inherit', shell: isWin });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with code ${code}`));
    });
    child.on('error', reject);
  });
}

async function waitForServer(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  console.log('[dev] Compiling Electron main & preload...');
  await runStep(npmCmd, ['run', 'build:electron']);

  console.log('[dev] Starting Vite dev server...');
  const vite = spawn(npxCmd, ['vite'], { cwd: root, stdio: 'inherit', shell: isWin });

  let electronProc = null;
  const cleanup = () => {
    if (electronProc && !electronProc.killed) electronProc.kill();
    if (vite && !vite.killed) vite.kill();
    process.exit(0);
  };
  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);

  await waitForServer('http://localhost:5173');

  console.log('[dev] Launching Electron...');
  electronProc = spawn(npxCmd, ['electron', '.'], {
    cwd: root,
    stdio: 'inherit',
    shell: isWin,
    env: { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5173' },
  });

  electronProc.on('exit', () => {
    cleanup();
  });
}

main().catch((err) => {
  console.error('[dev] Error:', err);
  process.exit(1);
});
