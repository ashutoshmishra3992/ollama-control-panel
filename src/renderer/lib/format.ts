export function formatBytes(bytes: number | null | undefined, decimals = 1): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = bytes / Math.pow(k, i);
  return `${value.toFixed(i === 0 ? 0 : decimals)} ${sizes[i]}`;
}

export function formatSpeed(bytesPerSec: number | null | undefined): string {
  if (!bytesPerSec || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  return `${formatBytes(bytesPerSec, 1)}/s`;
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const sec = ms / 1000;
  if (sec < 60) return `${sec.toFixed(sec < 10 ? 2 : 1)} s`;
  const mins = Math.floor(sec / 60);
  const rem = Math.round(sec % 60);
  return `${mins}m ${rem}s`;
}

export function formatEta(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return '—';
  }
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ${s % 60}s`;
  const h = Math.floor(m / 60);
  return `${h}h ${m % 60}m`;
}

export function formatExpiryCountdown(expiresAt: string, nowMs: number): { label: string; pinned: boolean } {
  const ts = Date.parse(expiresAt);
  if (!Number.isFinite(ts)) return { label: '—', pinned: false };
  const diffSec = Math.round((ts - nowMs) / 1000);
  // Ollama uses far-future dates (e.g., year 2317) when keep_alive = -1
  if (diffSec > 86400 * 365) {
    return { label: 'Pinned', pinned: true };
  }
  if (diffSec <= 0) {
    return { label: 'Expiring…', pinned: false };
  }
  if (diffSec < 60) return { label: `${diffSec}s`, pinned: false };
  const m = Math.floor(diffSec / 60);
  const s = diffSec % 60;
  if (m < 60) return { label: `${m}m ${s.toString().padStart(2, '0')}s`, pinned: false };
  const h = Math.floor(m / 60);
  return { label: `${h}h ${m % 60}m`, pinned: false };
}

export function formatRelativeTime(isoDate: string): string {
  const ts = Date.parse(isoDate);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 86400 * 30) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function shortDigest(digest: string | null | undefined): string {
  if (!digest) return '—';
  const clean = digest.replace(/^sha256:/i, '');
  return clean.slice(0, 12);
}

/**
 * Splits inline `<think>...</think>` reasoning tags from assistant message content,
 * merging them with any native `message.thinking` field from Ollama.
 */
export function splitThinkingContent(
  rawContent: string,
  nativeThinking?: string
): { thinking: string; answer: string; isThinkingOpen: boolean } {
  const parts: string[] = [];
  if (nativeThinking && nativeThinking.trim()) {
    parts.push(nativeThinking);
  }

  let answer = rawContent;
  let isThinkingOpen = false;

  // Extract complete <think>...</think> blocks
  answer = answer.replace(/<think>([\s\S]*?)<\/think>/gi, (_match, inner: string) => {
    if (inner.trim()) parts.push(inner.trim());
    return '';
  });

  // Handle still-streaming unclosed <think> block
  const openIdx = answer.toLowerCase().indexOf('<think>');
  if (openIdx !== -1) {
    const tail = answer.slice(openIdx + 7);
    if (tail.trim()) parts.push(tail);
    answer = answer.slice(0, openIdx);
    isThinkingOpen = true;
  }

  return {
    thinking: parts.join('\n\n').trim(),
    answer: answer.replace(/^\s+/, ''),
    isThinkingOpen,
  };
}
