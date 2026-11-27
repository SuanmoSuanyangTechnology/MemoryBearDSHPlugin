import assert from 'node:assert/strict';
import { request } from 'node:http';
import test from 'node:test';
import { EventType } from '../src/adapter/dsh-web.mjs';
import { isAllowedRequest, startBossServer } from '../src/server.mjs';

const lead = { id: 'session-a', presetId: 'memorybear-lead', title: '只读查询' };
const privateSession = { id: 'metrics-session', presetId: 'memorybear-lead', title: '记忆熊老板版 · 首页指标' };

const loopbackOptions = {
  port: 64400,
  listenHost: '127.0.0.1',
  interfaces: {
    lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    en0: [
      { address: '192.168.1.20', family: 'IPv4', internal: false },
      { address: '2001:db8::20', family: 'IPv6', internal: false },
    ],
  },
  extraHosts: [],
};
const lanOptions = { ...loopbackOptions, listenHost: '0.0.0.0' };

test('Host 判定在默认模式下允许回环地址和 localhost', () => {
  assert.equal(isAllowedRequest({ host: '127.0.0.1:64400' }, loopbackOptions), true);
  assert.equal(isAllowedRequest({ host: 'localhost:64400' }, loopbackOptions), true);
  assert.equal(isAllowedRequest({ host: 'localhost:64401' }, loopbackOptions), false);
});

test('Host 判定在局域网模式下允许本机 IPv4 地址', () => {
  const host = '192.168.1.20:64400';
  assert.equal(isAllowedRequest({ host, origin: `http://${host}` }, lanOptions), true);
  assert.equal(isAllowedRequest({ host }, { ...lanOptions, listenHost: '192.168.1.20' }), true);
  assert.equal(isAllowedRequest({ host: '192.168.1.21:64400' }, lanOptions), false);
  assert.equal(isAllowedRequest({ host: '[2001:db8::20]:64400' }, lanOptions), false);
});

test('Host 判定在默认模式下拒绝局域网地址', () => {
  assert.equal(isAllowedRequest({ host: '192.168.1.20:64400' }, loopbackOptions), false);
});

test('Host 判定拒绝与请求 Host 不同源的 Origin', () => {
  assert.equal(isAllowedRequest({ host: '192.168.1.20:64400', origin: 'http://localhost:64400' }, lanOptions), false);
  assert.equal(isAllowedRequest({ host: '192.168.1.20:64400', origin: '' }, lanOptions), false);
});

test('Host 判定允许配置的额外主机名和端口', () => {
  const options = { ...loopbackOptions, extraHosts: [' ke-mac.local:64401 ', 'boss-ui.local'] };
  assert.equal(isAllowedRequest({ host: 'ke-mac.local:64400' }, loopbackOptions), false);
  assert.equal(isAllowedRequest({ host: 'ke-mac.local:64401' }, options), true);
  assert.equal(isAllowedRequest({ host: 'boss-ui.local:64400' }, options), true);
  assert.equal(isAllowedRequest({ host: 'ke-mac.local:64400' }, options), false);
});

test('Host 判定拒绝 cross-site 和 same-site 请求', () => {
  const host = '192.168.1.20:64400';
  assert.equal(isAllowedRequest({ host, origin: `http://${host}`, secFetchSite: 'cross-site' }, lanOptions), false);
  assert.equal(isAllowedRequest({ host, origin: `http://${host}`, secFetchSite: 'same-site' }, lanOptions), false);
});

async function start(t, adapter, options = {}) {
  const server = await startBossServer({ port: 0, adapter: { close() {}, ...adapter }, ...options });
  t.after(() => new Promise(resolve => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

test('服务只绑定 IPv4 回环地址，并拒绝非本地同源请求', async t => {
  const { server, origin } = await start(t, {});
  assert.deepEqual(server.address(), { address: '127.0.0.1', family: 'IPv4', port: server.address().port });
  assert.deepEqual(await (await fetch(`${origin}/api/health`)).json(), { status: 'ok' });
  const response = await fetch(`${origin}/api/health`, { headers: { Origin: 'http://127.0.0.1:1234' } });
  assert.equal(response.status, 403);
});

test('只将协议无关的会话与事件信息返回给页面，过滤指标会话', async t => {
  const { origin } = await start(t, {
    listSessions: async () => [lead, privateSession],
    openSession: async id => id === lead.id ? lead : privateSession,
    subscribe(_id, emit) {
      emit({ type: EventType.SNAPSHOT, session: lead, events: [] });
      return () => {};
    },
  });
  assert.deepEqual(await (await fetch(`${origin}/api/sessions`)).json(), [lead]);
  assert.equal((await fetch(`${origin}/api/sessions/metrics-session`)).status, 404);
  const response = await fetch(`${origin}/api/sessions/session-a/events`);
  assert.match(response.headers.get('content-type'), /^text\/event-stream/);
  const reader = response.body.getReader();
  let data = '';
  while (!data.includes('data: ')) data += Buffer.from((await reader.read()).value).toString('utf8');
  assert.deepEqual(JSON.parse(data.split('data: ')[1]), { type: EventType.SNAPSHOT, session: lead, events: [] });
  await reader.cancel();
});

test('取消请求调用当前会话的 adapter.cancel', async t => {
  const cancelled = [];
  const { origin } = await start(t, {
    openSession: async () => lead,
    async cancel(id) {
      cancelled.push(id);
    },
  });
  const response = await fetch(`${origin}/api/sessions/${lead.id}/cancel`, { method: 'POST' });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.deepEqual(cancelled, [lead.id]);
});

test('未知角色不触发建会话，上游异常细节不进入响应', async t => {
  const { origin } = await start(t, {
    listSessions: async () => { throw new Error('http://localhost/?token=<redacted>'); },
    createSession: async () => { assert.fail('不应创建会话'); },
  });
  const invalid = await fetch(`${origin}/api/sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ presetId: 'invalid-preset' }),
  });
  assert.equal(invalid.status, 400);
  const response = await fetch(`${origin}/api/sessions`);
  assert.equal(response.status, 502);
  assert.doesNotMatch(await response.text(), /synthetic-secret|token/);
});

test('首页读指标走插件通道，强制刷新返回本次结果', async t => {
  let calls = 0;
  const { origin } = await start(t, {
    async getMemoryBearMetrics() {
      return { knowledgeBases: ++calls, documents: 8, memories: 0, users: 4, serviceAvailable: true };
    },
  });
  const read = async () => (await fetch(`${origin}/api/metrics`)).json();
  await Promise.all([read(), read()]);
  assert.equal(calls, 1);
  assert.equal((await read()).knowledgeBases, 1);
  const response = await fetch(`${origin}/api/metrics/refresh`, { method: 'POST' });
  const result = await response.json();
  assert.equal(response.status, 200);
  assert.equal(calls, 2);
  assert.equal(result.knowledgeBases, 2);
  assert.equal(result.documents, 8);
  assert.equal(result.loading, false);
});

const baseURL = 'https://example.test/v1';
const settings = { baseURL, keyConfigured: true, writable: true, revision: 1 };
const testKey = ['sk', 'service', 'synthetic_settings_fixture'].join('-');
const successfulAccess = { rag: { status: 'ok' }, memory: { status: 'ok' } };

function postSettings(origin, settings) {
  return fetch(`${origin}/api/settings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
}

async function requestJSON(port, path, { method, headers, body }) {
  const response = await new Promise((resolve, reject) => {
    const req = request({ hostname: '127.0.0.1', port, path, method, headers }, resolve);
    req.on('error', reject);
    req.end(body);
  });
  response.setEncoding('utf8');
  let data = '';
  for await (const chunk of response) data += chunk;
  return { status: response.statusCode, body: JSON.parse(data) };
}

test('设置接口只返回状态，按凭据、服务地址、测试连接的顺序保存', async t => {
  const calls = [];
  let current = { ...settings, apiKey: <redacted> };
  const newURL = 'https://new.example.test/v1';
  const { origin } = await start(t, {
    getMemoryBearSettings: async () => current,
    async setMemoryBearKey(key) {
      assert.ok(key === testKey);
      calls.push('key');
      return { value: key };
    },
    async updateMemoryBearBaseURL(url, revision) {
      assert.equal(url, newURL);
      assert.equal(revision, 1);
      calls.push('url');
      current = { ...current, baseURL: url, revision: 2 };
    },
    async checkMemoryBearAccess() {
      calls.push('check');
      return { rag: { status: 'ok', value: testKey }, memory: { status: 'error', message: `请求失败 ${testKey}` } };
    },
  });
  assert.deepEqual(await (await fetch(`${origin}/api/settings`)).json(), { ...settings, canWrite: true });
  const response = await postSettings(origin, { baseURL: ` ${newURL}/// `, apiKey: <redacted>, expectedRevision: 1 });
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.ok(!body.includes(testKey));
  assert.deepEqual(JSON.parse(body), {
    saved: true,
    access: { rag: { status: 'ok' }, memory: { status: 'error', message: '请求失败 [已隐藏]' } },
  });
  assert.deepEqual(calls, ['key', 'url', 'check']);
});

test('局域网可查看设置和测试连接，非回环来源或非本机 Host 禁止保存', async t => {
  const adapter = {
    getMemoryBearSettings: async () => settings,
    checkMemoryBearAccess: async () => successfulAccess,
  };
  const { server } = await start(t, adapter, { extraHosts: ['boss-ui.local'] });
  const { port } = server.address();
  const headers = { Host: `boss-ui.local:${port}` };
  const hostSettings = await requestJSON(port, '/api/settings', { headers });
  assert.equal(hostSettings.status, 200);
  assert.deepEqual(hostSettings.body, { ...settings, canWrite: false });
  const hostResponse = await requestJSON(port, '/api/settings', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseURL }),
  });
  assert.equal(hostResponse.status, 403);
  assert.deepEqual(hostResponse.body, { error: '设置只能在本机修改' });

  const { origin: nonLoopbackOrigin } = await start(t, adapter, { isLoopbackPeer: () => false });
  assert.deepEqual(await (await fetch(`${nonLoopbackOrigin}/api/settings`)).json(), { ...settings, canWrite: false });
  const peerResponse = await postSettings(nonLoopbackOrigin, { baseURL });
  assert.equal(peerResponse.status, 403);
  assert.deepEqual(await peerResponse.json(), { error: '设置只能在本机修改' });
  const check = await fetch(`${nonLoopbackOrigin}/api/settings/check`, { method: 'POST' });
  assert.equal(check.status, 200);
  assert.deepEqual(await check.json(), successfulAccess);
});

test('未改地址且 API Key 留空时只测试连接并使指标缓存失效', async t => {
  let reads = 0;
  const { origin } = await start(t, {
    getMemoryBearSettings: async () => settings,
    setMemoryBearKey: async () => assert.fail('不应写入凭据'),
    updateMemoryBearBaseURL: async () => assert.fail('不应写入设置'),
    checkMemoryBearAccess: async () => successfulAccess,
    async getMemoryBearMetrics() {
      return { knowledgeBases: ++reads, documents: 8, memories: 0, users: 4, serviceAvailable: true };
    },
  });
  await fetch(`${origin}/api/metrics/refresh`, { method: 'POST' });
  const response = await postSettings(origin, { baseURL: `${baseURL}/` });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { saved: true, access: successfulAccess });
  await fetch(`${origin}/api/metrics`);
  assert.equal(reads, 2);
});

test('仅改地址时沿用凭据，连接通道异常时报告已保存和测试失败', async t => {
  const updates = [];
  const newURL = 'https://new.example.test/v1';
  const { origin } = await start(t, {
    getMemoryBearSettings: async () => settings,
    setMemoryBearKey: async () => assert.fail('不应写入凭据'),
    async updateMemoryBearBaseURL(url, revision) {
      updates.push({ url, revision });
    },
    checkMemoryBearAccess: async () => { throw new Error(testKey); },
  });
  const response = await postSettings(origin, { baseURL: newURL });
  assert.equal(response.status, 200);
  const body = await response.text();
  assert.ok(!body.includes(testKey));
  const inaccessible = { status: 'error', message: '暂时无法完成连接测试。' };
  assert.deepEqual(JSON.parse(body), { saved: true, access: { rag: inaccessible, memory: inaccessible } });
  assert.deepEqual(updates, [{ url: newURL, revision: 1 }]);
});

test('同时更换地址和凭据时先等待读取完成，并延后新指标查询', async t => {
  const calls = [];
  const checkStarted = Promise.withResolvers();
  const releaseCheck = Promise.withResolvers();
  const settingsRead = Promise.withResolvers();
  const { origin } = await start(t, {
    async getMemoryBearSettings() {
      settingsRead.resolve();
      return settings;
    },
    async setMemoryBearKey() { calls.push('key'); },
    async updateMemoryBearBaseURL() { calls.push('url'); },
    async checkMemoryBearAccess() {
      calls.push('check');
      if (calls.length === 1) {
        checkStarted.resolve();
        await releaseCheck.promise;
      }
      return successfulAccess;
    },
    async getMemoryBearMetrics() {
      calls.push('metrics');
      return { knowledgeBases: 0, documents: 0, memories: 0, users: 0, serviceAvailable: true };
    },
  });
  const check = fetch(`${origin}/api/settings/check`, { method: 'POST' });
  await checkStarted.promise;
  const save = postSettings(origin, { baseURL: 'https://new.example.test/v1', apiKey: <redacted> });
  await settingsRead.promise;
  const refresh = fetch(`${origin}/api/metrics/refresh`, { method: 'POST' });
  assert.deepEqual(calls, ['check']);
  releaseCheck.resolve();
  const responses = await Promise.all([check, save, refresh]);
  assert.deepEqual(responses.map(response => response.status), [200, 200, 200]);
  assert.deepEqual(calls, ['check', 'key', 'url', 'check', 'metrics']);
});

test('拒绝无效地址、无效 API Key 和过期版本，错误响应不回显凭据', async t => {
  const { origin } = await start(t, {
    getMemoryBearSettings: async () => settings,
    setMemoryBearKey: async () => assert.fail('不应写入凭据'),
    updateMemoryBearBaseURL: async () => assert.fail('不应写入设置'),
  });
  for (const input of [
    { baseURL: 'file:///v1', apiKey: <redacted> },
    { baseURL: `https://${testKey}@example.test/v1` },
    { baseURL, apiKey: <redacted> },
    { baseURL, apiKey: <redacted> },
  ]) {
    const response = await postSettings(origin, input);
    assert.equal(response.status, 400);
    assert.ok(!(await response.text()).includes(testKey));
  }
  const conflict = await postSettings(origin, { baseURL: 'https://new.example.test/v1', apiKey: <redacted>, expectedRevision: 0 });
  assert.equal(conflict.status, 409);
  assert.ok(!(await conflict.text()).includes(testKey));
});
