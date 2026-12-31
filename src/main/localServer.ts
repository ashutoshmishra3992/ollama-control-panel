import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { LocalServerState, LocalServerStatus } from '../shared/types';
import { store } from './store';

const MAX_LOG_LINES = 80;

type Listener = (status: LocalServerStatus) => void;

class LocalOllamaServerManager {
  private child: ChildProcess | null = null;
  private state: LocalServerState = 'stopped';
  private lastError: string | null = null;
  private logs: string[] = [];
  private listeners = new Set<Listener>();
  private operationInFlight = false;

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    const snap = this.getStatus();
    for (const listener of this.listeners) {
      listener(snap);
    }
  }

  private appendLog(chunk: string): void {
    const lines = chunk
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;
    this.logs.push(...lines);
    if (this.logs.length > MAX_LOG_LINES) {
      this.logs = this.logs.slice(-MAX_LOG_LINES);
    }
  }

  resolveBinaryPath(): string {
    const configured = store.getConfig().localOllama.binaryPath.trim();
    if (configured) return configured;

    if (process.platform === 'win32') {
      const localAppData = process.env.LOCALAPPDATA;
      if (localAppData) {
        const candidate = join(localAppData, 'Programs', 'Ollama', 'ollama.exe');
        if (existsSync(candidate)) return candidate;
      }
      return 'ollama.exe';
    }
    return 'ollama';
  }

  getStatus(): LocalServerStatus {
    return {
      state: this.state,
      pid: this.child?.pid ?? null,
      managedByApp: Boolean(this.child && !this.child.killed),
      resolvedBinaryPath: this.resolveBinaryPath(),
      lastError: this.lastError,
      recentLogs: [...this.logs],
      updatedAt: Date.now(),
    };
  }

  syncExternalHealth(online: boolean): void {
    if (this.operationInFlight) return;
    const nextState: LocalServerState = online ? 'running' : this.state === 'error' ? 'error' : 'stopped';
    if (nextState !== this.state) {
      this.state = nextState;
      if (online) this.lastError = null;
      this.emit();
    }
  }

  private async pingLocal(timeoutMs = 1500): Promise<boolean> {
    const localHost = store.getLocalHost();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`${localHost.url}/api/version`, { signal: controller.signal });
      return res.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  private runExec(cmd: string, args: string[]): Promise<{ ok: boolean; stdout: string; stderr: string }> {
    return new Promise((resolve) => {
      execFile(cmd, args, { windowsHide: true, timeout: 8000 }, (err, stdout, stderr) => {
        resolve({
          ok: !err,
          stdout: stdout || '',
          stderr: stderr || '',
        });
      });
    });
  }

  private async waitForHealth(timeoutMs = 15000): Promise<boolean> {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await this.pingLocal(1200)) return true;
      if (this.child && this.child.exitCode !== null) return false;
      await new Promise((r) => setTimeout(r, 400));
    }
    return false;
  }

  async start(): Promise<LocalServerStatus> {
    if (this.operationInFlight) return this.getStatus();
    this.operationInFlight = true;
    this.lastError = null;
    this.state = 'loading';
    this.emit();

    try {
      if (await this.pingLocal(1200)) {
        this.state = 'running';
        this.emit();
        return this.getStatus();
      }

      const bin = this.resolveBinaryPath();
      const { envOverrides } = store.getConfig().localOllama;
      const env: NodeJS.ProcessEnv = { ...process.env };
      if (envOverrides.OLLAMA_HOST.trim()) env.OLLAMA_HOST = envOverrides.OLLAMA_HOST.trim();
      if (envOverrides.OLLAMA_MODELS.trim()) env.OLLAMA_MODELS = envOverrides.OLLAMA_MODELS.trim();
      if (envOverrides.OLLAMA_KEEP_ALIVE.trim()) {
        env.OLLAMA_KEEP_ALIVE = envOverrides.OLLAMA_KEEP_ALIVE.trim();
      }

      this.appendLog(`[panel] Starting ${bin} serve`);
      const child = spawn(bin, ['serve'], {
        env,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      this.child = child;

      child.stdout?.on('data', (buf: Buffer) => this.appendLog(buf.toString('utf-8')));
      child.stderr?.on('data', (buf: Buffer) => this.appendLog(buf.toString('utf-8')));

      child.on('error', (err) => {
        this.lastError = err.message;
        this.appendLog(`[panel] Spawn error: ${err.message}`);
        this.child = null;
        if (!this.operationInFlight) {
          this.state = 'error';
          this.emit();
        }
      });

      child.on('exit', (code, signal) => {
        this.appendLog(`[panel] Process exited (code=${code ?? 'null'}, signal=${signal ?? 'null'})`);
        this.child = null;
        if (!this.operationInFlight) {
          this.state = 'stopped';
          this.emit();
        }
      });

      const healthy = await this.waitForHealth(15000);
      if (healthy) {
        this.state = 'running';
        this.lastError = null;
      } else {
        this.state = 'error';
        this.lastError = this.lastError || 'Timed out waiting for Ollama server to respond on /api/version.';
      }
    } catch (err) {
      this.state = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      this.operationInFlight = false;
      this.emit();
    }
    return this.getStatus();
  }

  async stop(): Promise<LocalServerStatus> {
    if (this.operationInFlight) return this.getStatus();
    this.operationInFlight = true;
    this.state = 'loading';
    this.emit();

    try {
      this.appendLog('[panel] Stopping local Ollama...');
      if (this.child && !this.child.killed) {
        const managedPid = this.child.pid;
        try {
          this.child.kill();
        } catch {
          // ignore
        }
        if (process.platform === 'win32' && managedPid) {
          await this.runExec('taskkill', ['/F', '/T', '/PID', String(managedPid)]);
        }
        this.child = null;
      }

      if (process.platform === 'win32') {
        // Also stop externally started ollama / ollama app instances as requested
        await this.runExec('taskkill', ['/F', '/IM', 'ollama app.exe']);
        await this.runExec('taskkill', ['/F', '/IM', 'ollama.exe']);
      } else {
        await this.runExec('pkill', ['-f', 'ollama serve']);
      }

      // Brief wait for port release
      const start = Date.now();
      while (Date.now() - start < 4000) {
        if (!(await this.pingLocal(600))) break;
        await new Promise((r) => setTimeout(r, 250));
      }

      const stillUp = await this.pingLocal(600);
      this.state = stillUp ? 'running' : 'stopped';
      this.lastError = stillUp ? 'Local Ollama still responded after stop attempt.' : null;
    } catch (err) {
      this.state = 'error';
      this.lastError = err instanceof Error ? err.message : String(err);
    } finally {
      this.operationInFlight = false;
      this.emit();
    }
    return this.getStatus();
  }

  async restart(): Promise<LocalServerStatus> {
    await this.stop();
    await new Promise((r) => setTimeout(r, 600));
    return this.start();
  }

  dispose(): void {
    // Do not force-kill externally or user-kept Ollama on quit unless user explicitly stopped it.
    this.listeners.clear();
  }
}

export const localServer = new LocalOllamaServerManager();
