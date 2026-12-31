import { useEffect, useState } from 'react';
import { Check, Copy, Loader2, X } from 'lucide-react';
import type { OllamaInstalledModel, OllamaShowResponse } from '../../shared/types';
import { formatBytes, formatRelativeTime, shortDigest } from '../lib/format';

type TabId = 'overview' | 'template' | 'modelfile' | 'license' | 'raw';

export function ModelInspectDrawer({
  hostId,
  model,
  onClose,
  onCopyText,
}: {
  hostId: string;
  model: OllamaInstalledModel | null;
  onClose: () => void;
  onCopyText: (text: string, label: string) => void;
}) {
  const [data, setData] = useState<OllamaShowResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>('overview');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (!model) {
      setData(null);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setTab('overview');
    window.ollamaAPI
      .showModel(hostId, model.name)
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [hostId, model]);

  if (!model) return null;

  const handleCopy = (text: string, key: string, label: string) => {
    onCopyText(text, label);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'template', label: 'Template' },
    { id: 'modelfile', label: 'Modelfile' },
    { id: 'license', label: 'License' },
    { id: 'raw', label: 'Raw JSON' },
  ];

  const details = data?.details || model.details;
  const infoEntries = data?.model_info ? Object.entries(data.model_info) : [];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[1px]">
      <div className="flex h-full w-full max-w-2xl flex-col border-l border-zinc-200 bg-white shadow-2xl dark:border-zinc-800 dark:bg-zinc-950">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <div className="min-w-0">
            <h2 className="truncate font-mono text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {model.name}
            </h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
              <span className="font-mono tabular-nums">{formatBytes(model.size)}</span>
              <span>•</span>
              <span className="font-mono">{details?.parameter_size || '—'}</span>
              <span>•</span>
              <span className="font-mono">{details?.quantization_level || '—'}</span>
              <span>•</span>
              <span>Updated {formatRelativeTime(model.modified_at)}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-zinc-200 px-5 pt-2 dark:border-zinc-800">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'border-indigo-500 text-indigo-600 dark:text-indigo-400'
                  : 'border-transparent text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="flex h-40 items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Inspecting model metadata…
            </div>
          ) : error ? (
            <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-600 dark:text-rose-300">
              Failed to load model details: {error}
            </div>
          ) : (
            <>
              {tab === 'overview' && (
                <div className="space-y-5">
                  {/* Capabilities */}
                  {data?.capabilities && data.capabilities.length > 0 && (
                    <div>
                      <div className="mb-2 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                        Capabilities
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {data.capabilities.map((cap) => (
                          <span
                            key={cap}
                            className="rounded-md border border-indigo-500/20 bg-indigo-500/10 px-2 py-0.5 font-mono text-[11px] text-indigo-600 dark:text-indigo-300"
                          >
                            {cap}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Metadata Grid */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                    {[
                      { label: 'Family', value: details?.family || '—' },
                      { label: 'Format', value: details?.format || '—' },
                      { label: 'Quantization', value: details?.quantization_level || '—' },
                      { label: 'Parameters', value: details?.parameter_size || '—' },
                      { label: 'Size', value: formatBytes(model.size) },
                      { label: 'Digest', value: shortDigest(model.digest) },
                    ].map((item) => (
                      <div
                        key={item.label}
                        className="rounded-lg border border-zinc-200 bg-zinc-50/70 p-2.5 dark:border-zinc-800 dark:bg-zinc-900/60"
                      >
                        <div className="text-[10px] text-zinc-500">{item.label}</div>
                        <div className="mt-0.5 truncate font-mono text-xs font-medium text-zinc-900 dark:text-zinc-100">
                          {item.value}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Runtime parameters */}
                  {data?.parameters && (
                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <span className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                          Parameters
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(data.parameters || '', 'params', 'Parameters')}
                          className="inline-flex items-center gap-1 text-[11px] text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
                        >
                          {copiedKey === 'params' ? (
                            <Check className="h-3 w-3 text-emerald-500" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          Copy
                        </button>
                      </div>
                      <pre className="overflow-x-auto rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-mono text-[11px] leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
                        {data.parameters.trim()}
                      </pre>
                    </div>
                  )}

                  {/* Architecture model_info */}
                  {infoEntries.length > 0 && (
                    <div>
                      <div className="mb-2 text-[11px] font-medium tracking-wider text-zinc-500 uppercase">
                        Model Info
                      </div>
                      <div className="overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-800">
                        <table className="w-full text-left text-[11px]">
                          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                            {infoEntries.slice(0, 40).map(([k, v]) => (
                              <tr key={k} className="bg-white dark:bg-zinc-900/40">
                                <td className="px-3 py-1.5 font-mono text-zinc-500">{k}</td>
                                <td className="max-w-xs truncate px-3 py-1.5 font-mono text-zinc-800 dark:text-zinc-200">
                                  {typeof v === 'object' ? JSON.stringify(v) : String(v)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {tab === 'template' && (
                <CodeBlock
                  value={data?.template || 'No template defined.'}
                  copied={copiedKey === 'template'}
                  onCopy={() => handleCopy(data?.template || '', 'template', 'Template')}
                />
              )}

              {tab === 'modelfile' && (
                <CodeBlock
                  value={data?.modelfile || 'No Modelfile available.'}
                  copied={copiedKey === 'modelfile'}
                  onCopy={() => handleCopy(data?.modelfile || '', 'modelfile', 'Modelfile')}
                />
              )}

              {tab === 'license' && (
                <CodeBlock
                  value={data?.license || 'No license text provided.'}
                  copied={copiedKey === 'license'}
                  onCopy={() => handleCopy(data?.license || '', 'license', 'License')}
                />
              )}

              {tab === 'raw' && (
                <CodeBlock
                  value={JSON.stringify({ model, show: data }, null, 2)}
                  copied={copiedKey === 'raw'}
                  onCopy={() =>
                    handleCopy(JSON.stringify({ model, show: data }, null, 2), 'raw', 'Raw JSON')
                  }
                />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function CodeBlock({
  value,
  copied,
  onCopy,
}: {
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div>
      <div className="mb-2 flex justify-end">
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-words rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 font-mono text-[11px] leading-relaxed text-zinc-800 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200">
        {value}
      </pre>
    </div>
  );
}
