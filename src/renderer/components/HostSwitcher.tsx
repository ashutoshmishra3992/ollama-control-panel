import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Globe, Laptop, Plus } from 'lucide-react';
import type { HostStatusSnapshot, OllamaHostConfig } from '../../shared/types';

export function HostSwitcher({
  hosts,
  activeHostId,
  statuses,
  onSelect,
  onManageHosts,
}: {
  hosts: OllamaHostConfig[];
  activeHostId: string;
  statuses: Record<string, HostStatusSnapshot>;
  onSelect: (hostId: string) => void;
  onManageHosts: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const activeHost = hosts.find((h) => h.id === activeHostId) || hosts[0];
  const activeStatus = activeHost ? statuses[activeHost.id] : undefined;

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-left transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/90 dark:hover:border-zinc-700"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              activeStatus?.online
                ? 'bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.6)]'
                : 'bg-zinc-400 dark:bg-zinc-600'
            }`}
          />
          <div className="min-w-0">
            <div className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
              {activeHost?.name || 'Select Host'}
            </div>
            <div className="truncate font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
              {activeHost?.url.replace(/^https?:\/\//, '')}
            </div>
          </div>
        </div>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
      </button>

      {open && (
        <div className="absolute right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="max-h-60 overflow-y-auto p-1">
            {hosts.map((host) => {
              const st = statuses[host.id];
              const isSelected = host.id === activeHostId;
              return (
                <button
                  key={host.id}
                  type="button"
                  onClick={() => {
                    onSelect(host.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors ${
                    isSelected
                      ? 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                      : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800/80'
                  }`}
                >
                  {host.isLocal ? (
                    <Laptop className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  ) : (
                    <Globe className="h-3.5 w-3.5 shrink-0 opacity-70" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-xs font-medium">{host.name}</span>
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          st?.online ? 'bg-emerald-500' : 'bg-zinc-400 dark:bg-zinc-600'
                        }`}
                      />
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                      <span>{st?.online ? `${st.loadedCount} loaded` : 'offline'}</span>
                      {st?.online && st.latencyMs !== null && <span>{st.latencyMs}ms</span>}
                    </div>
                  </div>
                  {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
          </div>
          <div className="border-t border-zinc-200 p-1 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onManageHosts();
              }}
              className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <Plus className="h-3.5 w-3.5" />
              Manage hosts…
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
