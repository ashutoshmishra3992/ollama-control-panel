import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import type {
  ActiveHostSnapshot,
  ChatMessage,
  ChatMetrics,
  ChatStreamEvent,
  OllamaHostConfig,
} from '../../shared/types';
import { formatDurationMs, splitThinkingContent } from '../lib/format';

interface UiMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  thinking: string;
  metrics?: ChatMetrics;
  error?: string;
  aborted?: boolean;
  streaming?: boolean;
}

export function PlaygroundPage({
  activeHost,
  snapshot,
  selectedModel,
  defaultKeepAlive,
  onSelectModel,
}: {
  activeHost: OllamaHostConfig;
  snapshot: ActiveHostSnapshot | null;
  selectedModel: string;
  defaultKeepAlive: string;
  onSelectModel: (model: string) => void;
}) {
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [showParams, setShowParams] = useState(true);
  const [systemPrompt, setSystemPrompt] = useState('');
  const [temperature, setTemperature] = useState(0.7);
  const [topP, setTopP] = useState(0.9);
  const [numCtx, setNumCtx] = useState(4096);
  const [keepAlive, setKeepAlive] = useState(defaultKeepAlive || '5m');
  const [activeStreamId, setActiveStreamId] = useState<string | null>(null);
  const [expandedThinking, setExpandedThinking] = useState<Record<string, boolean>>({});

  const bottomRef = useRef<HTMLDivElement>(null);
  const activeMsgIdRef = useRef<string | null>(null);
  const streamIdRef = useRef<string | null>(null);

  const installedModels = snapshot?.online ? snapshot.installedModels : [];
  const runningSet = useMemo(
    () => new Set((snapshot?.online ? snapshot.runningModels : []).map((m) => m.name)),
    [snapshot]
  );

  // Auto-select first available model if none chosen
  useEffect(() => {
    if (!selectedModel && installedModels.length > 0) {
      const loaded = installedModels.find((m) => runningSet.has(m.name));
      onSelectModel((loaded || installedModels[0]).name);
    }
  }, [installedModels, onSelectModel, runningSet, selectedModel]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const unsub = window.ollamaAPI.onChatStream((ev: ChatStreamEvent) => {
      if (ev.streamId !== streamIdRef.current) return;
      const targetId = activeMsgIdRef.current;
      if (!targetId) return;

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== targetId) return m;
          return {
            ...m,
            content: m.content + ev.content,
            thinking: m.thinking + ev.thinking,
            streaming: !ev.done,
            metrics: ev.metrics || m.metrics,
            error: ev.error || m.error,
            aborted: ev.aborted || m.aborted,
          };
        })
      );

      if (ev.done) {
        streamIdRef.current = null;
        activeMsgIdRef.current = null;
        setActiveStreamId(null);
      }
    });
    return unsub;
  }, []);

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !selectedModel || activeStreamId || !snapshot?.online) return;

    const userMsg: UiMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      thinking: '',
    };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: UiMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      thinking: '',
      streaming: true,
    };

    const apiMessages: ChatMessage[] = [];
    if (systemPrompt.trim()) {
      apiMessages.push({ role: 'system', content: systemPrompt.trim() });
    }
    for (const m of messages) {
      if (!m.error) apiMessages.push({ role: m.role, content: m.content });
    }
    apiMessages.push({ role: 'user', content: text });

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    activeMsgIdRef.current = assistantId;

    const keepAliveValue: string | number =
      keepAlive.trim() === '-1' ? -1 : keepAlive.trim() === '0' ? 0 : keepAlive.trim() || '5m';

    try {
      const { streamId } = await window.ollamaAPI.startChatStream({
        hostId: activeHost.id,
        model: selectedModel,
        messages: apiMessages,
        options: {
          temperature,
          top_p: topP,
          num_ctx: numCtx,
        },
        keepAlive: keepAliveValue,
      });
      streamIdRef.current = streamId;
      setActiveStreamId(streamId);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                streaming: false,
                error: err instanceof Error ? err.message : String(err),
              }
            : m
        )
      );
      activeMsgIdRef.current = null;
    }
  };

  const handleStop = () => {
    if (activeStreamId) {
      void window.ollamaAPI.abortChatStream(activeStreamId);
    }
  };

  const handleClear = () => {
    if (activeStreamId) handleStop();
    setMessages([]);
    setExpandedThinking({});
  };

  const toggleThinking = (id: string, defaultOpen: boolean) => {
    setExpandedThinking((prev) => ({
      ...prev,
      [id]: !(prev[id] ?? defaultOpen),
    }));
  };

  return (
    <div className="flex h-full overflow-hidden">
      {/* Main Chat Pane */}
      <div className="flex flex-1 flex-col overflow-hidden">
        {/* Top bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-5 py-3 dark:border-zinc-800/80">
          <div className="flex items-center gap-2.5">
            <h1 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">Playground</h1>
            <select
              value={selectedModel}
              onChange={(e) => onSelectModel(e.target.value)}
              disabled={!snapshot?.online || installedModels.length === 0}
              className="rounded-lg border border-zinc-200 bg-white px-2.5 py-1 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {installedModels.length === 0 ? (
                <option value="">No models available</option>
              ) : (
                installedModels.map((m) => (
                  <option key={m.name} value={m.name}>
                    {runningSet.has(m.name) ? '● ' : ''}
                    {m.name}
                  </option>
                ))
              )}
            </select>
            <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:bg-zinc-800/80">
              Ephemeral session
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleClear}
              disabled={messages.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-40 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
            >
              <RotateCcw className="h-3 w-3" />
              Reset
            </button>
            <button
              type="button"
              onClick={() => setShowParams((v) => !v)}
              className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                showParams
                  ? 'border-indigo-500/40 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                  : 'border-zinc-200 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800'
              }`}
            >
              <SlidersHorizontal className="h-3 w-3" />
              Params
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
                Test {selectedModel || 'a model'} on {activeHost.name}
              </div>
              <p className="mt-1 max-w-sm text-xs text-zinc-500">
                Conversations live only in memory and clear on Reset or close. Reasoning blocks
                (&lt;think&gt;) and live token metrics appear automatically.
              </p>
            </div>
          ) : (
            <div className="mx-auto max-w-3xl space-y-4">
              {messages.map((msg) => {
                if (msg.role === 'user') {
                  return (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-tr-sm bg-indigo-600 px-4 py-2.5 text-xs leading-relaxed text-white">
                        {msg.content}
                      </div>
                    </div>
                  );
                }

                const parsed = splitThinkingContent(msg.content, msg.thinking);
                const hasThinking = parsed.thinking.length > 0;
                const defaultThinkOpen = Boolean(msg.streaming && parsed.isThinkingOpen);
                const isThinkOpen = expandedThinking[msg.id] ?? defaultThinkOpen;

                return (
                  <div key={msg.id} className="space-y-1.5">
                    <div className="rounded-2xl rounded-tl-sm border border-zinc-200 bg-white px-4 py-3 text-xs leading-relaxed text-zinc-800 dark:border-zinc-800/80 dark:bg-zinc-900/70 dark:text-zinc-200">
                      {/* Collapsible <think> block */}
                      {hasThinking && (
                        <div className="mb-2.5 overflow-hidden rounded-lg border border-zinc-200 bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-950/70">
                          <button
                            type="button"
                            onClick={() => toggleThinking(msg.id, defaultThinkOpen)}
                            className="flex w-full items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium text-zinc-500 hover:text-zinc-800 dark:text-zinc-400 dark:hover:text-zinc-200"
                          >
                            <Brain className="h-3 w-3 text-indigo-400" />
                            <span>
                              {msg.streaming && parsed.isThinkingOpen ? 'Thinking…' : 'Reasoning'}
                            </span>
                            {isThinkOpen ? (
                              <ChevronDown className="ml-auto h-3 w-3" />
                            ) : (
                              <ChevronRight className="ml-auto h-3 w-3" />
                            )}
                          </button>
                          {isThinkOpen && (
                            <div className="border-t border-zinc-200 px-3 py-2 font-mono text-[11px] whitespace-pre-wrap text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
                              {parsed.thinking}
                            </div>
                          )}
                        </div>
                      )}

                      {/* Answer */}
                      {parsed.answer ? (
                        <div className="whitespace-pre-wrap break-words">{parsed.answer}</div>
                      ) : msg.streaming ? (
                        <span className="inline-flex items-center gap-1 text-zinc-400">
                          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-indigo-500" />
                          Generating…
                        </span>
                      ) : null}

                      {msg.aborted && (
                        <div className="mt-2 text-[10px] font-medium text-amber-500">Stopped by user</div>
                      )}
                      {msg.error && (
                        <div className="mt-2 rounded bg-rose-500/10 px-2 py-1 font-mono text-[11px] text-rose-500">
                          {msg.error}
                        </div>
                      )}
                    </div>

                    {/* Live Metrics Footer */}
                    {msg.metrics && (
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 font-mono text-[10px] tabular-nums text-zinc-500">
                        <span>
                          TTFT:{' '}
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {formatDurationMs(msg.metrics.ttftMs)}
                          </span>
                        </span>
                        <span>
                          Eval:{' '}
                          <span className="text-emerald-600 dark:text-emerald-400">
                            {msg.metrics.evalTokPerSec !== null
                              ? `${msg.metrics.evalTokPerSec.toFixed(1)} tok/s`
                              : '—'}
                          </span>
                        </span>
                        <span>
                          Prompt:{' '}
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {msg.metrics.promptTokPerSec !== null
                              ? `${msg.metrics.promptTokPerSec.toFixed(1)} tok/s`
                              : '—'}
                          </span>
                        </span>
                        <span>
                          Tokens:{' '}
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {msg.metrics.promptEvalCount + msg.metrics.evalCount}
                          </span>{' '}
                          ({msg.metrics.promptEvalCount} in / {msg.metrics.evalCount} out)
                        </span>
                        <span>
                          Total:{' '}
                          <span className="text-zinc-700 dark:text-zinc-300">
                            {formatDurationMs(msg.metrics.totalDurationMs)}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={bottomRef} />
            </div>
          )}
        </div>

        {/* Input Composer */}
        <div className="border-t border-zinc-200 p-4 dark:border-zinc-800/80">
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend();
                }
              }}
              placeholder={
                snapshot?.online && selectedModel
                  ? 'Type a prompt… (Enter to send, Shift+Enter for newline)'
                  : 'Connect to a host and select a model first'
              }
              disabled={!snapshot?.online || !selectedModel}
              className="flex-1 resize-none rounded-xl border border-zinc-300 bg-white px-3.5 py-2.5 text-xs text-zinc-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            />
            {activeStreamId ? (
              <button
                type="button"
                onClick={handleStop}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-rose-600 px-4 text-xs font-medium text-white hover:bg-rose-500"
              >
                <Square className="h-3.5 w-3.5" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                disabled={!input.trim() || !selectedModel || !snapshot?.online}
                onClick={() => void handleSend()}
                className="flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 text-xs font-medium text-white hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Send className="h-3.5 w-3.5" />
                Send
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Parameter Sidebar */}
      {showParams && (
        <aside className="flex w-72 shrink-0 flex-col gap-5 overflow-y-auto border-l border-zinc-200 bg-zinc-50/70 p-4 dark:border-zinc-800/80 dark:bg-zinc-950/60">
          <div className="text-[11px] font-semibold tracking-wider text-zinc-500 uppercase">
            Generation Parameters
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              System Prompt
            </label>
            <textarea
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder="Optional instructions…"
              className="w-full resize-y rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">temperature</span>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {temperature.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">top_p</span>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {topP.toFixed(2)}
              </span>
            </div>
            <input
              type="range"
              min={0.05}
              max={1}
              step={0.05}
              value={topP}
              onChange={(e) => setTopP(Number(e.target.value))}
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between text-[11px]">
              <span className="font-medium text-zinc-600 dark:text-zinc-400">num_ctx</span>
              <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                {numCtx.toLocaleString()}
              </span>
            </div>
            <input
              type="range"
              min={512}
              max={32768}
              step={512}
              value={numCtx}
              onChange={(e) => setNumCtx(Number(e.target.value))}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-[11px] font-medium text-zinc-600 dark:text-zinc-400">
              keep_alive
            </label>
            <input
              type="text"
              value={keepAlive}
              onChange={(e) => setKeepAlive(e.target.value)}
              placeholder="5m, 10m, 0, -1"
              className="w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
            <div className="mt-1.5 flex gap-1">
              {['0', '5m', '30m', '-1'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setKeepAlive(preset)}
                  className={`rounded border px-2 py-0.5 font-mono text-[10px] ${
                    keepAlive === preset
                      ? 'border-indigo-500/50 bg-indigo-500/10 text-indigo-600 dark:text-indigo-300'
                      : 'border-zinc-200 text-zinc-500 hover:bg-zinc-100 dark:border-zinc-800 dark:hover:bg-zinc-800'
                  }`}
                >
                  {preset === '-1' ? '∞ (-1)' : preset}
                </button>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
