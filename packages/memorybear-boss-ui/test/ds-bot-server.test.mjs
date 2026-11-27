import assert from 'node:assert/strict';
import test from 'node:test';
import { DsBotAdapter } from '../src/adapter/ds-bot.mjs';
import { createBossServer } from '../src/server.mjs';
import { createTestClient } from '../test-support/http.mjs';

const model = 'magpie-responses/auto/gpt-6.1-sol';
const avatar = 'data:image/png;base64,AA==';

function post(client, path, body, headers = {}) {
  return client(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
}

test('默认内核和其他开关值均不开放 Bot 管理及视图答复', async () => {
  for (const options of [{}, { kernel: 'other' }]) {
    const client = createTestClient(createBossServer({
      ...options,
      adapter: { close() {} },
    }));
    assert.equal((await client('/api/bots')).status, 404);
    assert.equal((await post(client, '/api/bots', { name: '审阅机器人' })).status, 404);
    assert.equal((await client('/api/bots/models')).status, 404);
    assert.equal((await post(client, '/api/sessions/lead-part/views', { reqId: 'view-1', action: 'ok' })).status, 404);
  }
});

test('BOSS_UI_KERNEL=dsbot 选择 DS-Bot 适配器', async t => {
  const previous = process.env.BOSS_UI_KERNEL;
  process.env.BOSS_UI_KERNEL = 'dsbot';
  t.after(() => {
    if (previous === undefined) delete process.env.BOSS_UI_KERNEL;
    else process.env.BOSS_UI_KERNEL = previous;
  });
  const listBots = t.mock.method(DsBotAdapter.prototype, 'listBots', async () => []);
  const server = createBossServer();
  t.after(() => server.emit('close'));
  const response = await createTestClient(server)('/api/bots');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), []);
  assert.equal(listBots.mock.callCount(), 1);
});

test('DS-Bot Bot API 校验创建请求并保留当前 Main，新增熊可列出和发送消息', async t => {
  const calls = [];
  const lead = { id: 'lead', name: '总管熊', role: '调度', model, sessionId: 'lead-part', parts: [] };
  const bots = [lead];
  const transport = {
    async connect() { return this; },
    async rpc(current, method, { endpoint, payload }) {
      assert.equal(current, this);
      assert.equal(method, 'dsBot/call');
      calls.push({ endpoint, payload });
      switch (endpoint) {
        case 'state': return { ok: true, value: {
          bots: bots.map(bot => ({ sessionId: bot.id, parts: [], ...bot })),
          mainBotId: lead.id, mainBotIds: [lead.id], models: [{ ref: model }],
          capabilities: [{ kind: 'skill', name: 'mb-demo-script' }],
        } };
        case 'models': return { ok: true, value: { modelsKey: model } };
        case 'create-bot': {
          const bot = { ...payload, id: 'reviewer' };
          bots.push(bot);
          return { ok: true, value: bot };
        }
        case 'bot-capability': return { ok: true, value: true };
        case 'bot-new-part': {
          const bot = bots.find(item => item.id === payload.botId);
          assert.ok(bot);
          bot.sessionId = `${bot.id}-new`;
          return { ok: true, value: true };
        }
        case 'chat': return { ok: true, value: { sessionId: payload.botId, items: [], cursor: null } };
        case 'send': return { ok: true, value: true };
        default: assert.fail(`unexpected endpoint ${endpoint}`);
      }
    },
    close() {},
  };
  const adapter = new DsBotAdapter({ transport, memoryBear: { close() {} } });
  t.after(() => adapter.close());
  const client = createTestClient(createBossServer({ kernel: 'dsbot', adapter, isLoopbackPeer: () => false }));

  for (const payload of [
    {}, { name: '  ' }, { name: '熊'.repeat(41) }, { name: 1 },
    { name: '熊', avatar: 'https://example.test/a.png' }, { name: '熊', avatar: '/tmp/avatar.png' },
    { name: '熊', avatar: 'data:text/plain;base64,AA==' }, { name: '熊', model: [] },
    { name: '熊', avatar: `data:image/png;base64,${'A'.repeat(160_000)}` },
    { name: '熊', skills: 'mb-demo-script' }, { name: '熊', skills: [false] },
    { name: '熊', skills: ['  '] }, { name: '熊', skills: ['x'.repeat(81)] },
  ]) {
    assert.equal((await post(client, '/api/bots', payload)).status, 400);
  }
  assert.equal((await post(client, '/api/bots', { name: '熊' }, { Origin: 'http://example.test' })).status, 403);
  assert.equal(calls.length, 0);

  assert.deepEqual(await (await client('/api/bots/models')).json(), [model]);
  const create = await post(client, '/api/bots', {
    name: ' 审阅机器人 ', role: ' 审阅 ', instructions: '审阅文档', model, color: 'red', avatar, main: true, skills: [' mb-demo-script '],
  });
  assert.equal(create.status, 201);
  const created = await create.json();
  assert.equal(created.name, '审阅机器人');
  assert.equal(created.model, model);
  assert.equal(created.main, false);
  assert.equal(created.presetId, 'dsbot-reviewer');
  assert.equal(created.sessionId, 'reviewer-new');
  assert.equal(created.hasAvatar, true);

  const listing = await client('/api/bots');
  const listingText = await listing.text();
  assert.doesNotMatch(listingText, /data:image/);
  const [first, second] = JSON.parse(listingText);
  assert.equal(first.main, true);
  assert.equal(first.presetId, 'memorybear-lead');
  assert.equal(second.name, created.name);
  assert.equal(second.model, model);
  assert.equal(second.role, '审阅');
  assert.equal(second.instructions, '审阅文档');
  assert.deepEqual(calls.filter(call => call.endpoint !== 'state'), [
    { endpoint: 'create-bot', payload: { name: '审阅机器人', role: '审阅', instructions: '审阅文档', model, color: 'red', avatar: { image: avatar } } },
    { endpoint: 'bot-capability', payload: { botId: 'reviewer', name: 'mb-demo-script', attached: true } },
    { endpoint: 'bot-new-part', payload: { botId: 'reviewer' } },
  ]);

  const sessions = await (await client('/api/sessions')).json();
  assert.ok(sessions.some(session => session.id === created.sessionId && session.presetId === created.presetId));
  assert.equal((await client(`/api/sessions/${created.sessionId}`)).status, 200);
  assert.equal((await post(client, `/api/sessions/${created.sessionId}/messages`, { text: '  请审阅。  ' })).status, 200);
  assert.deepEqual(calls.at(-1), { endpoint: 'send', payload: { sessionId: created.sessionId, text: '请审阅。' } });
  assert.equal((await post(client, '/api/sessions', { presetId: 'memorybear-kb' })).status, 404);
});

test('DS-Bot 视图答复转发动作与表单，拒绝无效结构', async () => {
  const replies = [];
  const client = createTestClient(createBossServer({
    kernel: 'dsbot',
    adapter: {
      close() {},
      async openSession(id) { return { id, presetId: 'dsbot-reviewer' }; },
      async respondView(...args) { replies.push(args); },
    },
  }));
  const path = '/api/sessions/reviewer-part/views';
  assert.equal((await post(client, path, { reqId: 'view-1', action: 'confirm', values: [] })).status, 400);
  assert.equal((await post(client, path, { reqId: 'view-1', action: ' ' })).status, 400);
  const values = { inputs: { comment: '核对完成' } };
  assert.equal((await post(client, path, { reqId: 'view-1', action: 'confirm', values })).status, 200);
  assert.deepEqual(replies, [['reviewer-part', 'view-1', 'confirm', values]]);
});

test('DS-Bot 会话不会按旧指标会话标题过滤', async () => {
  const session = { id: 'bot-part', presetId: 'dsbot-reviewer', title: '记忆熊老板版 · 首页指标' };
  const client = createTestClient(createBossServer({
    kernel: 'dsbot',
    adapter: { close() {}, listSessions: async () => [session], openSession: async () => session },
  }));
  assert.deepEqual(await (await client('/api/sessions')).json(), [session]);
  assert.deepEqual(await (await client(`/api/sessions/${session.id}`)).json(), session);
});
