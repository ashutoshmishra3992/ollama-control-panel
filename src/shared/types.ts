export type AuthType = 'none' | 'bearer' | 'basic' | 'header';

export type ThemeMode = 'dark' | 'light' | 'system';

export type NavSection = 'runtime' | 'models' | 'playground' | 'hosts';

export type LocalServerState = 'stopped' | 'loading' | 'running' | 'error';

export interface OllamaHostConfig {
  id: string;
  name: string;
  url: string;
  isLocal: boolean;
  authType: AuthType;
  username?: string;
  customHeaderName?: string;
  hasSecret?: boolean;
}

export interface LocalOllamaConfig {
  binaryPath: string;
  envOverrides: {
    OLLAMA_HOST: string;
    OLLAMA_MODELS: string;
    OLLAMA_KEEP_ALIVE: string;
  };
  defaultKeepAlive: string;
}

export interface AppConfig {
  hosts: OllamaHostConfig[];
  activeHostId: string;
  theme: ThemeMode;
  checkUpdatesOnStartup: boolean;
  closeToTray: boolean;
  pollIntervalMs: number;
  backgroundPollIntervalMs: number;
  localOllama: LocalOllamaConfig;
  encryptionAvailable: boolean;
}

export interface HostStatusSnapshot {
  hostId: string;
  online: boolean;
  version: string | null;
  latencyMs: number | null;
  loadedCount: number;
  installedCount: number;
  error: string | null;
  checkedAt: number;
}

export interface LocalServerStatus {
  state: LocalServerState;
  pid: number | null;
  managedByApp: boolean;
  resolvedBinaryPath: string;
  lastError: string | null;
  recentLogs: string[];
  updatedAt: number;
}

export interface ModelDetails {
  parent_model?: string;
  format?: string;
  family?: string;
  families?: string[] | null;
  parameter_size?: string;
  quantization_level?: string;
}

export interface OllamaInstalledModel {
  name: string;
  model: string;
  modified_at: string;
  size: number;
  digest: string;
  details: ModelDetails;
}

export interface OllamaRunningModel {
  name: string;
  model: string;
  size: number;
  digest: string;
  details: ModelDetails;
  expires_at: string;
  size_vram: number;
  context_length?: number;
}

export interface OllamaShowResponse {
  modelfile?: string;
  parameters?: string;
  template?: string;
  system?: string;
  license?: string;
  capabilities?: string[];
  details?: ModelDetails;
  model_info?: Record<string, unknown>;
  modified_at?: string;
}

export type ModelUpdateStatus = 'unknown' | 'checking' | 'up-to-date' | 'update-available' | 'skipped' | 'error';

export interface ModelUpdateInfo {
  name: string;
  status: ModelUpdateStatus;
  localDigest: string;
  remoteDigest: string | null;
  message?: string;
  checkedAt: number;
}

export interface PullProgressEvent {
  pullId: string;
  hostId: string;
  model: string;
  status: string;
  digest?: string;
  total?: number;
  completed?: number;
  speedBps?: number;
  etaSec?: number | null;
  done: boolean;
  cancelled?: boolean;
  error?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
  thinking?: string;
}

export interface ChatOptions {
  temperature?: number;
  top_p?: number;
  num_ctx?: number;
}

export interface ChatMetrics {
  ttftMs: number | null;
  evalCount: number;
  evalDurationMs: number;
  evalTokPerSec: number | null;
  promptEvalCount: number;
  promptEvalDurationMs: number;
  promptTokPerSec: number | null;
  totalDurationMs: number;
  loadDurationMs: number;
}

export interface ChatStreamEvent {
  streamId: string;
  hostId: string;
  model: string;
  content: string;
  thinking: string;
  done: boolean;
  aborted?: boolean;
  metrics?: ChatMetrics;
  error?: string;
}

export interface GpuInfo {
  name: string;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  utilizationPercent: number;
  temperatureC: number | null;
}

export interface SystemStats {
  cpuPercent: number;
  cpuCores: number;
  cpuModel: string;
  memoryUsedBytes: number;
  memoryTotalBytes: number;
  gpus: GpuInfo[];
  gpuAvailable: boolean;
  gpuNote?: string;
  timestamp: number;
}

export interface ActiveHostSnapshot {
  hostId: string;
  online: boolean;
  version: string | null;
  latencyMs: number | null;
  error: string | null;
  runningModels: OllamaRunningModel[];
  installedModels: OllamaInstalledModel[];
  checkedAt: number;
}

export interface SaveHostInput {
  id?: string;
  name: string;
  url: string;
  isLocal: boolean;
  authType: AuthType;
  username?: string;
  customHeaderName?: string;
  secret?: string; // undefined = keep existing, '' = clear
}

export interface OllamaControlAPI {
  // Config & Hosts
  getConfig: () => Promise<AppConfig>;
  updateSettings: (
    patch: Partial<
      Pick<AppConfig, 'theme' | 'checkUpdatesOnStartup' | 'closeToTray' | 'pollIntervalMs' | 'backgroundPollIntervalMs' | 'activeHostId' | 'localOllama'>
    >
  ) => Promise<AppConfig>;
  saveHost: (input: SaveHostInput) => Promise<AppConfig>;
  deleteHost: (hostId: string) => Promise<AppConfig>;
  testHost: (input: SaveHostInput) => Promise<{ ok: boolean; version: string | null; latencyMs: number | null; error: string | null }>;

  // Local server lifecycle
  getLocalServerStatus: () => Promise<LocalServerStatus>;
  startLocalServer: () => Promise<LocalServerStatus>;
  stopLocalServer: () => Promise<LocalServerStatus>;
  restartLocalServer: () => Promise<LocalServerStatus>;
  pickOllamaBinary: () => Promise<string | null>;

  // Snapshots & Stats
  getHostStatuses: () => Promise<Record<string, HostStatusSnapshot>>;
  getActiveSnapshot: () => Promise<ActiveHostSnapshot | null>;
  refreshNow: () => Promise<void>;
  getSystemStats: () => Promise<SystemStats>;

  // Models
  listModels: (hostId: string) => Promise<OllamaInstalledModel[]>;
  listRunningModels: (hostId: string) => Promise<OllamaRunningModel[]>;
  showModel: (hostId: string, model: string) => Promise<OllamaShowResponse>;
  copyModel: (hostId: string, source: string, destination: string) => Promise<void>;
  deleteModel: (hostId: string, model: string) => Promise<void>;
  setModelKeepAlive: (hostId: string, model: string, keepAlive: string | number) => Promise<void>;
  checkModelUpdates: (hostId: string, modelNames?: string[]) => Promise<Record<string, ModelUpdateInfo>>;
  startPullModel: (hostId: string, model: string) => Promise<{ pullId: string }>;
  cancelPullModel: (pullId: string) => Promise<void>;

  // Playground chat
  startChatStream: (payload: {
    hostId: string;
    model: string;
    messages: ChatMessage[];
    options?: ChatOptions;
    keepAlive?: string | number;
  }) => Promise<{ streamId: string }>;
  abortChatStream: (streamId: string) => Promise<void>;

  // Window / app
  setWindowTitle: (title: string) => Promise<void>;
  copyText: (text: string) => Promise<void>;

  // Push events
  onHostStatuses: (cb: (statuses: Record<string, HostStatusSnapshot>) => void) => () => void;
  onActiveSnapshot: (cb: (snapshot: ActiveHostSnapshot) => void) => () => void;
  onLocalServerStatus: (cb: (status: LocalServerStatus) => void) => () => void;
  onSystemStats: (cb: (stats: SystemStats) => void) => () => void;
  onPullProgress: (cb: (event: PullProgressEvent) => void) => () => void;
  onChatStream: (cb: (event: ChatStreamEvent) => void) => () => void;
  onNavigate: (cb: (section: NavSection) => void) => () => void;
  onNotify: (cb: (payload: { type: 'info' | 'success' | 'error'; message: string }) => void) => () => void;
}

declare global {
  interface Window {
    ollamaAPI: OllamaControlAPI;
  }
}
