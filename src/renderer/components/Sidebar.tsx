import {
  Activity,
  Box,
  SquareTerminal,
  Monitor,
  Moon,
  Play,
  RotateCw,
  Server,
  Square,
  Sun,
} from 'lucide-react';
import type {
  HostStatusSnapshot,
  LocalServerStatus,
  NavSection,
  OllamaHostConfig,
  ThemeMode,
} from '../../shared/types';
import { HostSwitcher } from './HostSwitcher';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Activity }> = [
  { id: 'runtime', label: 'Runtime', icon: Activity },
  { id: 'models', label: 'Models', icon: Box },
  { id: 'playground', label: 'Playground', icon: SquareTerminal },
  { id: 'hosts', label: 'Hosts & Settings', icon: Server },
];

export function Sidebar({
  activeSection,
  onNavigate,
  hosts,
  activeHostId,
  hostStatuses,
  localStatus,
  theme,
  onSelectHost,
  onThemeChange,
  onStartLocal,
  onStopLocal,
  onRestartLocal,
  activeLoadedCount,
  activeInstalledCount,
}: {
  activeSection: NavSection;
  onNavigate: (section: NavSection) => void;
  hosts: OllamaHostConfig[];
  activeHostId: string;
  hostStatuses: Record<string, HostStatusSnapshot>;
  localStatus: LocalServerStatus;
  theme: ThemeMode;
  onSelectHost: (hostId: string) => void;
  onThemeChange: (theme: ThemeMode) => void;
  onStartLocal: () => void;
  onStopLocal: () => void;
  onRestartLocal: () => void;
  activeLoadedCount: number;
  activeInstalledCount: number;
}) {
  const isLocalLoading = localStatus.state === 'loading';
  const isLocalRunning = localStatus.state === 'running';

  return (
    <aside className="flex h-full w-60 shrink-0 flex-col border-r border-zinc-200 bg-zinc-100/70 dark:border-zinc-800/80 dark:bg-zinc-950">
      {/* Brand */}
      <div className="flex items-center gap-2.5 border-b border-zinc-200 px-3.5 py-3 dark:border-zinc-800/80">
        <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-zinc-900 text-emerald-400 ring-1 ring-zinc-700/80 dark:bg-zinc-900">
          <div className="h-2.5 w-2.5 rounded-full bg-current shadow-[0_0_8px_currentColor]" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Ollama Control
          </div>
          <div className="font-mono text-[10px] text-zinc-500">Desktop Panel</div>
        </div>
      </div>

      {/* Host Switcher */}
      <div className="px-3 pt-3 pb-2">
        <div className="mb-1.5 px-0.5 text-[10px] font-medium tracking-wider text-zinc-500 uppercase">
          Active Host
        </div>
        <HostSwitcher
          hosts={hosts}
          activeHostId={activeHostId}
          statuses={hostStatuses}
          onSelect={onSelectHost}
          onManageHosts={() => onNavigate('hosts')}
        />
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
          const active = activeSection === id;
          const badge =
            id === 'runtime' && activeLoadedCount > 0
              ? activeLoadedCount
              : id === 'models' && activeInstalledCount > 0
                ? activeInstalledCount
                : null;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onNavigate(id)}
              className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors ${
                active
                  ? 'bg-white text-zinc-900 shadow-xs ring-1 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-100 dark:ring-zinc-800'
                  : 'text-zinc-600 hover:bg-zinc-200/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-900/60 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className={`h-4 w-4 ${active ? 'text-indigo-500' : 'opacity-75'}`} />
                {label}
              </span>
              {badge !== null && (
                <span
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] tabular-nums ${
                    active
                      ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                      : 'bg-zinc-200/80 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
                  }`}
                >
                  {badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Local Server Quick Controls */}
      <div className="border-t border-zinc-200 p-3 dark:border-zinc-800/80">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-[10px] font-medium tracking-wider text-zinc-500 uppercase">
            Local Server
          </span>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-mono text-[10px] font-medium ${
              localStatus.state === 'running'
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : localStatus.state === 'loading'
                  ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
                  : localStatus.state === 'error'
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                localStatus.state === 'running'
                  ? 'bg-emerald-500'
                  : localStatus.state === 'loading'
                    ? 'animate-pulse bg-amber-500'
                    : localStatus.state === 'error'
                      ? 'bg-rose-500'
                      : 'bg-zinc-400 dark:bg-zinc-500'
              }`}
            />
            {localStatus.state}
          </span>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={isLocalRunning || isLocalLoading}
            onClick={onStartLocal}
            className="flex items-center justify-center gap-1 rounded-md border border-zinc-200 bg-white py-1.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-emerald-500/50 hover:text-emerald-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-emerald-500/50 dark:hover:text-emerald-400"
            title="Start local ollama serve"
          >
            <Play className="h-3 w-3" />
            Start
          </button>
          <button
            type="button"
            disabled={!isLocalRunning || isLocalLoading}
            onClick={onStopLocal}
            className="flex items-center justify-center gap-1 rounded-md border border-zinc-200 bg-white py-1.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-rose-500/50 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-rose-500/50 dark:hover:text-rose-400"
            title="Stop local Ollama"
          >
            <Square className="h-3 w-3" />
            Stop
          </button>
          <button
            type="button"
            disabled={isLocalLoading}
            onClick={onRestartLocal}
            className="flex items-center justify-center gap-1 rounded-md border border-zinc-200 bg-white py-1.5 text-[11px] font-medium text-zinc-700 transition-colors hover:border-amber-500/50 hover:text-amber-600 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-amber-500/50 dark:hover:text-amber-400"
            title="Restart local Ollama"
          >
            <RotateCw className={`h-3 w-3 ${isLocalLoading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        {/* Theme Switcher */}
        <div className="mt-3 flex items-center justify-between border-t border-zinc-200 pt-2.5 dark:border-zinc-800/80">
          <span className="text-[10px] font-medium text-zinc-500">Theme</span>
          <div className="flex rounded-md border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            {(
              [
                { id: 'light', icon: Sun, title: 'Light' },
                { id: 'dark', icon: Moon, title: 'Dark' },
                { id: 'system', icon: Monitor, title: 'System' },
              ] as const
            ).map(({ id, icon: Icon, title }) => (
              <button
                key={id}
                type="button"
                title={title}
                onClick={() => onThemeChange(id)}
                className={`rounded px-1.5 py-1 transition-colors ${
                  theme === id
                    ? 'bg-white text-zinc-900 shadow-xs dark:bg-zinc-800 dark:text-zinc-100'
                    : 'text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300'
                }`}
              >
                <Icon className="h-3 w-3" />
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
