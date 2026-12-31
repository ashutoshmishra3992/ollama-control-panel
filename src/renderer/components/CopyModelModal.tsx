import { useEffect, useState } from 'react';
import { Copy, X } from 'lucide-react';

export function CopyModelModal({
  open,
  sourceModel,
  onCopy,
  onClose,
}: {
  open: boolean;
  sourceModel: string | null;
  onCopy: (source: string, destination: string) => Promise<void>;
  onClose: () => void;
}) {
  const [destination, setDestination] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open && sourceModel) {
      setDestination(`${sourceModel}-copy`);
    }
  }, [open, sourceModel]);

  if (!open || !sourceModel) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const dest = destination.trim();
    if (!dest) return;
    setSubmitting(true);
    try {
      await onCopy(sourceModel, dest);
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-5 shadow-2xl dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Copy className="h-4 w-4 text-indigo-500" />
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Copy Model</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-500">Source</label>
            <div className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-2 font-mono text-xs text-zinc-700 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-300">
              {sourceModel}
            </div>
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              Destination tag
            </label>
            <input
              type="text"
              autoFocus
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!destination.trim() || submitting}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? 'Copying…' : 'Create Copy'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
