import { useState } from 'react';
import { Download, X } from 'lucide-react';

export function PullModelModal({
  open,
  hostName,
  onStartPull,
  onClose,
}: {
  open: boolean;
  hostName: string;
  onStartPull: (modelTag: string) => void;
  onClose: () => void;
}) {
  const [modelTag, setModelTag] = useState('');

  if (!open) return null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = modelTag.trim();
    if (!trimmed) return;
    onStartPull(trimmed);
    setModelTag('');
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="h-4 w-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Pull Model</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          Pull a model tag onto <span className="font-medium text-zinc-700 dark:text-zinc-200">{hostName}</span>.
          Leave off the tag to default to <code className="font-mono">:latest</code>.
        </p>

        <form onSubmit={submit} className="mt-4 space-y-4">
          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              Model tag
            </label>
            <input
              type="text"
              autoFocus
              value={modelTag}
              onChange={(e) => setModelTag(e.target.value)}
              placeholder="e.g. llama3.2:3b, qwen3:8b, deepseek-r1:7b"
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!modelTag.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              Start Pull
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
