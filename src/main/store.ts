import { app, safeStorage } from 'electron';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { AppConfig, OllamaHostConfig, SaveHostInput } from '../shared/types';

interface StoredConfig extends Omit<AppConfig, 'encryptionAvailable' | 'hosts'> {
  hosts: Array<Omit<OllamaHostConfig, 'hasSecret'>>;
}

type SecretMap = Record<string, string>;

const DEFAULT_CONFIG: StoredConfig = {
  hosts: [
    {
      id: 'local',
      name: 'Local',
      url: 'http://127.0.0.1:11434',
      isLocal: true,
      authType: 'none',
      username: '',
      customHeaderName: '',
    },
  ],
  activeHostId: 'local',
  theme: 'dark',
  checkUpdatesOnStartup: false,
  closeToTray: true,
  pollIntervalMs: 2000,
  backgroundPollIntervalMs: 10000,
  localOllama: {
    binaryPath: '',
    envOverrides: {
      OLLAMA_HOST: '',
      OLLAMA_MODELS: '',
      OLLAMA_KEEP_ALIVE: '',
    },
    defaultKeepAlive: '5m',
  },
};

function getConfigPath(): string {
  return join(app.getPath('userData'), 'config.json');
}

function getSecretsPath(): string {
  return join(app.getPath('userData'), 'secrets.json');
}

function normalizeUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://127.0.0.1:11434';
  if (!/^https?:\/\//i.test(trimmed)) {
    return `http://${trimmed}`;
  }
  return trimmed;
}

class ConfigStore {
  private config: StoredConfig;
  private secrets: SecretMap;
  private initialized = false;

  constructor() {
    this.config = structuredClone(DEFAULT_CONFIG);
    this.secrets = {};
  }

  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    this.loadConfig();
    this.loadSecrets();
  }

  private loadConfig(): void {
    const file = getConfigPath();
    if (!existsSync(file)) {
      this.saveConfig();
      return;
    }
    try {
      const raw = JSON.parse(readFileSync(file, 'utf-8')) as Partial<StoredConfig>;
      const hosts = Array.isArray(raw.hosts) && raw.hosts.length > 0 ? raw.hosts : structuredClone(DEFAULT_CONFIG.hosts);
      const activeHostId =
        typeof raw.activeHostId === 'string' && hosts.some((h) => h.id === raw.activeHostId)
          ? raw.activeHostId
          : hosts[0].id;
      this.config = {
        ...structuredClone(DEFAULT_CONFIG),
        ...raw,
        hosts: hosts.map((h) => ({
          id: h.id || randomUUID(),
          name: h.name || 'Ollama Host',
          url: normalizeUrl(h.url || ''),
          isLocal: Boolean(h.isLocal),
          authType: h.authType || 'none',
          username: h.username || '',
          customHeaderName: h.customHeaderName || '',
        })),
        activeHostId,
        localOllama: {
          ...structuredClone(DEFAULT_CONFIG.localOllama),
          ...(raw.localOllama || {}),
          envOverrides: {
            ...structuredClone(DEFAULT_CONFIG.localOllama.envOverrides),
            ...(raw.localOllama?.envOverrides || {}),
          },
        },
      };
    } catch {
      this.config = structuredClone(DEFAULT_CONFIG);
      this.saveConfig();
    }
  }

  private saveConfig(): void {
    const file = getConfigPath();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(this.config, null, 2), 'utf-8');
  }

  private loadSecrets(): void {
    const file = getSecretsPath();
    if (!existsSync(file)) {
      this.secrets = {};
      return;
    }
    try {
      const raw = JSON.parse(readFileSync(file, 'utf-8')) as SecretMap;
      this.secrets = raw && typeof raw === 'object' ? raw : {};
    } catch {
      this.secrets = {};
    }
  }

  private saveSecrets(): void {
    const file = getSecretsPath();
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(this.secrets, null, 2), 'utf-8');
  }

  isEncryptionAvailable(): boolean {
    try {
      return safeStorage.isEncryptionAvailable();
    } catch {
      return false;
    }
  }

  getConfig(): AppConfig {
    this.init();
    return {
      ...structuredClone(this.config),
      hosts: this.config.hosts.map((h) => ({
        ...h,
        hasSecret: Boolean(this.secrets[h.id]),
      })),
      encryptionAvailable: this.isEncryptionAvailable(),
    };
  }

  getHost(hostId: string): OllamaHostConfig | undefined {
    this.init();
    const host = this.config.hosts.find((h) => h.id === hostId);
    if (!host) return undefined;
    return { ...host, hasSecret: Boolean(this.secrets[host.id]) };
  }

  getLocalHost(): OllamaHostConfig {
    this.init();
    return (
      this.config.hosts.find((h) => h.isLocal) ||
      this.config.hosts[0] || {
        ...DEFAULT_CONFIG.hosts[0],
        hasSecret: false,
      }
    );
  }

  getHostSecret(hostId: string): string | null {
    this.init();
    const encoded = this.secrets[hostId];
    if (!encoded) return null;
    if (!this.isEncryptionAvailable()) {
      return null;
    }
    try {
      const buf = Buffer.from(encoded, 'base64');
      return safeStorage.decryptString(buf);
    } catch {
      return null;
    }
  }

  setHostSecret(hostId: string, secret: string): void {
    this.init();
    if (!secret) {
      delete this.secrets[hostId];
      this.saveSecrets();
      return;
    }
    if (!this.isEncryptionAvailable()) {
      throw new Error('OS credential encryption (Windows DPAPI) is unavailable.');
    }
    const encrypted = safeStorage.encryptString(secret);
    this.secrets[hostId] = encrypted.toString('base64');
    this.saveSecrets();
  }

  updateSettings(
    patch: Partial<
      Pick<
        AppConfig,
        | 'theme'
        | 'checkUpdatesOnStartup'
        | 'closeToTray'
        | 'pollIntervalMs'
        | 'backgroundPollIntervalMs'
        | 'activeHostId'
        | 'localOllama'
      >
    >
  ): AppConfig {
    this.init();
    if (patch.theme) this.config.theme = patch.theme;
    if (typeof patch.checkUpdatesOnStartup === 'boolean') {
      this.config.checkUpdatesOnStartup = patch.checkUpdatesOnStartup;
    }
    if (typeof patch.closeToTray === 'boolean') {
      this.config.closeToTray = patch.closeToTray;
    }
    if (typeof patch.pollIntervalMs === 'number' && Number.isFinite(patch.pollIntervalMs)) {
      this.config.pollIntervalMs = Math.max(1000, Math.min(30000, Math.round(patch.pollIntervalMs)));
    }
    if (
      typeof patch.backgroundPollIntervalMs === 'number' &&
      Number.isFinite(patch.backgroundPollIntervalMs)
    ) {
      this.config.backgroundPollIntervalMs = Math.max(
        3000,
        Math.min(120000, Math.round(patch.backgroundPollIntervalMs))
      );
    }
    if (patch.activeHostId && this.config.hosts.some((h) => h.id === patch.activeHostId)) {
      this.config.activeHostId = patch.activeHostId;
    }
    if (patch.localOllama) {
      this.config.localOllama = {
        binaryPath: patch.localOllama.binaryPath ?? this.config.localOllama.binaryPath,
        defaultKeepAlive: patch.localOllama.defaultKeepAlive ?? this.config.localOllama.defaultKeepAlive,
        envOverrides: {
          OLLAMA_HOST: patch.localOllama.envOverrides?.OLLAMA_HOST ?? this.config.localOllama.envOverrides.OLLAMA_HOST,
          OLLAMA_MODELS:
            patch.localOllama.envOverrides?.OLLAMA_MODELS ?? this.config.localOllama.envOverrides.OLLAMA_MODELS,
          OLLAMA_KEEP_ALIVE:
            patch.localOllama.envOverrides?.OLLAMA_KEEP_ALIVE ?? this.config.localOllama.envOverrides.OLLAMA_KEEP_ALIVE,
        },
      };
    }
    this.saveConfig();
    return this.getConfig();
  }

  saveHost(input: SaveHostInput): AppConfig {
    this.init();
    const id = input.id || randomUUID();
    const nextHost = {
      id,
      name: input.name.trim() || 'Ollama Host',
      url: normalizeUrl(input.url),
      isLocal: Boolean(input.isLocal),
      authType: input.authType || 'none',
      username: input.username?.trim() || '',
      customHeaderName: input.customHeaderName?.trim() || '',
    };

    const existingIdx = this.config.hosts.findIndex((h) => h.id === id);
    if (existingIdx >= 0) {
      this.config.hosts[existingIdx] = nextHost;
    } else {
      this.config.hosts.push(nextHost);
    }

    if (input.secret !== undefined) {
      this.setHostSecret(id, input.secret);
    }
    if (nextHost.authType === 'none') {
      this.setHostSecret(id, '');
    }

    this.saveConfig();
    return this.getConfig();
  }

  deleteHost(hostId: string): AppConfig {
    this.init();
    if (this.config.hosts.length <= 1) {
      throw new Error('At least one host must remain configured.');
    }
    this.config.hosts = this.config.hosts.filter((h) => h.id !== hostId);
    delete this.secrets[hostId];
    if (!this.config.hosts.some((h) => h.id === this.config.activeHostId)) {
      this.config.activeHostId = this.config.hosts[0].id;
    }
    this.saveConfig();
    this.saveSecrets();
    return this.getConfig();
  }
}

export const store = new ConfigStore();
