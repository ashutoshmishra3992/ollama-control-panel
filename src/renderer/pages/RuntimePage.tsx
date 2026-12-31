import { useEffect, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  HardDrive,
  MemoryStick,
  Pin,
  Play,
  RefreshCw,
  RotateCcw,
  Square,
  Terminal,
  Trash2,
} from 'lucide-react';
import type {
  ActiveHostSnapshot,
  LocalServerStatus,
  OllamaHostConfig,
  SystemStats,
} from '../../shared/types';
import { formatBytes, formatExpiryCountdown } from '../lib/format';

export function RuntimePage({
  activeHost,
  snapshot,
  localStatus,
  systemStats,
  defaultKeepAlive,
  onRefresh,
  onStartLocal,
  onStopLocal,
  onKeepAliveAction,
  onOpenPlayground,
}: {
  activeHost: OllamaHostConfig;
  snapshot: ActiveHostSnapshot | null;
  localStatus: LocalServerStatus;
  systemStats: SystemStats | null;
  defaultKeepAlive: string;
  onRefresh: () => void;
  onStartLocal: () => void;
  onStopLocal: () => void;
  onKeepAliveAction: (modelName: string, keepAlive: string | number, label: string) => Promise<void>;
  onOpenPlayground: (modelName: string) => void;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyModel, setBusyModel] = useState<string | null>(null);
  const [showLogs, setShowLogs] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const handleAction = async (model: string, ka: string | number, label: string) => {
    setBusyModel(model);
    try {
      await onKeepAliveAction(model, ka, label);
    } finally {
      setBusyModel(null);
    }
  };

  const runningModels = snapshot?.online ? snapshot.runningModels : [];
  const totalVramAllocated = runningModels.reduce((acc, m) => acc + (m.size_vram || 0), 0);
  const totalModelFootprint = runningModels.reduce((acc, m) => acc + (m.size || 0), 0);
  const ramPct =
    systemStats && systemStats.memoryTotalBytes > 0
      ? Math.min(100, (systemStats.memoryUsedBytes / systemStats.memoryTotalBytes) * 100)
      : 0;

  return (
    <div className="flex h-full flex-col overflow-y-auto p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Runtime Monitor
          </h1>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <span className="font-medium text-zinc-700 dark:text-zinc-300">{activeHost.name}</span>
            <span className="font-mono text-[11px]">{activeHost.url}</span>
            {snapshot?.online && snapshot.version && (
              <>
                <span>•</span>
                <span className="font-mono text-[11px]">v{snapshot.version}</span>
              </>
            )}
            {snapshot?.online && snapshot.latencyMs !== null && (
              <>
                <span>•</span>
                <span className="font-mono text-[11px] tabular-nums">{snapshot.latencyMs} ms</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          {activeHost.isLocal && !snapshot?.online && (
            <button
              type="button"
              onClick={onStartLocal}
              disabled={localStatus.state === 'loading'}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              Start Local Ollama
            </button>
          )}
          {activeHost.isLocal && snapshot?.online && (
            <button
              type="button"
              onClick={onStopLocal}
              disabled={localStatus.state === 'loading'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:border-rose-500/50 hover:text-rose-600 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:text-rose-400"
            >
              <Square className="h-3 w-3" />
              Stop Server
            </button>
          )}
          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* Offline Banner */}
      {snapshot && !snapshot.online && (
        <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-800 dark:text-amber-200">
          <div className="font-medium">Unable to reach {activeHost.name}</div>
          <div className="mt-0.5 font-mono text-[11px] opacity-80">
            {snapshot.error || 'Server is offline or unreachable.'}
          </div>
          {activeHost.isLocal && localStatus.lastError && (
            <div className="mt-1 font-mono text-[11px] text-rose-600 dark:text-rose-300">
              Last local server error: {localStatus.lastError}
            </div>
          )}
        </div>
      )}

      {/* Local System Stats */}
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Local Machine Resources
          </h2>
          {!activeHost.isLocal && (
            <span className="text-[10px] text-zinc-400">
              Metrics reflect this local PC (remote host shows Ollama /api/ps below)
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          {/* CPU */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <Cpu className="h-3.5 w-3.5" />
                CPU Usage
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {systemStats ? `${systemStats.cpuPercent.toFixed(1)}%` : '—'}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-indigo-500 transition-all duration-500"
                style={{ width: `${systemStats?.cpuPercent ?? 0}%` }}
              />
            </div>
            <div className="mt-2 truncate font-mono text-[10px] text-zinc-500">
              {systemStats ? `${systemStats.cpuCores} threads • ${systemStats.cpuModel}` : 'Sampling…'}
            </div>
          </div>

          {/* RAM */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <MemoryStick className="h-3.5 w-3.5" />
                System RAM
              </span>
              <span className="font-mono text-sm font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                {systemStats ? `${ramPct.toFixed(0)}%` : '—'}
              </span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className="h-full rounded-full bg-sky-500 transition-all duration-500"
                style={{ width: `${ramPct}%` }}
              />
            </div>
            <div className="mt-2 font-mono text-[10px] tabular-nums text-zinc-500">
              {systemStats
                ? `${formatBytes(systemStats.memoryUsedBytes)} / ${formatBytes(systemStats.memoryTotalBytes)}`
                : 'Sampling…'}
            </div>
          </div>

          {/* GPU */}
          <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-900/60">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-xs font-medium text-zinc-500 dark:text-zinc-400">
                <HardDrive className="h-3.5 w-3.5" />
                GPU (nvidia-smi)
              </span>
              {systemStats?.gpuAvailable && systemStats.gpus[0] ? (
                <span className="font-mono text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {systemStats.gpus[0].utilizationPercent}%
                </span>
              ) : (
                <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-500 dark:bg-zinc-800">
                  N/A
                </span>
              )}
            </div>
            {systemStats?.gpuAvailable && systemStats.gpus[0] ? (
              <>
                <div className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className="h-full rounded-full bg-emerald-500 transition-all duration-500"
                    style={{
                      width: `${
                        systemStats.gpus[0].memoryTotalBytes > 0
                          ? (systemStats.gpus[0].memoryUsedBytes /
                              systemStats.gpus[0].memoryTotalBytes) *
                            100
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <div className="mt-2 flex items-center justify-between font-mono text-[10px] text-zinc-500">
                  <span className="truncate pr-2">{systemStats.gpus[0].name}</span>
                  <span className="shrink-0 tabular-nums">
                    {formatBytes(systemStats.gpus[0].memoryUsedBytes)} /{' '}
                    {formatBytes(systemStats.gpus[0].memoryTotalBytes)}
                    {systemStats.gpus[0].temperatureC !== null
                      ? ` • ${systemStats.gpus[0].temperatureC}°C`
                      : ''}
                  </span>
                </div>
              </>
            ) : (
              <div className="mt-3 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
                {systemStats?.gpuNote || 'No NVIDIA GPU telemetry detected on this system.'}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Loaded Models (/api/ps) */}
      <div className="mt-6">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Loaded Models ({runningModels.length})
          </h2>
          {runningModels.length > 0 && (
            <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-500">
              <span>
                Total: <span className="text-zinc-800 dark:text-zinc-200">{formatBytes(totalModelFootprint)}</span>
              </span>
              <span>
                VRAM: <span className="text-emerald-600 dark:text-emerald-400">{formatBytes(totalVramAllocated)}</span>
              </span>
            </div>
          )}
        </div>

        {runningModels.length === 0 ? (
          <div className="rounded-xl border border-dashed border-zinc-300 bg-zinc-50/50 p-10 text-center dark:border-zinc-800 dark:bg-zinc-900/30">
            <div className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              No models currently loaded in memory
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Send a prompt from the Playground or pull a model to warm it up.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {runningModels.map((model) => {
              const totalSize = model.size || 0;
              const vramSize = Math.min(totalSize, model.size_vram || 0);
              const ramSize = Math.max(0, totalSize - vramSize);
              const gpuPct = totalSize > 0 ? Math.round((vramSize / totalSize) * 100) : 0;
              const cpuPct = totalSize > 0 ? 100 - gpuPct : 0;
              const expiry = formatExpiryCountdown(model.expires_at, nowMs);
              const isBusy = busyModel === model.name;

              return (
                <div
                  key={model.name}
                  className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800/80 dark:bg-zinc-900/60"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="h-2 w-2 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]" />
                        <button
                          type="button"
                          onClick={() => onOpenPlayground(model.name)}
                          className="truncate font-mono text-sm font-semibold text-zinc-900 hover:text-indigo-500 dark:text-zinc-100 dark:hover:text-indigo-400"
                        >
                          {model.name}
                        </button>
                        {model.details?.quantization_level && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {model.details.quantization_level}
                          </span>
                        )}
                      </div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
                        <span>Footprint: {formatBytes(totalSize)}</span>
                        {model.context_length !== undefined && model.context_length > 0 && (
                          <span>Context: {model.context_length.toLocaleString()}</span>
                        )}
                        <span
                          className={`rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                            expiry.pinned
                              ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                              : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300'
                          }`}
                        >
                          {expiry.pinned ? '∞ Pinned' : `Expires in ${expiry.label}`}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(model.name, -1, 'Pinned forever')}
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-indigo-500/50 hover:text-indigo-600 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-indigo-400"
                        title="Keep model loaded indefinitely (keep_alive: -1)"
                      >
                        <Pin className="h-3 w-3" />
                        Pin
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleAction(
                            model.name,
                            defaultKeepAlive || '5m',
                            `Timer reset to ${defaultKeepAlive || '5m'}`
                          )
                        }
                        className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 hover:border-amber-500/50 hover:text-amber-600 disabled:opacity-40 dark:border-zinc-700 dark:text-zinc-300 dark:hover:text-amber-400"
                        title={`Reset keep_alive timer to ${defaultKeepAlive || '5m'}`}
                      >
                        <RotateCcw className="h-3 w-3" />
                        Reset
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleAction(model.name, 0, 'Unloaded')}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-500/20 disabled:opacity-40 dark:text-rose-400"
                        title="Unload model from memory immediately (keep_alive: 0)"
                      >
                        <Trash2 className="h-3 w-3" />
                        Unload
                      </button>
                    </div>
                  </div>

                  {/* GPU / CPU VRAM Split Bar */}
                  <div className="mt-4">
                    <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span className="text-emerald-600 dark:text-emerald-400">
                        GPU VRAM: {gpuPct}% ({formatBytes(vramSize)})
                      </span>
                      <span className="text-amber-600 dark:text-amber-400">
                        CPU RAM: {cpuPct}% ({formatBytes(ramSize)})
                      </span>
                    </div>
                    <div className="flex h-2.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-300"
                        style={{ width: `${gpuPct}%` }}
                      />
                      <div
                        className="h-full bg-amber-500 transition-all duration-300"
                        style={{ width: `${cpuPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible local server output (handy for debugging local spawns) */}
      {activeHost.isLocal && localStatus.recentLogs.length > 0 && (
        <div className="mt-6 rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/50">
          <button
            type="button"
            onClick={() => setShowLogs((v) => !v)}
            className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs font-medium text-zinc-700 dark:text-zinc-300"
          >
            <span className="flex items-center gap-2">
              <Terminal className="h-3.5 w-3.5 text-zinc-400" />
              Recent Local Process Output ({localStatus.recentLogs.length} lines)
            </span>
            {showLogs ? (
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-zinc-400" />
            )}
          </button>
          {showLogs && (
            <pre className="max-h-56 overflow-auto border-t border-zinc-200 bg-zinc-950 p-3 font-mono text-[10px] leading-relaxed text-zinc-300 dark:border-zinc-800">
              {localStatus.recentLogs.join('\n')}
            </pre>
          )}
        </div>
      )}
    </div>
  );
}
