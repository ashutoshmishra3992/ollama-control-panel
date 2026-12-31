import type { ActiveHostSnapshot, HostStatusSnapshot, OllamaHostConfig } from '../shared/types';
import { store } from './store';
import { listInstalledModels, listRunningModels, pingVersion } from './ollamaClient';
import { localServer } from './localServer';

export interface PollingCallbacks {
  onHostStatuses: (statuses: Record<string, HostStatusSnapshot>) => void;
  onActiveSnapshot: (snapshot: ActiveHostSnapshot) => void;
}

class PollingCoordinator {
  private activeTimer: NodeJS.Timeout | null = null;
  private bgTimer: NodeJS.Timeout | null = null;
  private hostStatuses: Record<string, HostStatusSnapshot> = {};
  private activeSnapshot: ActiveHostSnapshot | null = null;
  private callbacks: PollingCallbacks | null = null;
  private activeInFlight = false;
  private bgInFlight = false;

  start(callbacks: PollingCallbacks): void {
    this.callbacks = callbacks;
    this.restartTimers();
    void this.pollAllHosts();
    void this.pollActiveHost();
  }

  restartTimers(): void {
    if (this.activeTimer) clearInterval(this.activeTimer);
    if (this.bgTimer) clearInterval(this.bgTimer);
    const cfg = store.getConfig();
    this.activeTimer = setInterval(() => void this.pollActiveHost(), cfg.pollIntervalMs);
    this.bgTimer = setInterval(() => void this.pollAllHosts(), cfg.backgroundPollIntervalMs);
  }

  getHostStatuses(): Record<string, HostStatusSnapshot> {
    return { ...this.hostStatuses };
  }

  getActiveSnapshot(): ActiveHostSnapshot | null {
    return this.activeSnapshot;
  }

  private async probeHostSummary(host: OllamaHostConfig): Promise<HostStatusSnapshot> {
    const checkedAt = Date.now();
    try {
      const [{ version, latencyMs }, running, installed] = await Promise.all([
        pingVersion(host, 2500),
        listRunningModels(host.id).catch(() => []),
        listInstalledModels(host.id).catch(() => []),
      ]);
      return {
        hostId: host.id,
        online: true,
        version,
        latencyMs,
        loadedCount: running.length,
        installedCount: installed.length,
        error: null,
        checkedAt,
      };
    } catch (err) {
      return {
        hostId: host.id,
        online: false,
        version: null,
        latencyMs: null,
        loadedCount: 0,
        installedCount: 0,
        error: err instanceof Error ? err.message : String(err),
        checkedAt,
      };
    }
  }

  async pollAllHosts(): Promise<void> {
    if (this.bgInFlight) return;
    this.bgInFlight = true;
    try {
      const cfg = store.getConfig();
      const validIds = new Set(cfg.hosts.map((h) => h.id));
      for (const id of Object.keys(this.hostStatuses)) {
        if (!validIds.has(id)) delete this.hostStatuses[id];
      }

      const results = await Promise.all(cfg.hosts.map((host) => this.probeHostSummary(host)));
      for (const snap of results) {
        this.hostStatuses[snap.hostId] = snap;
        const host = cfg.hosts.find((h) => h.id === snap.hostId);
        if (host?.isLocal) {
          localServer.syncExternalHealth(snap.online);
        }
      }
      this.callbacks?.onHostStatuses(this.getHostStatuses());
    } finally {
      this.bgInFlight = false;
    }
  }

  async pollActiveHost(): Promise<void> {
    if (this.activeInFlight) return;
    this.activeInFlight = true;
    try {
      const cfg = store.getConfig();
      const host = cfg.hosts.find((h) => h.id === cfg.activeHostId) || cfg.hosts[0];
      if (!host) return;
      const checkedAt = Date.now();

      try {
        const [{ version, latencyMs }, runningModels, installedModels] = await Promise.all([
          pingVersion(host, 2500),
          listRunningModels(host.id),
          listInstalledModels(host.id),
        ]);

        const snapshot: ActiveHostSnapshot = {
          hostId: host.id,
          online: true,
          version,
          latencyMs,
          error: null,
          runningModels,
          installedModels,
          checkedAt,
        };
        this.activeSnapshot = snapshot;
        this.hostStatuses[host.id] = {
          hostId: host.id,
          online: true,
          version,
          latencyMs,
          loadedCount: runningModels.length,
          installedCount: installedModels.length,
          error: null,
          checkedAt,
        };
        if (host.isLocal) {
          localServer.syncExternalHealth(true);
        }
        this.callbacks?.onActiveSnapshot(snapshot);
        this.callbacks?.onHostStatuses(this.getHostStatuses());
      } catch (err) {
        const error = err instanceof Error ? err.message : String(err);
        const snapshot: ActiveHostSnapshot = {
          hostId: host.id,
          online: false,
          version: null,
          latencyMs: null,
          error,
          runningModels: [],
          installedModels: [],
          checkedAt,
        };
        this.activeSnapshot = snapshot;
        this.hostStatuses[host.id] = {
          hostId: host.id,
          online: false,
          version: null,
          latencyMs: null,
          loadedCount: 0,
          installedCount: 0,
          error,
          checkedAt,
        };
        if (host.isLocal) {
          localServer.syncExternalHealth(false);
        }
        this.callbacks?.onActiveSnapshot(snapshot);
        this.callbacks?.onHostStatuses(this.getHostStatuses());
      }
    } finally {
      this.activeInFlight = false;
    }
  }

  async refreshNow(): Promise<void> {
    await Promise.all([this.pollAllHosts(), this.pollActiveHost()]);
  }

  stop(): void {
    if (this.activeTimer) clearInterval(this.activeTimer);
    if (this.bgTimer) clearInterval(this.bgTimer);
    this.activeTimer = null;
    this.bgTimer = null;
    this.callbacks = null;
  }
}

export const poller = new PollingCoordinator();
