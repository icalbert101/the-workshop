import test from 'node:test';
import assert from 'node:assert/strict';
import { captureCpuTimes, cpuPercentBetween, parseNvidiaSmi, createTelemetry } from '../backend/telemetry.mjs';

test('CPU utilization measures changes across every logical core', () => {
  const before = captureCpuTimes([{ times: { user: 10, idle: 30, sys: 10 } }, { times: { user: 10, idle: 30, sys: 10 } }]);
  const after = captureCpuTimes([{ times: { user: 20, idle: 50, sys: 10 } }, { times: { user: 20, idle: 50, sys: 10 } }]);
  assert.equal(cpuPercentBetween(before, after), 33.3);
  assert.equal(cpuPercentBetween(before, before), null);
  assert.equal(cpuPercentBetween(null, after), null);
  assert.equal(cpuPercentBetween(after, before), null);
});

test('GPU parsing preserves real zero and missing values separately', () => {
  assert.deepEqual(parseNvidiaSmi('0, 2048, 16384, NVIDIA GeForce RTX 5080\r\n'), {
    gpuPercent: 0, gpuMemoryPercent: 12.5, gpuUsedMB: 2048, gpuTotalMB: 16384, gpuName: 'NVIDIA GeForce RTX 5080',
  });
  assert.deepEqual(parseNvidiaSmi('[N/A], [Not Supported], 8192, NVIDIA GPU'), {
    gpuPercent: null, gpuMemoryPercent: null, gpuUsedMB: null, gpuTotalMB: 8192, gpuName: 'NVIDIA GPU',
  });
  assert.equal(parseNvidiaSmi(''), null);
  assert.equal(parseNvidiaSmi('driver unavailable'), null);
});

test('sampling coalesces concurrent requests and caches for two seconds', async () => {
  let time = 10000;
  let cpuStep = 0;
  let gpuCalls = 0;
  let resolveGpu;
  const sampler = createTelemetry({
    now: () => time,
    readCpus: () => [{ times: { idle: ++cpuStep * 50, user: cpuStep * 50 } }],
    readTotalMemory: () => 16000,
    readFreeMemory: () => 4000,
    readGpu: () => { gpuCalls++; return new Promise(resolve => { resolveGpu = resolve; }); },
  });
  const first = sampler.sample();
  assert.equal(sampler.sample(), first);
  assert.equal(gpuCalls, 1);
  resolveGpu(null);
  const result = await first;
  assert.equal(result.cpuPercent, 50);
  assert.equal(result.ramPercent, 75);
  assert.equal(result.ramUsedBytes, 12000);
  assert.equal(result.gpuPercent, null);
  time += 1999;
  assert.equal(await sampler.sample(), result);
  assert.equal(gpuCalls, 1);
  time++;
  const fresh = sampler.sample();
  assert.equal(gpuCalls, 2);
  resolveGpu(null);
  await fresh;
});

test('unavailable GPU and invalid memory never become fake zero readings', async () => {
  const sampler = createTelemetry({
    readCpus: () => [], readTotalMemory: () => 0, readFreeMemory: () => 0,
    readGpu: async () => { throw new Error('no driver'); },
  });
  const result = await sampler.sample();
  for (const key of ['cpuPercent', 'ramPercent', 'ramUsedBytes', 'ramTotalBytes', 'gpuPercent', 'gpuMemoryPercent']) assert.equal(result[key], null);
});
