import { randomUUID } from 'node:crypto';
import type {
  ChatMessage,
  ChatMetrics,
  ChatOptions,
  ChatStreamEvent,
  ModelUpdateInfo,
  OllamaHostConfig,
  OllamaInstalledModel,
  OllamaRunningModel,
  OllamaShowResponse,
  PullProgressEvent,
  SaveHostInput,
} from '../shared/types';
import { store } from './store';

const activePulls = new Map<string, AbortController>();
const activeChats = new Map<string, AbortController>();

function buildHeaders(host: OllamaHostConfig, secretOverride?: string): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const secret = secretOverride !== undefined ? secretOverride : store.getHostSecret(host.id);
  if (!secret || host.authType === 'none') return headers;

  if (host.authType === 'bearer') {
    headers.Authorization = `Bearer ${secret}`;
  } else if (host.authType === 'basic') {
    const token = Buffer.from(`${host.username || ''}:${secret}`).toString('base64');
    headers.Authorization = `Basic ${token}`;
  } else if (host.authType === 'header' && host.customHeaderName) {
    headers[host.customHeaderName] = secret;
  }
  return headers;
}

function getHostOrThrow(hostId: string): OllamaHostConfig {
  const host = store.getHost(hostId);
  if (!host) throw new Error(`Host not found: ${hostId}`);
  return host;
}

async function fetchJson<T>(
  host: OllamaHostConfig,
  path: string,
  init?: RequestInit & { timeoutMs?: number; secretOverride?: string }
): Promise<{ data: T; latencyMs: number }> {
  const timeoutMs = init?.timeoutMs ?? 8000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const start = performance.now();
  try {
    const res = await fetch(`${host.url}${path}`, {
      ...init,
      headers: {
        ...buildHeaders(host, init?.secretOverride),
        ...(init?.headers || {}),
      },
      signal: controller.signal,
    });
    const latencyMs = Math.round(performance.now() - start);
    if (!res.ok) {
      let bodyText = '';
      try {
        bodyText = await res.text();
      } catch {
        // ignore
      }
      throw new Error(`HTTP ${res.status}${bodyText ? `: ${bodyText.slice(0, 200)}` : ''}`);
    }
    const text = await res.text();
    const data = (text ? JSON.parse(text) : {}) as T;
    return { data, latencyMs };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Timed out after ${Math.round(timeoutMs / 1000)}s`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function pingVersion(
  host: OllamaHostConfig,
  timeoutMs = 3000,
  secretOverride?: string
): Promise<{ version: string; latencyMs: number }> {
  const { data, latencyMs } = await fetchJson<{ version: string }>(host, '/api/version', {
    method: 'GET',
    timeoutMs,
    secretOverride,
  });
  return { version: data.version || 'unknown', latencyMs };
}

export async function testHostConnection(
  input: SaveHostInput
): Promise<{ ok: boolean; version: string | null; latencyMs: number | null; error: string | null }> {
  const existingSecret = input.id && input.secret === undefined ? store.getHostSecret(input.id) : input.secret;
  const url = input.url.trim().replace(/\/+$/, '');
  const normalizedUrl = /^https?:\/\//i.test(url) ? url : `http://${url}`;
  const tempHost: OllamaHostConfig = {
    id: input.id || 'temp',
    name: input.name,
    url: normalizedUrl,
    isLocal: input.isLocal,
    authType: input.authType,
    username: input.username,
    customHeaderName: input.customHeaderName,
  };
  try {
    const { version, latencyMs } = await pingVersion(tempHost, 5000, existingSecret || '');
    return { ok: true, version, latencyMs, error: null };
  } catch (err) {
    return {
      ok: false,
      version: null,
      latencyMs: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function listInstalledModels(hostId: string): Promise<OllamaInstalledModel[]> {
  const host = getHostOrThrow(hostId);
  const { data } = await fetchJson<{ models?: OllamaInstalledModel[] }>(host, '/api/tags', {
    method: 'GET',
    timeoutMs: 8000,
  });
  return Array.isArray(data.models) ? data.models : [];
}

export async function listRunningModels(hostId: string): Promise<OllamaRunningModel[]> {
  const host = getHostOrThrow(hostId);
  const { data } = await fetchJson<{ models?: OllamaRunningModel[] }>(host, '/api/ps', {
    method: 'GET',
    timeoutMs: 6000,
  });
  return Array.isArray(data.models) ? data.models : [];
}

export async function showModel(hostId: string, model: string): Promise<OllamaShowResponse> {
  const host = getHostOrThrow(hostId);
  const { data } = await fetchJson<OllamaShowResponse>(host, '/api/show', {
    method: 'POST',
    body: JSON.stringify({ model, verbose: false }),
    timeoutMs: 12000,
  });
  return data;
}

export async function copyModel(hostId: string, source: string, destination: string): Promise<void> {
  const host = getHostOrThrow(hostId);
  await fetchJson(host, '/api/copy', {
    method: 'POST',
    body: JSON.stringify({ source, destination }),
    timeoutMs: 15000,
  });
}

export async function deleteModel(hostId: string, model: string): Promise<void> {
  const host = getHostOrThrow(hostId);
  await fetchJson(host, '/api/delete', {
    method: 'DELETE',
    body: JSON.stringify({ model }),
    timeoutMs: 15000,
  });
}

export async function setModelKeepAlive(
  hostId: string,
  model: string,
  keepAlive: string | number
): Promise<void> {
  const host = getHostOrThrow(hostId);
  await fetchJson(host, '/api/generate', {
    method: 'POST',
    body: JSON.stringify({ model, prompt: '', keep_alive: keepAlive }),
    timeoutMs: 30000,
  });
}

function normalizeDigest(digest: string | null | undefined): string {
  if (!digest) return '';
  return digest.trim().toLowerCase().replace(/^sha256:/, '');
}

function parseRegistryTarget(
  modelName: string
): { namespace: string; repo: string; tag: string } | null {
  const [namePart, tagPart] = modelName.split(':');
  const tag = tagPart?.trim() || 'latest';
  if (!namePart) return null;
  const segments = namePart.split('/');
  if (segments.length === 1) {
    return { namespace: 'library', repo: segments[0], tag };
  }
  if (segments.length === 2) {
    // Skip custom registry hosts like hf.co/user or localhost:5000/model
    if (segments[0].includes('.') || segments[0] === 'localhost') return null;
    return { namespace: segments[0], repo: segments[1], tag };
  }
  return null;
}

export async function checkModelUpdates(
  hostId: string,
  modelNames?: string[]
): Promise<Record<string, ModelUpdateInfo>> {
  const installed = await listInstalledModels(hostId);
  const targets =
    modelNames && modelNames.length > 0
      ? installed.filter((m) => modelNames.includes(m.name))
      : installed;

  const results: Record<string, ModelUpdateInfo> = {};

  await Promise.all(
    targets.map(async (model) => {
      const parsed = parseRegistryTarget(model.name);
      if (!parsed) {
        results[model.name] = {
          name: model.name,
          status: 'skipped',
          localDigest: model.digest,
          remoteDigest: null,
          message: 'Custom or non-library registry model',
          checkedAt: Date.now(),
        };
        return;
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const manifestUrl = `https://registry.ollama.ai/v2/${parsed.namespace}/${parsed.repo}/manifests/${parsed.tag}`;
        const res = await fetch(manifestUrl, {
          method: 'GET',
          headers: {
            Accept: 'application/vnd.docker.distribution.manifest.v2+json',
          },
          signal: controller.signal,
        });
        if (res.status === 404) {
          results[model.name] = {
            name: model.name,
            status: 'skipped',
            localDigest: model.digest,
            remoteDigest: null,
            message: 'Not found in Ollama registry (local/custom model)',
            checkedAt: Date.now(),
          };
          return;
        }
        if (!res.ok) {
          results[model.name] = {
            name: model.name,
            status: 'error',
            localDigest: model.digest,
            remoteDigest: null,
            message: `Registry returned HTTP ${res.status}`,
            checkedAt: Date.now(),
          };
          return;
        }

        const headerDigest = res.headers.get('docker-content-digest');
        let configDigest: string | null = null;
        try {
          const manifest = (await res.json()) as { config?: { digest?: string } };
          configDigest = manifest.config?.digest ?? null;
        } catch {
          // ignore JSON parse issues
        }

        const localNorm = normalizeDigest(model.digest);
        const headerNorm = normalizeDigest(headerDigest);
        const configNorm = normalizeDigest(configDigest);
        const isUpToDate =
          Boolean(localNorm) && (localNorm === headerNorm || (Boolean(configNorm) && localNorm === configNorm));

        results[model.name] = {
          name: model.name,
          status: isUpToDate ? 'up-to-date' : 'update-available',
          localDigest: model.digest,
          remoteDigest: headerDigest || configDigest,
          checkedAt: Date.now(),
        };
      } catch (err) {
        results[model.name] = {
          name: model.name,
          status: 'error',
          localDigest: model.digest,
          remoteDigest: null,
          message: err instanceof Error ? err.message : String(err),
          checkedAt: Date.now(),
        };
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return results;
}

export function startPullModel(
  hostId: string,
  model: string,
  onProgress: (event: PullProgressEvent) => void
): string {
  const host = getHostOrThrow(hostId);
  const pullId = randomUUID();
  const controller = new AbortController();
  activePulls.set(pullId, controller);

  const run = async () => {
    const speedSamples: Array<{ t: number; bytes: number }> = [];
    let lastEmit = 0;

    try {
      const res = await fetch(`${host.url}/api/pull`, {
        method: 'POST',
        headers: buildHeaders(host),
        body: JSON.stringify({ model: model.trim(), stream: true }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const txt = await res.text().catch(() => '');
        onProgress({
          pullId,
          hostId,
          model,
          status: 'error',
          done: true,
          error: `HTTP ${res.status}${txt ? `: ${txt.slice(0, 200)}` : ''}`,
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const chunk = JSON.parse(trimmed) as {
            status?: string;
            digest?: string;
            total?: number;
            completed?: number;
            error?: string;
          };

          if (chunk.error) {
            onProgress({
              pullId,
              hostId,
              model,
              status: 'error',
              done: true,
              error: chunk.error,
            });
            return;
          }

          const now = Date.now();
          let speedBps: number | undefined;
          let etaSec: number | null = null;
          if (typeof chunk.completed === 'number' && typeof chunk.total === 'number' && chunk.total > 0) {
            speedSamples.push({ t: now, bytes: chunk.completed });
            while (speedSamples.length > 1 && now - speedSamples[0].t > 4000) {
              speedSamples.shift();
            }
            const first = speedSamples[0];
            const dt = (now - first.t) / 1000;
            const db = chunk.completed - first.bytes;
            if (dt > 0.2 && db >= 0) {
              speedBps = db / dt;
              if (speedBps > 0) {
                etaSec = Math.max(0, (chunk.total - chunk.completed) / speedBps);
              }
            }
          }

          const isSuccess = chunk.status === 'success';
          if (isSuccess || now - lastEmit > 80 || chunk.status !== 'pulling') {
            lastEmit = now;
            onProgress({
              pullId,
              hostId,
              model,
              status: chunk.status || 'pulling',
              digest: chunk.digest,
              total: chunk.total,
              completed: chunk.completed,
              speedBps,
              etaSec,
              done: false,
            });
          }
        }
      }

      onProgress({
        pullId,
        hostId,
        model,
        status: 'success',
        done: true,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        onProgress({
          pullId,
          hostId,
          model,
          status: 'cancelled',
          done: true,
          cancelled: true,
        });
      } else {
        onProgress({
          pullId,
          hostId,
          model,
          status: 'error',
          done: true,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      activePulls.delete(pullId);
    }
  };

  void run();
  return pullId;
}

export function cancelPullModel(pullId: string): void {
  const controller = activePulls.get(pullId);
  if (controller) {
    controller.abort();
    activePulls.delete(pullId);
  }
}

export function startChatStream(
  payload: {
    hostId: string;
    model: string;
    messages: ChatMessage[];
    options?: ChatOptions;
    keepAlive?: string | number;
  },
  onEvent: (event: ChatStreamEvent) => void
): string {
  const host = getHostOrThrow(payload.hostId);
  const streamId = randomUUID();
  const controller = new AbortController();
  activeChats.set(streamId, controller);

  const run = async () => {
    const startTs = performance.now();
    let ttftMs: number | null = null;
    try {
      const body: Record<string, unknown> = {
        model: payload.model,
        messages: payload.messages.map((m) => ({ role: m.role, content: m.content })),
        stream: true,
      };
      if (payload.options) body.options = payload.options;
      if (payload.keepAlive !== undefined && payload.keepAlive !== '') {
        body.keep_alive = payload.keepAlive;
      }

      const res = await fetch(`${host.url}/api/chat`, {
        method: 'POST',
        headers: buildHeaders(host),
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const txt = await res.text().catch(() => '');
        onEvent({
          streamId,
          hostId: payload.hostId,
          model: payload.model,
          content: '',
          thinking: '',
          done: true,
          error: `HTTP ${res.status}${txt ? `: ${txt.slice(0, 240)}` : ''}`,
        });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const chunk = JSON.parse(trimmed) as {
            message?: { content?: string; thinking?: string };
            done?: boolean;
            error?: string;
            total_duration?: number;
            load_duration?: number;
            prompt_eval_count?: number;
            prompt_eval_duration?: number;
            eval_count?: number;
            eval_duration?: number;
          };

          if (chunk.error) {
            onEvent({
              streamId,
              hostId: payload.hostId,
              model: payload.model,
              content: '',
              thinking: '',
              done: true,
              error: chunk.error,
            });
            return;
          }

          const content = chunk.message?.content || '';
          const thinking = chunk.message?.thinking || '';
          if (ttftMs === null && (content.length > 0 || thinking.length > 0)) {
            ttftMs = Math.round(performance.now() - startTs);
          }

          let metrics: ChatMetrics | undefined;
          if (chunk.done) {
            const evalCount = chunk.eval_count ?? 0;
            const evalDurationMs = (chunk.eval_duration ?? 0) / 1e6;
            const promptEvalCount = chunk.prompt_eval_count ?? 0;
            const promptEvalDurationMs = (chunk.prompt_eval_duration ?? 0) / 1e6;
            const totalDurationMs = (chunk.total_duration ?? 0) / 1e6;
            const loadDurationMs = (chunk.load_duration ?? 0) / 1e6;
            metrics = {
              ttftMs,
              evalCount,
              evalDurationMs,
              evalTokPerSec: evalDurationMs > 0 ? evalCount / (evalDurationMs / 1000) : null,
              promptEvalCount,
              promptEvalDurationMs,
              promptTokPerSec:
                promptEvalDurationMs > 0 ? promptEvalCount / (promptEvalDurationMs / 1000) : null,
              totalDurationMs,
              loadDurationMs,
            };
          }

          onEvent({
            streamId,
            hostId: payload.hostId,
            model: payload.model,
            content,
            thinking,
            done: Boolean(chunk.done),
            metrics,
          });
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        onEvent({
          streamId,
          hostId: payload.hostId,
          model: payload.model,
          content: '',
          thinking: '',
          done: true,
          aborted: true,
        });
      } else {
        onEvent({
          streamId,
          hostId: payload.hostId,
          model: payload.model,
          content: '',
          thinking: '',
          done: true,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    } finally {
      activeChats.delete(streamId);
    }
  };

  void run();
  return streamId;
}

export function abortChatStream(streamId: string): void {
  const controller = activeChats.get(streamId);
  if (controller) {
    controller.abort();
    activeChats.delete(streamId);
  }
}

export function abortAllStreams(): void {
  for (const c of activePulls.values()) c.abort();
  for (const c of activeChats.values()) c.abort();
  activePulls.clear();
  activeChats.clear();
}
