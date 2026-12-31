import { Menu, Tray, nativeImage } from 'electron';
import { deflateSync } from 'node:zlib';
import type { LocalServerState, OllamaRunningModel } from '../shared/types';

// Minimal PNG encoder for crisp dynamic tray icons without external asset files
const crcTable = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let j = 0; j < 8; j++) {
    c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  crcTable[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function buildIconPng(state: LocalServerState): Buffer {
  const size = 32;
  const raw = Buffer.alloc((size * 4 + 1) * size);

  const ringColor =
    state === 'running'
      ? [16, 185, 129] // emerald-500
      : state === 'loading'
        ? [245, 158, 11] // amber-500
        : state === 'error'
          ? [239, 68, 68] // red-500
          : [113, 113, 122]; // zinc-500

  const cx = (size - 1) / 2;
  const cy = (size - 1) / 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);

      // Rounded dark badge with bright status dot/ring
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;

      if (dist <= 14.5) {
        // Outer anti-aliased edge
        a = dist > 13.5 ? Math.round((14.5 - dist) * 255) : 255;
        r = 24;
        g = 24;
        b = 27;

        // Crisp status ring
        if (dist >= 10.6 && dist <= 13.2) {
          r = ringColor[0];
          g = ringColor[1];
          b = ringColor[2];
        } else if (dist <= 5.4) {
          // Center core dot
          r = ringColor[0];
          g = ringColor[1];
          b = ringColor[2];
          if (dist > 4.6) {
            const t = (dist - 4.6) / 0.8;
            r = Math.round(r * (1 - t) + 24 * t);
            g = Math.round(g * (1 - t) + 24 * t);
            b = Math.round(b * (1 - t) + 27 * t);
          }
        }
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = a;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

export interface TrayCallbacks {
  onShowWindow: () => void;
  onStartLocal: () => void;
  onStopLocal: () => void;
  onRestartLocal: () => void;
  onUnloadModel: (hostId: string, modelName: string) => void;
  onOpenSection: (section: 'runtime' | 'models' | 'playground' | 'hosts') => void;
  onQuit: () => void;
}

class AppTrayManager {
  private tray: Tray | null = null;
  private lastState: LocalServerState = 'stopped';
  private callbacks: TrayCallbacks | null = null;
  private activeHostId = 'local';
  private activeHostName = 'Local';
  private runningModels: OllamaRunningModel[] = [];

  init(callbacks: TrayCallbacks): void {
    this.callbacks = callbacks;
    const icon = nativeImage.createFromBuffer(buildIconPng('stopped'));
    this.tray = new Tray(icon.resize({ width: 16, height: 16 }));
    this.tray.setToolTip('Ollama Control Panel — Stopped');
    this.tray.on('click', () => this.callbacks?.onShowWindow());
    this.rebuildMenu();
  }

  updateState(params: {
    localState: LocalServerState;
    activeHostId: string;
    activeHostName: string;
    runningModels: OllamaRunningModel[];
  }): void {
    if (!this.tray) return;
    const iconChanged = params.localState !== this.lastState;
    this.lastState = params.localState;
    this.activeHostId = params.activeHostId;
    this.activeHostName = params.activeHostName;
    this.runningModels = params.runningModels;

    if (iconChanged) {
      const icon = nativeImage.createFromBuffer(buildIconPng(params.localState));
      this.tray.setImage(icon.resize({ width: 16, height: 16 }));
    }

    const label =
      params.localState === 'running'
        ? 'Running'
        : params.localState === 'loading'
          ? 'Loading…'
          : params.localState === 'error'
            ? 'Error'
            : 'Stopped';
    const loadedSuffix =
      params.runningModels.length > 0 ? ` • ${params.runningModels.length} loaded` : '';
    this.tray.setToolTip(`Ollama Control Panel — ${label}${loadedSuffix}`);
    this.rebuildMenu();
  }

  private rebuildMenu(): void {
    if (!this.tray || !this.callbacks) return;
    const cb = this.callbacks;
    const stateLabel =
      this.lastState === 'running'
        ? '● Local Ollama: Running'
        : this.lastState === 'loading'
          ? '◐ Local Ollama: Loading…'
          : this.lastState === 'error'
            ? '● Local Ollama: Error'
            : '○ Local Ollama: Stopped';

    const loadedItems: Electron.MenuItemConstructorOptions[] =
      this.runningModels.length > 0
        ? this.runningModels.map((m) => ({
            label: `Unload ${m.name}`,
            click: () => cb.onUnloadModel(this.activeHostId, m.name),
          }))
        : [{ label: 'No models loaded', enabled: false }];

    const menu = Menu.buildFromTemplate([
      { label: stateLabel, enabled: false },
      { type: 'separator' },
      {
        label: 'Start Local Ollama',
        enabled: this.lastState !== 'running' && this.lastState !== 'loading',
        click: () => cb.onStartLocal(),
      },
      {
        label: 'Stop Local Ollama',
        enabled: this.lastState === 'running' || this.lastState === 'loading',
        click: () => cb.onStopLocal(),
      },
      {
        label: 'Restart Local Ollama',
        enabled: this.lastState !== 'loading',
        click: () => cb.onRestartLocal(),
      },
      { type: 'separator' },
      {
        label: `Loaded Models (${this.activeHostName}: ${this.runningModels.length})`,
        enabled: false,
      },
      ...loadedItems,
      { type: 'separator' },
      { label: 'Show Control Panel', click: () => cb.onShowWindow() },
      { label: 'Open Playground', click: () => cb.onOpenSection('playground') },
      { type: 'separator' },
      { label: 'Quit', click: () => cb.onQuit() },
    ]);

    this.tray.setContextMenu(menu);
  }

  destroy(): void {
    this.tray?.destroy();
    this.tray = null;
  }
}

export const appTray = new AppTrayManager();
