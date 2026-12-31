import { useEffect, useState } from 'react';
import {
  Check,
  FolderOpen,
  Globe,
  Laptop,
  Loader2,
  Lock,
  Pencil,
  Plus,
  ShieldAlert,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import type {
  AppConfig,
  AuthType,
  HostStatusSnapshot,
  OllamaHostConfig,
  SaveHostInput,
} from '../../shared/types';
import { ConfirmDialog } from '../components/ConfirmDialog';

const EMPTY_FORM: SaveHostInput = {
  name: '',
  url: 'http://',
  isLocal: false,
  authType: 'none',
  username: '',
  customHeaderName: '',
  secret: '',
};

export function HostsSettingsPage({
  config,
  statuses,
  onSaveHost,
  onDeleteHost,
  onSelectHost,
  onUpdateSettings,
  onPickBinary,
  onNotify,
}: {
  config: AppConfig;
  statuses: Record<string, HostStatusSnapshot>;
  onSaveHost: (input: SaveHostInput) => Promise<void>;
  onDeleteHost: (hostId: string) => Promise<void>;
  onSelectHost: (hostId: string) => void;
  onUpdateSettings: (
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
  ) => Promise<void>;
  onPickBinary: () => Promise<string | null>;
  onNotify: (type: 'info' | 'success' | 'error', message: string) => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editingHasSecret, setEditingHasSecret] = useState(false);
  const [form, setForm] = useState<SaveHostInput>(EMPTY_FORM);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [deleteHostTarget, setDeleteHostTarget] = useState<OllamaHostConfig | null>(null);

  const [binaryPath, setBinaryPath] = useState(config.localOllama.binaryPath);
  const [envHost, setEnvHost] = useState(config.localOllama.envOverrides.OLLAMA_HOST);
  const [envModels, setEnvModels] = useState(config.localOllama.envOverrides.OLLAMA_MODELS);
  const [envKeepAlive, setEnvKeepAlive] = useState(config.localOllama.envOverrides.OLLAMA_KEEP_ALIVE);
  const [defaultKeepAlive, setDefaultKeepAlive] = useState(config.localOllama.defaultKeepAlive);
  const [savingLocal, setSavingLocal] = useState(false);

  useEffect(() => {
    setBinaryPath(config.localOllama.binaryPath);
    setEnvHost(config.localOllama.envOverrides.OLLAMA_HOST);
    setEnvModels(config.localOllama.envOverrides.OLLAMA_MODELS);
    setEnvKeepAlive(config.localOllama.envOverrides.OLLAMA_KEEP_ALIVE);
    setDefaultKeepAlive(config.localOllama.defaultKeepAlive);
  }, [config.localOllama]);

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setEditingHasSecret(false);
    setTestResult(null);
    setFormOpen(true);
  };

  const openEdit = (host: OllamaHostConfig) => {
    setForm({
      id: host.id,
      name: host.name,
      url: host.url,
      isLocal: host.isLocal,
      authType: host.authType,
      username: host.username || '',
      customHeaderName: host.customHeaderName || '',
      secret: undefined, // undefined preserves existing encrypted secret
    });
    setEditingHasSecret(Boolean(host.hasSecret));
    setTestResult(null);
    setFormOpen(true);
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.ollamaAPI.testHost(form);
      if (res.ok) {
        setTestResult({
          ok: true,
          text: `Connected • Ollama v${res.version} (${res.latencyMs} ms)`,
        });
      } else {
        setTestResult({ ok: false, text: res.error || 'Connection failed' });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSubmitHost = async (e: React.FormEvent) => {
    e.preventDefault();
    await onSaveHost(form);
    setFormOpen(false);
  };

  const handleSaveLocal = async () => {
    setSavingLocal(true);
    try {
      await onUpdateSettings({
        localOllama: {
          binaryPath: binaryPath.trim(),
          defaultKeepAlive: defaultKeepAlive.trim() || '5m',
          envOverrides: {
            OLLAMA_HOST: envHost.trim(),
            OLLAMA_MODELS: envModels.trim(),
            OLLAMA_KEEP_ALIVE: envKeepAlive.trim(),
          },
        },
      });
      onNotify('success', 'Saved local Ollama settings');
    } finally {
      setSavingLocal(false);
    }
  };

  return (
    <div className="flex h-full flex-col overflow-y-auto p-6">
      <div className="max-w-4xl space-y-8">
        {/* Encryption warning if DPAPI unavailable */}
        {!config.encryptionAvailable && (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              OS credential encryption (Windows DPAPI) is currently unavailable. API keys and
              tokens cannot be persisted securely.
            </div>
          </div>
        )}

        {/* Hosts Section */}
        <section>
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                Ollama Hosts
              </h1>
              <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                Manage local, LAN, or Tailscale hosts. Auth secrets are encrypted via Windows DPAPI.
              </p>
            </div>
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Host
            </button>
          </div>

          <div className="space-y-2.5">
            {config.hosts.map((host) => {
              const st = statuses[host.id];
              const isActive = host.id === config.activeHostId;
              return (
                <div
                  key={host.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 transition-colors ${
                    isActive
                      ? 'border-indigo-500/40 bg-indigo-500/5 dark:bg-indigo-500/5'
                      : 'border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/60'
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300">
                      {host.isLocal ? (
                        <Laptop className="h-4 w-4" />
                      ) : (
                        <Globe className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                          {host.name}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
                            st?.online
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                          }`}
                        >
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              st?.online ? 'bg-emerald-500' : 'bg-zinc-400'
                            }`}
                          />
                          {st?.online ? `Online${st.latencyMs !== null ? ` • ${st.latencyMs}ms` : ''}` : 'Offline'}
                        </span>
                        {host.authType !== 'none' && (
                          <span className="inline-flex items-center gap-1 rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            <Lock className="h-2.5 w-2.5" />
                            {host.authType}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono text-[11px] text-zinc-500">
                        <span className="truncate">{host.url}</span>
                        {st?.online && (
                          <>
                            <span>•</span>
                            <span>{st.installedCount} models</span>
                            <span>•</span>
                            <span>{st.loadedCount} loaded</span>
                            {st.version && (
                              <>
                                <span>•</span>
                                <span>v{st.version}</span>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isActive && (
                      <button
                        type="button"
                        onClick={() => onSelectHost(host.id)}
                        className="rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:border-indigo-500/40 hover:text-indigo-600 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-indigo-400"
                      >
                        Use Host
                      </button>
                    )}
                    {isActive && (
                      <span className="inline-flex items-center gap-1 rounded-lg bg-indigo-500/10 px-2.5 py-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                        <Check className="h-3 w-3" />
                        Active
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openEdit(host)}
                      className="rounded-lg p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                      title="Edit host"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    {config.hosts.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setDeleteHostTarget(host)}
                        className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-500"
                        title="Delete host"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Local Ollama Server Config */}
        <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-zinc-900/60">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Local Ollama Process Settings
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Applied when this app spawns <code className="font-mono">ollama serve</code>. Restart
            the local server after changing env overrides.
          </p>

          <div className="mt-4 space-y-4">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                Ollama Binary Path (blank = auto-detect)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={binaryPath}
                  onChange={(e) => setBinaryPath(e.target.value)}
                  placeholder="%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
                  className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const picked = await onPickBinary();
                    if (picked) setBinaryPath(picked);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <FolderOpen className="h-3.5 w-3.5" />
                  Browse
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  OLLAMA_HOST override
                </label>
                <input
                  type="text"
                  value={envHost}
                  onChange={(e) => setEnvHost(e.target.value)}
                  placeholder="e.g. 0.0.0.0:11434"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  OLLAMA_KEEP_ALIVE override
                </label>
                <input
                  type="text"
                  value={envKeepAlive}
                  onChange={(e) => setEnvKeepAlive(e.target.value)}
                  placeholder="e.g. 5m, 15m, -1"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  OLLAMA_MODELS directory override
                </label>
                <input
                  type="text"
                  value={envModels}
                  onChange={(e) => setEnvModels(e.target.value)}
                  placeholder="e.g. D:\ollama-models"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Default UI keep_alive (Reset & Playground)
                </label>
                <input
                  type="text"
                  value={defaultKeepAlive}
                  onChange={(e) => setDefaultKeepAlive(e.target.value)}
                  placeholder="5m"
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingLocal}
                onClick={() => void handleSaveLocal()}
                className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {savingLocal ? 'Saving…' : 'Save Process Settings'}
              </button>
            </div>
          </div>
        </section>

        {/* General Preferences */}
        <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800/80 dark:bg-zinc-900/60">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Preferences</h2>

          <div className="mt-4 divide-y divide-zinc-200 dark:divide-zinc-800">
            <label className="flex cursor-pointer items-center justify-between py-3">
              <div>
                <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  Close window to system tray
                </div>
                <div className="text-[11px] text-zinc-500">
                  Keep monitoring and tray quick-controls alive when closing the main window.
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.closeToTray}
                onChange={(e) => void onUpdateSettings({ closeToTray: e.target.checked })}
                className="h-4 w-4 accent-indigo-600"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between py-3">
              <div>
                <div className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                  Check for model updates on startup
                </div>
                <div className="text-[11px] text-zinc-500">
                  Contacts <code className="font-mono">registry.ollama.ai</code> for installed
                  library models once after launch.
                </div>
              </div>
              <input
                type="checkbox"
                checked={config.checkUpdatesOnStartup}
                onChange={(e) =>
                  void onUpdateSettings({ checkUpdatesOnStartup: e.target.checked })
                }
                className="h-4 w-4 accent-indigo-600"
              />
            </label>

            <div className="grid grid-cols-1 gap-4 pt-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Active host poll interval (ms)
                </label>
                <input
                  type="number"
                  min={1000}
                  max={30000}
                  step={500}
                  value={config.pollIntervalMs}
                  onChange={(e) =>
                    void onUpdateSettings({ pollIntervalMs: Number(e.target.value) || 2000 })
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Background all-hosts poll interval (ms)
                </label>
                <input
                  type="number"
                  min={3000}
                  max={120000}
                  step={1000}
                  value={config.backgroundPollIntervalMs}
                  onChange={(e) =>
                    void onUpdateSettings({
                      backgroundPollIntervalMs: Number(e.target.value) || 10000,
                    })
                  }
                  className="w-full rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Add / Edit Host Modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                {form.id ? 'Edit Host' : 'Add Ollama Host'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitHost(e)} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Name
                  </label>
                  <input
                    required
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                    placeholder="e.g. Home GPU Rig"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
                <div className="flex items-end pb-1.5">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-700 dark:text-zinc-300">
                    <input
                      type="checkbox"
                      checked={form.isLocal}
                      onChange={(e) => setForm((f) => ({ ...f, isLocal: e.target.checked }))}
                      className="h-3.5 w-3.5 accent-indigo-600"
                    />
                    Local machine Ollama instance
                  </label>
                </div>
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Base URL
                </label>
                <input
                  required
                  type="text"
                  value={form.url}
                  onChange={(e) => setForm((f) => ({ ...f, url: e.target.value }))}
                  placeholder="http://100.x.y.z:11434 or https://ollama.example.com"
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                  Authentication
                </label>
                <select
                  value={form.authType}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, authType: e.target.value as AuthType }))
                  }
                  className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                >
                  <option value="none">None</option>
                  <option value="bearer">Bearer Token (API Key)</option>
                  <option value="basic">Basic Auth</option>
                  <option value="header">Custom Header</option>
                </select>
              </div>

              {form.authType === 'basic' && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Username
                  </label>
                  <input
                    type="text"
                    value={form.username || ''}
                    onChange={(e) => setForm((f) => ({ ...f, username: e.target.value }))}
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              )}

              {form.authType === 'header' && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    Header Name
                  </label>
                  <input
                    type="text"
                    value={form.customHeaderName || ''}
                    onChange={(e) => setForm((f) => ({ ...f, customHeaderName: e.target.value }))}
                    placeholder="e.g. X-API-Key"
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              )}

              {form.authType !== 'none' && (
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
                    {form.authType === 'bearer'
                      ? 'Token'
                      : form.authType === 'basic'
                        ? 'Password'
                        : 'Header Value'}{' '}
                    <span className="text-zinc-400">(stored encrypted with DPAPI)</span>
                  </label>
                  <input
                    type="password"
                    value={form.secret ?? ''}
                    onChange={(e) => setForm((f) => ({ ...f, secret: e.target.value }))}
                    placeholder={
                      editingHasSecret && form.secret === undefined
                        ? '•••••••• (unchanged — type to replace)'
                        : 'Enter secret value'
                    }
                    className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>
              )}

              {testResult && (
                <div
                  className={`rounded-lg px-3 py-2 text-[11px] ${
                    testResult.ok
                      ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                      : 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {testResult.text}
                </div>
              )}

              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={testing || !form.url.trim()}
                  onClick={() => void handleTest()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {testing ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Wifi className="h-3.5 w-3.5" />
                  )}
                  Test Connection
                </button>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                  >
                    Save Host
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteHostTarget)}
        title="Remove host?"
        description={`Remove "${deleteHostTarget?.name}" and its encrypted credentials?`}
        confirmLabel="Remove"
        destructive
        onCancel={() => setDeleteHostTarget(null)}
        onConfirm={() => {
          if (deleteHostTarget) {
            void onDeleteHost(deleteHostTarget.id);
          }
          setDeleteHostTarget(null);
        }}
      />
    </div>
  );
}
