import assert from 'node:assert/strict';
import test from 'node:test';
import { createMetrics } from '../src/metrics.mjs';

const metricsValue = {
  knowledgeBases: 3,
  documents: 0,
  memories: 8,
  users: 2,
  serviceAvailable: true,
};

test('首页指标直接读取插件并合并进行中的刷新', async () => {
  const response = Promise.withResolvers();
  let calls = 0;
  const metrics = createMetrics({
    getMemoryBearMetrics() {
      calls++;
      return response.promise;
    },
  });

  assert.deepEqual(metrics.read(), {
    knowledgeBases: null,
    documents: null,
    memories: null,
    users: null,
    serviceAvailable: null,
    updatedAt: null,
    loading: true,
    errors: {},
    error: null,
  });
  const refreshing = metrics.refresh({ force: true });
  assert.equal(metrics.refresh(), refreshing);
  response.resolve(metricsValue);
  const { updatedAt, ...result } = await refreshing;
  assert.ok(Date.parse(updatedAt));
  assert.deepEqual(result, { ...metricsValue, loading: false, errors: {}, error: null });
  assert.equal(calls, 1);
  assert.equal(metrics.isPrivate({ title: '记忆熊老板版 · 首页指标' }), true);
  assert.equal(metrics.isPrivate({ title: '知识库指标讨论' }), false);
});

test('完整指标缓存六十秒，强制刷新可立即更新', async t => {
  let now = 1000;
  let calls = 0;
  t.mock.method(Date, 'now', () => now);
  const metrics = createMetrics({
    getMemoryBearMetrics: async () => ({ ...metricsValue, documents: ++calls }),
  });

  assert.equal((await metrics.refresh()).documents, 1);
  now += 59_999;
  assert.equal((await metrics.refresh()).documents, 1);
  now += 1;
  assert.equal(metrics.read().loading, true);
  assert.equal((await metrics.refresh()).documents, 2);
  assert.equal((await metrics.refresh({ force: true })).documents, 3);
});

test('读取失败缓存三十秒，快照只包含固定错误文案', async t => {
  let now = 1000;
  let calls = 0;
  t.mock.method(Date, 'now', () => now);
  const metrics = createMetrics({
    async getMemoryBearMetrics() {
      if (++calls === 1) throw new Error('包含上游请求详情 https://example.test');
      return metricsValue;
    },
  });

  const failed = await metrics.refresh();
  assert.equal(failed.knowledgeBases, null);
  assert.equal(failed.error, '空间概况读取失败');
  assert.equal(failed.updatedAt, null);
  assert.equal(failed.loading, false);
  now += 29_999;
  assert.deepEqual(await metrics.refresh(), failed);
  assert.equal(calls, 1);
  now += 1;
  assert.equal((await metrics.refresh()).knowledgeBases, metricsValue.knowledgeBases);
  assert.equal(calls, 2);
});

test('部分失败保留已核实的计数和独立的中文原因', async t => {
  let now = 1000;
  let calls = 0;
  t.mock.method(Date, 'now', () => now);
  const metrics = createMetrics({
    async getMemoryBearMetrics() {
      calls++;
      return {
        knowledgeBases: 0,
        documents: null,
        memories: '32',
        users: -1,
        serviceAvailable: false,
        errors: {
          documents: '文档总数读取失败',
          memories: '失败 https://example.test',
          serviceAvailable: '记忆权限不足',
          unknown: '其他信息',
        },
      };
    },
  });

  const result = await metrics.refresh();
  assert.deepEqual(result, {
    knowledgeBases: 0,
    documents: null,
    memories: null,
    users: null,
    serviceAvailable: false,
    updatedAt: new Date(now).toISOString(),
    loading: false,
    errors: {
      documents: '文档总数读取失败',
      memories: '该指标未读到',
      users: '该指标未读到',
      serviceAvailable: '记忆权限不足',
    },
    error: null,
  });
  now += 30_000;
  await metrics.refresh();
  assert.equal(calls, 2);
});

test('设置失效后以前的请求无法覆盖新指标', async () => {
  const previous = Promise.withResolvers();
  let calls = 0;
  const metrics = createMetrics({
    getMemoryBearMetrics() {
      if (++calls === 1) return previous.promise;
      return Promise.resolve({ ...metricsValue, knowledgeBases: 6 });
    },
  });

  const older = metrics.refresh();
  metrics.invalidate();
  const latest = await metrics.refresh();
  previous.resolve(metricsValue);
  assert.deepEqual(await older, latest);
  assert.equal(metrics.read().knowledgeBases, 6);
  assert.equal(calls, 2);
});
