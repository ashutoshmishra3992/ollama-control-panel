import os from 'node:os';
import { execFile } from 'node:child_process';
import type { GpuInfo, SystemStats } from '../shared/types';

let prevCpuTimes: { idle: number; total: number } | null = null;
let gpuProbeBlockedUntil = 0;
let lastGpuNote: string | undefined;

function sampleCpuPercent(): number {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    idle += cpu.times.idle;
    total += cpu.times.user + cpu.times.nice + cpu.times.sys + cpu.times.idle + cpu.times.irq;
  }

  if (!prevCpuTimes) {
    prevCpuTimes = { idle, total };
    return 0;
  }

  const idleDelta = idle - prevCpuTimes.idle;
  const totalDelta = total - prevCpuTimes.total;
  prevCpuTimes = { idle, total };

  if (totalDelta <= 0) return 0;
  const usage = (1 - idleDelta / totalDelta) * 100;
  return Math.max(0, Math.min(100, Math.round(usage * 10) / 10));
}

function queryNvidiaSmi(): Promise<GpuInfo[] | null> {
  if (Date.now() < gpuProbeBlockedUntil) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    execFile(
      'nvidia-smi',
      [
        '--query-gpu=name,memory.used,memory.total,utilization.gpu,temperature.gpu',
        '--format=csv,noheader,nounits',
      ],
      { timeout: 2500, windowsHide: true },
      (err, stdout) => {
        if (err || !stdout.trim()) {
          gpuProbeBlockedUntil = Date.now() + 60_000;
          lastGpuNote = 'nvidia-smi not available (non-NVIDIA GPU or driver CLI missing)';
          resolve(null);
          return;
        }
        const gpus: GpuInfo[] = [];
        for (const rawLine of stdout.trim().split(/\r?\n/)) {
          const parts = rawLine.split(',').map((p) => p.trim());
          if (parts.length < 4) continue;
          const memUsedMiB = Number.parseFloat(parts[1]);
          const memTotalMiB = Number.parseFloat(parts[2]);
          const util = Number.parseFloat(parts[3]);
          const temp = parts[4] ? Number.parseFloat(parts[4]) : Number.NaN;
          gpus.push({
            name: parts[0],
            memoryUsedBytes: Number.isFinite(memUsedMiB) ? memUsedMiB * 1024 * 1024 : 0,
            memoryTotalBytes: Number.isFinite(memTotalMiB) ? memTotalMiB * 1024 * 1024 : 0,
            utilizationPercent: Number.isFinite(util) ? util : 0,
            temperatureC: Number.isFinite(temp) ? temp : null,
          });
        }
        lastGpuNote = gpus.length > 0 ? undefined : 'No NVIDIA GPUs reported';
        resolve(gpus);
      }
    );
  });
}

export async function getSystemStats(): Promise<SystemStats> {
  const cpus = os.cpus();
  const totalMem = os.totalmem();
  const freeMem = os.freemem();
  const gpus = await queryNvidiaSmi();

  return {
    cpuPercent: sampleCpuPercent(),
    cpuCores: cpus.length,
    cpuModel: cpus[0]?.model?.trim() || 'CPU',
    memoryUsedBytes: totalMem - freeMem,
    memoryTotalBytes: totalMem,
    gpus: gpus || [],
    gpuAvailable: Boolean(gpus && gpus.length > 0),
    gpuNote: lastGpuNote,
    timestamp: Date.now(),
  };
}
