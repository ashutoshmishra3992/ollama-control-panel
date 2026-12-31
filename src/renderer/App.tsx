import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type {
  ActiveHostSnapshot,
  AppConfig,
  HostStatusSnapshot,
  LocalServerStatus,
  ModelUpdateInfo,
  NavSection,
  PullProgressEvent,
  SaveHostInput,
  SystemStats,
  ThemeMode,
} from '../shared/types';
import { Sidebar } from './components/Sidebar';
import { ToastContainer, type ToastItem } from './components/ToastContainer';
import { RuntimePage } from './pages/RuntimePage';
import { ModelsPage } from './pages/ModelsPage';
import { PlaygroundPage } from './pages/PlaygroundPage';
import { HostsSettingsPage } from './pages/HostsSettingsPage';

function applyThemeClass(mode: ThemeMode): void {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const useDark = mode === 'dark' || (mode === 'system' && prefersDark);
  root.classList.toggle('dark', useDark);
}

export function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [activeSection, setActiveSection] = useState<NavSection>('runtime');
  const [hostStatuses, setHostStatuses] = useState<Record<string, HostStatusSnapshot>>({});
  const [activeSnapshot, setActiveSnapshot] = useState<ActiveHostSnapshot | null>(null);
  const [localStatus, setLocalStatus] = useState<LocalServerStatus>({
    state: 'stopped',
    pid: null,
    managedByApp: false,
    resolvedBinaryPath: '',
    lastError: null,
    recentLogs: [],
    updatedAt: Date.now(),
  });
  const [systemStats, setSystemStats] = useState<SystemStats | null>(null);
  const [updateMap, setUpdateMap] = useState<Record<string, Record<string, ModelUpdateInfo>>>({});
  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [activePulls, setActivePulls] = useState<Record<string, PullProgressEvent>>({});
  const [playgroundModel, setPlaygroundModel] = useState('');
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const startupUpdateCheckedRef = useRef(false);

  const pushToast = useCallback((type: ToastItem['type'], message: string) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  // Initial load + subscriptions
  useEffect(() => {
    let mounted = true;
    const init = async () => {
      const [cfg, statuses, snap, local, stats] = await Promise.all([
        window.ollamaAPI.getConfig(),
        window.ollamaAPI.getHostStatuses(),
        window.ollamaAPI.getActiveSnapshot(),
        window.ollamaAPI.getLocalServerStatus(),
        window.ollamaAPI.getSystemStats(),
      ]);
      if (!mounted) return;
      setConfig(cfg);
      setHostStatuses(statuses);
      setActiveSnapshot(snap);
      setLocalStatus(local);
      setSystemStats(stats);
      applyThemeClass(cfg.theme);
    };
    void init();

    const unsubs = [
      window.ollamaAPI.onHostStatuses((statuses) => setHostStatuses(statuses)),
      window.ollamaAPI.onActiveSnapshot((snap) => setActiveSnapshot(snap)),
      window.ollamaAPI.onLocalServerStatus((st) => setLocalStatus(st)),
      window.ollamaAPI.onSystemStats((st) => setSystemStats(st)),
      window.ollamaAPI.onNavigate((section) => setActiveSection(section)),
      window.ollamaAPI.onNotify((p) => pushToast(p.type, p.message)),
      window.ollamaAPI.onPullProgress((ev) => {
        if (ev.done) {
          setActivePulls((prev) => {
            const next = { ...prev };
            delete next[ev.pullId];
            return next;
          });
          if (ev.cancelled) {
            pushToast('info', `Cancelled pull for ${ev.model}`);
          } else if (ev.error) {
            pushToast('error', `Pull failed (${ev.model}): ${ev.error}`);
          } else {
            pushToast('success', `Finished pulling ${ev.model}`);
            setUpdateMap((prev) => {
              const hostUpdates = prev[ev.hostId];
              if (!hostUpdates || !hostUpdates[ev.model]) return prev;
              return {
                ...prev,
                [ev.hostId]: {
                  ...hostUpdates,
                  [ev.model]: {
                    ...hostUpdates[ev.model],
                    status: 'up-to-date',
                    checkedAt: Date.now(),
                  },
                },
              };
            });
          }
        } else {
          setActivePulls((prev) => ({ ...prev, [ev.pullId]: ev }));
        }
      }),
    ];

    return () => {
      mounted = false;
      for (const unsub of unsubs) unsub();
    };
  }, [pushToast]);

  // Listen for OS theme changes when mode === 'system'
  useEffect(() => {
    if (!config) return;
    applyThemeClass(config.theme);
    if (config.theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applyThemeClass('system');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [config?.theme]);

  // Optional startup update check
  useEffect(() => {
    if (
      !config ||
      !config.checkUpdatesOnStartup ||
      startupUpdateCheckedRef.current ||
      !activeSnapshot?.online ||
      activeSnapshot.installedModels.length === 0
    ) {
      return;
    }
    startupUpdateCheckedRef.current = true;
    void handleCheckUpdates(activeSnapshot.hostId, true);
  }, [config, activeSnapshot]);

  const handleCheckUpdates = async (hostId?: string, silent = false) => {
    const targetId = hostId || config?.activeHostId;
    if (!targetId) return;
    setCheckingUpdates(true);
    try {
      const result = await window.ollamaAPI.checkModelUpdates(targetId);
      setUpdateMap((prev) => ({ ...prev, [targetId]: result }));
      const count = Object.values(result).filter((u) => u.status === 'update-available').length;
      if (!silent || count > 0) {
        pushToast(
          count > 0 ? 'info' : 'success',
          count > 0
            ? `${count} model update${count > 1 ? 's' : ''} available`
            : 'All checked registry models are up to date'
        );
      }
    } catch (err) {
      if (!silent) {
        pushToast('error', `Update check failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    } finally {
      setCheckingUpdates(false);
    }
  };

  if (!config) {
    return (
      <div className="flex h-full items-center justify-center bg-zinc-950 text-xs text-zinc-400">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading Ollama Control Panel…
      </div>
    );
  }

  const activeHost = config.hosts.find((h) => h.id === config.activeHostId) || config.hosts[0];
  const hostSnapshot =
    activeSnapshot && activeSnapshot.hostId === activeHost.id ? activeSnapshot : null;

  const handleSelectHost = async (hostId: string) => {
    if (hostId === config.activeHostId) return;
    const updated = await window.ollamaAPI.updateSettings({ activeHostId: hostId });
    setConfig(updated);
    setPlaygroundModel('');
  };

  const handleThemeChange = async (theme: ThemeMode) => {
    const updated = await window.ollamaAPI.updateSettings({ theme });
    setConfig(updated);
    applyThemeClass(theme);
  };

  const handleStartLocal = async () => {
    const status = await window.ollamaAPI.startLocalServer();
    if (status.state === 'running') {
      pushToast('success', 'Local Ollama started');
    } else if (status.state === 'error') {
      pushToast('error', status.lastError || 'Failed to start local Ollama');
    }
  };

  const handleStopLocal = async () => {
    const status = await window.ollamaAPI.stopLocalServer();
    if (status.state === 'stopped') {
      pushToast('info', 'Local Ollama stopped');
    } else if (status.lastError) {
      pushToast('error', status.lastError);
    }
  };

  const handleRestartLocal = async () => {
    const status = await window.ollamaAPI.restartLocalServer();
    if (status.state === 'running') {
      pushToast('success', 'Local Ollama restarted');
    } else if (status.lastError) {
      pushToast('error', status.lastError);
    }
  };

  const handleKeepAliveAction = async (model: string, ka: string | number, label: string) => {
    try {
      await window.ollamaAPI.setModelKeepAlive(activeHost.id, model, ka);
      pushToast('success', `${model}: ${label}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleStartPull = async (modelTag: string) => {
    try {
      await window.ollamaAPI.startPullModel(activeHost.id, modelTag);
      pushToast('info', `Started pulling ${modelTag}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleCopyModel = async (source: string, destination: string) => {
    try {
      await window.ollamaAPI.copyModel(activeHost.id, source, destination);
      pushToast('success', `Copied ${source} → ${destination}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
      throw err;
    }
  };

  const handleDeleteModel = async (modelName: string) => {
    try {
      await window.ollamaAPI.deleteModel(activeHost.id, modelName);
      pushToast('success', `Deleted ${modelName}`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleOpenPlayground = (modelName: string) => {
    setPlaygroundModel(modelName);
    setActiveSection('playground');
  };

  const handleCopyText = (text: string, label: string) => {
    void window.ollamaAPI.copyText(text);
    pushToast('info', `${label} copied to clipboard`);
  };

  const handleSaveHost = async (input: SaveHostInput) => {
    try {
      const updated = await window.ollamaAPI.saveHost(input);
      setConfig(updated);
      pushToast('success', `Saved host "${input.name}"`);
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
      throw err;
    }
  };

  const handleDeleteHost = async (hostId: string) => {
    try {
      const updated = await window.ollamaAPI.deleteHost(hostId);
      setConfig(updated);
      pushToast('info', 'Host removed');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : String(err));
    }
  };

  const handleUpdateSettings = async (
    patch: Partial<
      Pick<
        AppConfig,
        | 'checkUpdatesOnStartup'
        | 'closeToTray'
        | 'pollIntervalMs'
        | 'backgroundPollIntervalMs'
        | 'localOllama'
      >
    >
  ) => {
    const updated = await window.ollamaAPI.updateSettings(patch);
    setConfig(updated);
  };

  return (
    <div className="flex h-full w-full overflow-hidden bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <Sidebar
        activeSection={activeSection}
        onNavigate={setActiveSection}
        hosts={config.hosts}
        activeHostId={activeHost.id}
        hostStatuses={hostStatuses}
        localStatus={localStatus}
        theme={config.theme}
        onSelectHost={(id) => void handleSelectHost(id)}
        onThemeChange={(mode) => void handleThemeChange(mode)}
        onStartLocal={() => void handleStartLocal()}
        onStopLocal={() => void handleStopLocal()}
        onRestartLocal={() => void handleRestartLocal()}
        activeLoadedCount={hostSnapshot?.online ? hostSnapshot.runningModels.length : 0}
        activeInstalledCount={hostSnapshot?.online ? hostSnapshot.installedModels.length : 0}
      />

      <main className="flex-1 overflow-hidden">
        {activeSection === 'runtime' && (
          <RuntimePage
            activeHost={activeHost}
            snapshot={hostSnapshot}
            localStatus={localStatus}
            systemStats={systemStats}
            defaultKeepAlive={config.localOllama.defaultKeepAlive}
            onRefresh={() => void window.ollamaAPI.refreshNow()}
            onStartLocal={() => void handleStartLocal()}
            onStopLocal={() => void handleStopLocal()}
            onKeepAliveAction={handleKeepAliveAction}
            onOpenPlayground={handleOpenPlayground}
          />
        )}

        {activeSection === 'models' && (
          <ModelsPage
            activeHost={activeHost}
            snapshot={hostSnapshot}
            updateMap={updateMap[activeHost.id] || {}}
            checkingUpdates={checkingUpdates}
            activePulls={activePulls}
            onCheckUpdates={() => void handleCheckUpdates(activeHost.id)}
            onStartPull={(tag) => void handleStartPull(tag)}
            onCancelPull={(pullId) => void window.ollamaAPI.cancelPullModel(pullId)}
            onCopyModel={handleCopyModel}
            onDeleteModel={handleDeleteModel}
            onOpenPlayground={handleOpenPlayground}
            onCopyText={handleCopyText}
          />
        )}

        {activeSection === 'playground' && (
          <PlaygroundPage
            activeHost={activeHost}
            snapshot={hostSnapshot}
            selectedModel={playgroundModel}
            defaultKeepAlive={config.localOllama.defaultKeepAlive}
            onSelectModel={setPlaygroundModel}
          />
        )}

        {activeSection === 'hosts' && (
          <HostsSettingsPage
            config={config}
            statuses={hostStatuses}
            onSaveHost={handleSaveHost}
            onDeleteHost={handleDeleteHost}
            onSelectHost={(id) => void handleSelectHost(id)}
            onUpdateSettings={handleUpdateSettings}
            onPickBinary={() => window.ollamaAPI.pickOllamaBinary()}
            onNotify={pushToast}
          />
        )}
      </main>

      <ToastContainer
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </div>
  );
}
