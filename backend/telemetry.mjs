import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const clamp = value => Math.min(100, Math.max(0, value));
const percent = value => Number(clamp(value).toFixed(1));

export function captureCpuTimes(cpus) {
  return cpus.reduce((sum, cpu) => ({
    idle: sum.idle + cpu.times.idle,
    total: sum.total + Object.values(cpu.times).reduce((a, b) => a + b, 0),
  }), { idle: 0, total: 0 });
}

export function cpuPercentBetween(before, after) {
  if (!before || !after) return null;
  const total = after.total - before.total;
  const idle = after.idle - before.idle;
  if (!Number.isFinite(total) || !Number.isFinite(idle) || total <= 0 || idle < 0 || idle > total) return null;
  return percent(100 * (1 - idle / total));
}

const numeric = text => {
  if (!/^\d+(?:\.\d+)?$/.test(text.trim())) return null;
  const value = Number(text);
  return Number.isFinite(value) ? value : null;
};

export function parseNvidiaSmi(stdout) {
  // Report one adapter consistently: the first NVIDIA adapter returned by the driver.
  const line = String(stdout).split(/\r?\n/).find(line => line.trim());
  if (!line) return null;
  const [usage, used, total, ...name] = line.split(',').map(part => part.trim());
  if (!name.length) return null;
  const gpuPercent = numeric(usage);
  const gpuUsedMB = numeric(used);
  const gpuTotalMB = numeric(total);
  return {
    gpuPercent: gpuPercent === null ? null : percent(gpuPercent),
    gpuMemoryPercent: gpuUsedMB !== null && gpuTotalMB > 0 ? percent(gpuUsedMB / gpuTotalMB * 100) : null,
    gpuUsedMB,
    gpuTotalMB,
    gpuName: name.join(', ') || null,
  };
}

async function queryGpu() {
  const { stdout } = await execFileAsync('nvidia-smi', [
    '--query-gpu=utilization.gpu,memory.used,memory.total,name',
    '--format=csv,noheader,nounits',
  ], { windowsHide: true, timeout: 1400, killSignal: 'SIGKILL', maxBuffer: 64 * 1024 });
  return parseNvidiaSmi(stdout);
}

export function createTelemetry({
  readCpus = os.cpus,
  readTotalMemory = os.totalmem,
  readFreeMemory = os.freemem,
  readGpu = queryGpu,
  now = Date.now,
  cacheMs = 2000,
} = {}) {
  let previousCpu = captureCpuTimes(readCpus());
  let cached = null;
  let cachedAt = -Infinity;
  let pending = null;

  function sample() {
    if (pending) return pending;
    if (cached && now() - cachedAt < cacheMs) return Promise.resolve(cached);
    pending = (async () => {
      const currentCpu = captureCpuTimes(readCpus());
      const cpuPercent = cpuPercentBetween(previousCpu, currentCpu);
      previousCpu = currentCpu;
      const total = readTotalMemory();
      const free = readFreeMemory();
      const memoryValid = Number.isFinite(total) && total > 0 && Number.isFinite(free) && free >= 0 && free <= total;
      const gpu = await readGpu().catch(() => null);
      const result = {
        cpuPercent,
        ramPercent: memoryValid ? percent((total - free) / total * 100) : null,
        ramUsedBytes: memoryValid ? total - free : null,
        ramTotalBytes: memoryValid ? total : null,
        gpuPercent: null,
        gpuMemoryPercent: null,
        gpuUsedMB: null,
        gpuTotalMB: null,
        gpuName: null,
        ...gpu,
        sampledAt: new Date(now()).toISOString(),
      };
      cached = result;
      cachedAt = now();
      return result;
    })().finally(() => { pending = null; });
    return pending;
  }

  return { sample };
}
