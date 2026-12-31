import { contextBridge, ipcRenderer } from 'electron';
import type {
  ActiveHostSnapshot,
  ChatStreamEvent,
  HostStatusSnapshot,
  LocalServerStatus,
  NavSection,
  OllamaControlAPI,
  PullProgressEvent,
  SystemStats,
} from '../shared/types';

function subscribe<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: OllamaControlAPI = {
  getConfig: () => ipcRenderer.invoke('config:get'),
  updateSettings: (patch) => ipcRenderer.invoke('config:updateSettings', patch),
  saveHost: (input) => ipcRenderer.invoke('hosts:save', input),
  deleteHost: (hostId) => ipcRenderer.invoke('hosts:delete', hostId),
  testHost: (input) => ipcRenderer.invoke('hosts:test', input),

  getLocalServerStatus: () => ipcRenderer.invoke('local:status'),
  startLocalServer: () => ipcRenderer.invoke('local:start'),
  stopLocalServer: () => ipcRenderer.invoke('local:stop'),
  restartLocalServer: () => ipcRenderer.invoke('local:restart'),
  pickOllamaBinary: () => ipcRenderer.invoke('local:pickBinary'),

  getHostStatuses: () => ipcRenderer.invoke('poll:getHostStatuses'),
  getActiveSnapshot: () => ipcRenderer.invoke('poll:getActiveSnapshot'),
  refreshNow: () => ipcRenderer.invoke('poll:refreshNow'),
  getSystemStats: () => ipcRenderer.invoke('system:stats'),

  listModels: (hostId) => ipcRenderer.invoke('models:list', hostId),
  listRunningModels: (hostId) => ipcRenderer.invoke('models:listRunning', hostId),
  showModel: (hostId, model) => ipcRenderer.invoke('models:show', hostId, model),
  copyModel: (hostId, source, destination) => ipcRenderer.invoke('models:copy', hostId, source, destination),
  deleteModel: (hostId, model) => ipcRenderer.invoke('models:delete', hostId, model),
  setModelKeepAlive: (hostId, model, keepAlive) => ipcRenderer.invoke('models:keepAlive', hostId, model, keepAlive),
  checkModelUpdates: (hostId, modelNames) => ipcRenderer.invoke('models:checkUpdates', hostId, modelNames),
  startPullModel: (hostId, model) => ipcRenderer.invoke('models:startPull', hostId, model),
  cancelPullModel: (pullId) => ipcRenderer.invoke('models:cancelPull', pullId),

  startChatStream: (payload) => ipcRenderer.invoke('chat:start', payload),
  abortChatStream: (streamId) => ipcRenderer.invoke('chat:abort', streamId),

  setWindowTitle: (title) => ipcRenderer.invoke('app:setTitle', title),
  copyText: (text) => ipcRenderer.invoke('app:copyText', text),

  onHostStatuses: (cb) => subscribe<Record<string, HostStatusSnapshot>>('poll:hostStatuses', cb),
  onActiveSnapshot: (cb) => subscribe<ActiveHostSnapshot>('poll:activeSnapshot', cb),
  onLocalServerStatus: (cb) => subscribe<LocalServerStatus>('local:status', cb),
  onSystemStats: (cb) => subscribe<SystemStats>('system:stats', cb),
  onPullProgress: (cb) => subscribe<PullProgressEvent>('models:pullProgress', cb),
  onChatStream: (cb) => subscribe<ChatStreamEvent>('chat:stream', cb),
  onNavigate: (cb) => subscribe<NavSection>('app:navigate', cb),
  onNotify: (cb) => subscribe<{ type: 'info' | 'success' | 'error'; message: string }>('app:notify', cb),
};

contextBridge.exposeInMainWorld('ollamaAPI', api);
