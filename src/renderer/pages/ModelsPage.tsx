import { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  CheckCircle2,
  Copy,
  Download,
  Eye,
  Loader2,
  SquareTerminal,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActiveHostSnapshot,
  ModelUpdateInfo,
  OllamaHostConfig,
  OllamaInstalledModel,
  PullProgressEvent,
} from '../../shared/types';
import { formatBytes, formatEta, formatRelativeTime, formatSpeed, shortDigest } from '../lib/format';
import { PullModelModal } from '../components/PullModelModal';
import { CopyModelModal } from '../components/CopyModelModal';
import { ModelInspectDrawer } from '../components/ModelInspectDrawer';
import { ConfirmDialog } from '../components/ConfirmDialog';

export function ModelsPage({
  activeHost,
  snapshot,
  updateMap,
  checkingUpdates,
  activePulls,
  onCheckUpdates,
  onStartPull,
  onCancelPull,
  onCopyModel,
  onDeleteModel,
  onOpenPlayground,
  onCopyText,
}: {
  activeHost: OllamaHostConfig;
  snapshot: ActiveHostSnapshot | null;
  updateMap: Record<string, ModelUpdateInfo>;
  checkingUpdates: boolean;
  activePulls: Record<string, PullProgressEvent>;
  onCheckUpdates: () => void;
  onStartPull: (modelTag: string) => void;
  onCancelPull: (pullId: string) => void;
  onCopyModel: (source: string, destination: string) => Promise<void>;
  onDeleteModel: (modelName: string) => Promise<void>;
  onOpenPlayground: (modelName: string) => void;
  onCopyText: (text: string, label: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [pullOpen, setPullOpen] = useState(false);
  const [copySource, setCopySource] = useState<string | null>(null);
  const [inspectModel, setInspectModel] = useState<OllamaInstalledModel | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);

  const installedModels = snapshot?.online ? snapshot.installedModels : [];
  const runningSet = useMemo(
    () => new Set((snapshot?.online ? snapshot.runningModels : []).map((m) => m.name)),
    [snapshot]
  );

  const filteredModels = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = [...installedModels].sort((a, b) => a.name.localeCompare(b.name));
    if (!q) return list;
    return list.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.details?.family?.toLowerCase().includes(q) ||
        m.details?.parameter_size?.toLowerCase().includes(q) ||
        m.details?.quantization_level?.toLowerCase().includes(q)
    );
  }, [installedModels, search]);

  const totalDiskBytes = installedModels.reduce((sum, m) => sum + (m.size || 0), 0);
  const updatesAvailableCount = Object.values(updateMap).filter(
    (u) => u.status === 'update-available'
  ).length;
  const pullList = Object.values(activePulls).filter((p) => p.hostId === activeHost.id);

  return (
    <div className="flex h-full flex-col overflow-hidden p-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Models
          </h1>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-[11px] tabular-nums text-zinc-500 dark:text-zinc-400">
            <span>{installedModels.length} installed</span>
            <span>•</span>
            <span>{formatBytes(totalDiskBytes)} total disk</span>
            {updatesAvailableCount > 0 && (
              <>
                <span>•</span>
                <span className="text-amber-600 dark:text-amber-400">
                  {updatesAvailableCount} update{updatesAvailableCount > 1 ? 's' : ''} available
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={!snapshot?.online || checkingUpdates || installedModels.length === 0}
            onClick={onCheckUpdates}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            {checkingUpdates ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Check Updates
          </button>
          <button
            type="button"
            disabled={!snapshot?.online}
            onClick={() => setPullOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Download className="h-3.5 w-3.5" />
            Pull Model
          </button>
        </div>
      </div>

      {/* Active Pull Progress Cards */}
      {pullList.length > 0 && (
        <div className="mt-4 space-y-2">
          {pullList.map((pull) => {
            const pct =
              pull.total && pull.total > 0 && typeof pull.completed === 'number'
                ? Math.min(100, Math.round((pull.completed / pull.total) * 100))
                : null;
            return (
              <div
                key={pull.pullId}
                className="rounded-xl border border-indigo-500/30 bg-indigo-500/5 px-4 py-3 dark:bg-indigo-500/10"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-indigo-500" />
                    <span className="truncate font-mono text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                      {pull.model}
                    </span>
                    <span className="truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                      {pull.status}
                    </span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-zinc-600 dark:text-zinc-300">
                    {pct !== null && <span>{pct}%</span>}
                    {pull.speedBps ? <span>{formatSpeed(pull.speedBps)}</span> : null}
                    {pull.etaSec !== null && pull.etaSec !== undefined ? (
                      <span>ETA {formatEta(pull.etaSec)}</span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => onCancelPull(pull.pullId)}
                      className="rounded p-1 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-500"
                      title="Cancel pull"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                  <div
                    className={`h-full rounded-full bg-indigo-500 transition-all duration-150 ${
                      pct === null ? 'w-1/3 animate-pulse' : ''
                    }`}
                    style={pct !== null ? { width: `${pct}%` } : undefined}
                  />
                </div>
                {pull.total && typeof pull.completed === 'number' ? (
                  <div className="mt-1 font-mono text-[10px] tabular-nums text-zinc-500">
                    {formatBytes(pull.completed)} / {formatBytes(pull.total)}
                    {pull.digest ? ` • ${shortDigest(pull.digest)}` : ''}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      )}

      {/* Search bar */}
      <div className="relative mt-4">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by name, family, parameter size, quantization…"
          className="w-full rounded-lg border border-zinc-200 bg-white py-2 pr-3 pl-9 text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-800 dark:bg-zinc-900/80 dark:text-zinc-100"
        />
      </div>

      {/* Table */}
      <div className="mt-4 flex-1 overflow-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800/80 dark:bg-zinc-900/40">
        {!snapshot?.online ? (
          <div className="flex h-48 items-center justify-center text-xs text-zinc-500">
            Host is offline. Connect or start {activeHost.name} to manage models.
          </div>
        ) : filteredModels.length === 0 ? (
          <div className="flex h-48 flex-col items-center justify-center gap-2 text-xs text-zinc-500">
            <span>{search ? 'No models match your filter.' : 'No models installed on this host yet.'}</span>
            {!search && (
              <button
                type="button"
                onClick={() => setPullOpen(true)}
                className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
              >
                <Download className="h-3.5 w-3.5" />
                Pull your first model
              </button>
            )}
          </div>
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 border-b border-zinc-200 bg-zinc-50 text-[10px] font-semibold tracking-wider text-zinc-500 uppercase dark:border-zinc-800 dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-2.5">Model</th>
                <th className="px-3 py-2.5">Details</th>
                <th className="px-3 py-2.5">Size</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Modified</th>
                <th className="px-4 py-2.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 text-xs dark:divide-zinc-800/70">
              {filteredModels.map((model) => {
                const isLoaded = runningSet.has(model.name);
                const updateInfo = updateMap[model.name];

                return (
                  <tr
                    key={model.name}
                    className="group transition-colors hover:bg-zinc-50 dark:hover:bg-zinc-900/80"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            isLoaded
                              ? 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.6)]'
                              : 'bg-zinc-300 dark:bg-zinc-700'
                          }`}
                          title={isLoaded ? 'Loaded in memory' : 'On disk'}
                        />
                        <button
                          type="button"
                          onClick={() => setInspectModel(model)}
                          className="font-mono font-medium text-zinc-900 hover:text-indigo-500 dark:text-zinc-100 dark:hover:text-indigo-400"
                        >
                          {model.name}
                        </button>
                      </div>
                      <div className="mt-0.5 pl-3.5 font-mono text-[10px] text-zinc-400">
                        {shortDigest(model.digest)}
                      </div>
                    </td>

                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap gap-1">
                        {model.details?.family && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {model.details.family}
                          </span>
                        )}
                        {model.details?.parameter_size && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {model.details.parameter_size}
                          </span>
                        )}
                        {model.details?.quantization_level && (
                          <span className="rounded bg-zinc-100 px-1.5 py-0.5 font-mono text-[10px] text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                            {model.details.quantization_level}
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-3 py-2.5 font-mono text-[11px] tabular-nums text-zinc-700 dark:text-zinc-300">
                      {formatBytes(model.size)}
                    </td>

                    <td className="px-3 py-2.5">
                      {updateInfo?.status === 'update-available' ? (
                        <button
                          type="button"
                          onClick={() => onStartPull(model.name)}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-700 hover:bg-amber-500/25 dark:text-amber-300"
                          title="Click to pull latest digest"
                        >
                          <ArrowUpCircle className="h-3 w-3" />
                          Update
                        </button>
                      ) : updateInfo?.status === 'up-to-date' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="h-3 w-3" />
                          Latest
                        </span>
                      ) : updateInfo?.status === 'skipped' ? (
                        <span
                          className="rounded-full bg-zinc-100 px-2 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-800"
                          title={updateInfo.message}
                        >
                          Local
                        </span>
                      ) : updateInfo?.status === 'error' ? (
                        <span
                          className="rounded-full bg-rose-500/10 px-2 py-0.5 text-[10px] text-rose-500"
                          title={updateInfo.message}
                        >
                          Check failed
                        </span>
                      ) : isLoaded ? (
                        <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-600 dark:text-emerald-400">
                          Loaded
                        </span>
                      ) : (
                        <span className="text-[10px] text-zinc-400">—</span>
                      )}
                    </td>

                    <td className="px-3 py-2.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                      {formatRelativeTime(model.modified_at)}
                    </td>

                    <td className="px-4 py-2.5">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenPlayground(model.name)}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-indigo-500/10 hover:text-indigo-600 dark:hover:text-indigo-400"
                          title="Test in Playground"
                        >
                          <SquareTerminal className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setInspectModel(model)}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                          title="Inspect model"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setCopySource(model.name)}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-200/70 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                          title="Copy model"
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(model.name)}
                          className="rounded-md p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-500"
                          title="Delete model"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Modals & Drawers */}
      <PullModelModal
        open={pullOpen}
        hostName={activeHost.name}
        onStartPull={onStartPull}
        onClose={() => setPullOpen(false)}
      />

      <CopyModelModal
        open={Boolean(copySource)}
        sourceModel={copySource}
        onCopy={onCopyModel}
        onClose={() => setCopySource(null)}
      />

      <ModelInspectDrawer
        hostId={activeHost.id}
        model={inspectModel}
        onClose={() => setInspectModel(null)}
        onCopyText={onCopyText}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete model?"
        description={`Remove "${deleteTarget}" from ${activeHost.name}? This cannot be undone and you will need to pull it again to use it.`}
        confirmLabel="Delete"
        destructive
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void onDeleteModel(deleteTarget);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
