/**
 * Plugin test without a dsh host: an in-process mock MemorySkills Portal
 * (MCP streamable HTTP + REST write/upload) and a fake Cordis context.
 *
 *   pnpm test
 */
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Config, snapshotConfig, type ConfigSnapshot, type PluginConfig } from '../src/config.js';
import type { ConnectionRoute, Message, PluginContext, Session, SessionEvent, ToolRegistration } from '@redbearai/dsh-memory-core';
import { apply } from '../src/index.js';
import { ACTIONS_PATH, INSIGHTS_PATH } from '../src/constants.js';
import { API_PATHS } from '../src/services/api.js';
import { parseRpcBody, type JsonRpcReply } from '../src/services/portal-client.js';
import { renderTranscripts } from '../src/services/transcript.js';

const KEY = 'sk-mem-test';
const log = {
    writes: [] as string[],
    calls: [] as Array<{ message: string; mode?: string }>,
    mcpWrites: [] as Array<{ message: string; files?: unknown[] }>,
    uploads: [] as Array<{ size: number; contentType: string }>,
    actions: [] as Array<{ method: string; url: string; body?: unknown }>,
    inits: 0,
};
const mcpSessions = new Set<string>();

const server: Server = createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const binary = Buffer.concat(chunks);
    const raw = binary.toString('utf8');
    if (req.headers.authorization !== `Bearer ${KEY}`) {
        res.writeHead(401, { 'WWW-Authenticate': 'Bearer realm="MemorySkills"' }).end('{"code":"SESSION_INVALID"}');
        return;
    }
    if (req.url === API_PATHS.upload) {
        log.uploads.push({ size: binary.length, contentType: String(req.headers['content-type'] ?? '') });
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'OK', msg: 'OK', data: { file_id: 'file-1' } }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.quota)) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 'OK', msg: 'OK', data: { total: 100, base: 100, purchased: 0, used: 7, available: 93, usage_percent: 7, status: 'active' },
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.workSources)) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 0, msg: 'OK', data: [{ source: 'service_api', message_count: 1, latest_at: null }, { source: 'mcp', message_count: 2, latest_at: null }],
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.workConversations)) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 0, msg: 'OK', data: { items: [{ id: 'c1', title: '测试会话' }], page: { page: 1, pagesize: 20, total: 1, hasnext: false } },
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.shortTerm)) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 'OK', msg: 'OK', data: {
                short_term: [{ message: '最近在学 Rust', answer: '正在学习 Rust' }],
                long_term: [], entity: 2, retrieval_number: 3, long_term_number: 1,
            },
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.memos)) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 'OK', msg: 'OK', data: {
                items: [{ id: 'm1', statement: '下周三交报告', status: 'ongoing', start_date: null, end_date: null, is_time_unspecified: true }],
                counts: { total: 1 },
            },
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.workMessages)) {
        const page = Number(new URL(req.url, 'http://x').searchParams.get('page') ?? '1');
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 0, msg: 'OK', data: {
                items: page === 2
                    ? [{ role: 'user', content: '第 2 页消息' }]
                    : [
                        { role: 'user', content: '上次讨论的发布计划是什么', meta_data: { files: [{ type: 'image', name: 'plan.png', file_type: 'image/png', size: 2048 }] } },
                        { role: 'assistant', content: '计划周五发布' },
                    ],
            },
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.workDetail)) {
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 0, msg: 'OK', data: {
                theme: '发布计划', summary: '周五发布', question: ['待确认回滚'], takeaways: ['先灰度'], info_score: 9,
            },
        }));
        return;
    }
    if (req.method === 'GET' && req.url?.startsWith(API_PATHS.personality)) {
        const url = req.url;
        if (url.includes('/pending/entries/')) {
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
                code: 'OK', msg: 'OK', data: {
                    end_user_id: 'u-1', batch_id: 'batch-1', entry_id: '22222222-2222-2222-2222-222222222222',
                    word: '直接', dimension: 'judgment', ai_interaction_rule: '直接指出问题',
                    applicable_scope: '代码评审', formation_basis: '用户偏好', user_preferences: [], metadata: [],
                    generated_at: 1700000000000, expires_at: null,
                },
            }));
            return;
        }
        if (url.includes('/entries/')) {
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
                code: 'OK', msg: 'OK', data: {
                    id: '11111111-1111-1111-1111-111111111111', end_user_id: 'u-1', word: '温和',
                    dimension: 'expression', ai_interaction_rule: '先复述需求再给建议',
                    applicable_scope: '所有对话', formation_basis: '用户偏好', user_preferences: [], metadata: [],
                    updated_at: 1700000000000,
                },
            }));
            return;
        }
        if (url.startsWith(API_PATHS.pendingPersonality)) {
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
                code: 'OK', msg: 'OK', data: {
                    end_user_id: 'u-1', workspace_id: 'w-1', batch_id: 'batch-1',
                    generated_at: 1700000000000, expires_at: null,
                    words: [{ entry_id: '22222222-2222-2222-2222-222222222222', word: '直接', dimension: 'judgment' }],
                    remaining_count: 1,
                },
            }));
            return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({
            code: 'OK', msg: 'OK', data: {
                end_user_id: 'u-1',
                words: [{ id: '11111111-1111-1111-1111-111111111111', word: '温和', dimension: 'expression' }],
                dimensions: { expression: 1, judgment: 0, collaboration: 0, emotion_response: 0, relationship_boundary: 0, commitment_habit: 0 },
            },
        }));
        return;
    }
    const body = raw ? JSON.parse(raw) as Record<string, any> : {};
    if (req.url?.startsWith(API_PATHS.personality) || req.url?.startsWith(API_PATHS.permanentMemories)) {
        log.actions.push({ method: req.method ?? '', url: req.url, body: raw ? JSON.parse(raw) : undefined });
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'OK', msg: 'OK', data: { ok: true } }));
        return;
    }
    if (req.url === API_PATHS.write) {
        log.writes.push(body.message);
        res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ code: 'OK', msg: 'OK', data: { task_id: 't' } }));
        return;
    }
    if (req.url !== API_PATHS.mcp) { res.writeHead(404).end(); return; }
    const sse = (message: unknown, headers: Record<string, string> = {}) => res
        .writeHead(200, { 'Content-Type': 'text/event-stream', ...headers })
        .end(`event: message\ndata: ${JSON.stringify(message)}\n\n`);
    if (body.method === 'initialize') {
        log.inits += 1;
        const sid = `sid-${log.inits}`;
        mcpSessions.add(sid);
        sse({ jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name: 'mock' } } }, { 'mcp-session-id': sid });
        return;
    }
    if (!mcpSessions.has(req.headers['mcp-session-id'] as string)) { res.writeHead(404).end('session not found'); return; }
    if (body.method === 'notifications/initialized') { res.writeHead(202).end(); return; }
    if (body.method === 'tools/call') {
        const tool = body.params?.name;
        const args = body.params?.arguments as { message: string; search_switch?: string; files?: unknown[] };
        if (tool === 'write_memory') {
            log.mcpWrites.push({ message: args.message, files: args.files });
            sse({
                jsonrpc: '2.0',
                id: body.id,
                result: { content: [{ type: 'text', text: JSON.stringify({ status: 'accepted' }) }], structuredContent: { status: 'accepted' }, isError: false },
            });
            return;
        }
        const { message, search_switch: mode } = args;
        log.calls.push({ message, mode });
        if (mode === 'deep') { res.writeHead(429).end('{"code":"SLOW_READ_BUSY"}'); return; }
        const answer = mode === 'meta' ? '<user-info>\n喜欢蓝莓酸奶\n</user-info>\n' : `记忆(${mode}): ${message}`;
        sse({ jsonrpc: '2.0', id: body.id, result: { content: [{ type: 'text', text: JSON.stringify({ answer }) }], structuredContent: { answer }, isError: false } });
        return;
    }
    res.writeHead(400).end();
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
after(() => new Promise<void>((resolve) => server.close(() => resolve())));
const address = server.address();
assert.ok(address !== null && typeof address === 'object');
const portal = `http://127.0.0.1:${address.port}`;

interface FakeHost {
    warnings: string[];
    tools: Map<string, ToolRegistration>;
    turn(userText: string, answer: string): void;
    turnWith(content: unknown[], answer: string): void;
    preStep(text: string, history?: SessionEvent[]): Promise<{ messages: Message[] }>;
    set(next: Partial<ConfigSnapshot>): void;
    dispose(): void;
    route(path: string): ConnectionRoute | undefined;
}

/** Fake host. `layer` overrides config; returns drivers for hooks/events. */
function fakeHost(
    layer: Record<string, unknown> = {},
    { key = KEY, attachments, connection = false }: { key?: string; attachments?: unknown; connection?: boolean } = {},
): FakeHost {
    const handlers = new Map<string, (...args: any[]) => any>();
    const effects: Array<() => void> = [];
    const warnings: string[] = [];
    const connectionRoutes = new Map<string, ConnectionRoute>();
    let values = {
        ...snapshotConfig(Config({ portalURL: portal, apiKeyEnv: 'MS_TEST_KEY', ...layer })),
    } as ConfigSnapshot;
    const config = Object.fromEntries(Object.keys(values).map((field) => [
        field,
        field === 'enabled' ? values[field] : { get: () => values[field] },
    ])) as unknown as PluginConfig;
    const tools = new Map<string, ToolRegistration>();
    const ctx = {
        logger: { info: () => {}, warn: (message: string) => warnings.push(message), error: () => {} },
        on: (event: string, handler: (...args: any[]) => any) => { handlers.set(event, handler); return () => handlers.delete(event); },
        effect: (effect: () => () => void) => { effects.push(effect()); },
        get: (name: string) => {
            if (name === 'credentials') return { resolve: async (ref: string) => (ref === 'MS_TEST_KEY' && key ? { value: key } : undefined) };
            if (name === 'attachments') return attachments;
            return undefined;
        },
        inject: (deps: string[], callback: (context: unknown) => void) => {
            if (deps[0] === 'connection') {
                if (connection) {
                    callback({
                        connection: {
                            fetch: {
                                register: (route: ConnectionRoute) => {
                                    connectionRoutes.set(route.path, route);
                                    return async () => { connectionRoutes.delete(route.path); };
                                },
                            },
                        },
                        effect: (effect: () => () => void) => { effects.push(effect()); },
                    });
                }
                return;
            }
            callback({
                tools: { register: (definition: ToolRegistration) => { tools.set(definition.name, definition); return () => tools.delete(definition.name); } },
                effect: (effect: () => () => void) => { effects.push(effect()); },
            });
        },
    } as unknown as PluginContext;
    apply(ctx, config);
    const session: Session = { id: 's-1', header: {}, readEvents: async () => [] };
    let time = Date.parse('2026-10-22T04:00:00Z');
    const emit = (type: string, data?: unknown) => {
        handlers.get('session/event')?.(session, { type, data, time: (time += 1000) });
    };
    return {
        warnings,
        tools,
        turn(userText, answer) {
            this.turnWith([{ type: 'text', text: userText }], answer);
        },
        turnWith(content, answer) {
            emit('turn/start');
            emit('user/message', { role: 'user', source: { kind: 'user' }, content });
            emit('assistant/message', { message: { content: [{ type: 'text', text: answer }] } });
            emit('turn/end', { reason: { kind: 'completed' } });
        },
        async preStep(text, history = []) {
            const message = { role: 'user', source: { kind: 'user' }, content: [{ type: 'text', text }] };
            const withLog = { ...session, readEvents: async () => history };
            return handlers.get('agent/pre-step')!(
                { agent: { session: withLog }, step: 1, signal: new AbortController().signal },
                async () => ({ kind: 'continue', messages: [message] }),
            );
        },
        set(next) {
            values = { ...values, ...next };
            handlers.get('loader/volatile-update')?.();
        },
        dispose: () => effects.forEach((dispose) => dispose?.()),
        route: (path) => connectionRoutes.get(path),
    };
}

const reset = () => { log.writes.length = 0; log.calls.length = 0; log.mcpWrites.length = 0; log.uploads.length = 0; log.actions.length = 0; };
const settle = () => sleep(150);

test('profile (meta) is injected on the first turn only; recall off by default', async () => {
    const host = fakeHost();
    const first = await host.preStep('我喜欢吃什么');
    assert.equal(first.messages.length, 2);
    const injected = first.messages[1]!;
    assert.equal(injected.source?.kind, 'memoryskills-memory');
    assert.match((injected.content?.[0] as { text: string }).text, /^\[MemorySkills profile/);
    assert.match((injected.content?.[0] as { text: string }).text, /喜欢蓝莓酸奶/);
    assert.doesNotMatch((injected.content?.[0] as { text: string }).text, /user-info/);
    assert.deepEqual(log.calls.map((call) => call.mode), ['meta']);
    const again = await host.preStep('再问一次', [{ type: 'user/message', data: injected }]);
    assert.equal(again.messages.length, 1, 'profile already in history: not reloaded');
});

test('per-turn recall when enabled, reusing one MCP session', async () => {
    const inits = log.inits;
    const host = fakeHost({ profile: false, recall: true, searchSwitch: 'quick' });
    const out = await host.preStep('我住在哪个城市');
    assert.match((out.messages[1]!.content?.[0] as { text: string }).text, /记忆\(quick\): 我住在哪个城市/);
    await host.preStep('我养了什么宠物');
    assert.equal(log.inits - inits, 1);
});

test('a forgotten MCP session is re-initialized once', async () => {
    const host = fakeHost({ profile: false, recall: true });
    await host.preStep('第一次');
    const inits = log.inits;
    mcpSessions.clear();
    const out = await host.preStep('第二次');
    assert.match((out.messages[1]!.content?.[0] as { text: string }).text, /第二次/);
    assert.equal(log.inits - inits, 1);
});

test('memory_search: chosen mode, and deep shed by 429 falls back to quick', async () => {
    const host = fakeHost();
    const tool = host.tools.get('memory_search');
    assert.ok(tool);
    const properties = (tool.parameters as any).properties;
    assert.deepEqual(properties.search_switch.enum, ['express', 'quick', 'normal', 'deep']);
    assert.match(tool.description, /NOT recalled automatically/);
    const exec = { signal: new AbortController().signal };
    assert.equal(((await tool.execute({ query: '旅行', search_switch: 'normal' }, exec)) as { answer: string }).answer, '记忆(normal): 旅行');
    const deep = (await tool.execute({ query: '旅行', search_switch: 'deep' }, exec)) as { answer: string };
    assert.match(deep.answer, /^\[mode "deep" unavailable; results below are from "quick"\]\n记忆\(quick\)/);
    host.set({ toolSearchSwitches: ['express'] });
    assert.deepEqual((host.tools.get('memory_search')!.parameters as any).properties.search_switch.enum, ['express']);
});

test('batch mode writes every 3 turns as one labelled transcript', async () => {
    reset();
    const host = fakeHost();
    host.turn('我叫小陈', '你好小陈');
    host.turn('我对花生过敏', '记住了');
    await settle();
    assert.equal(log.writes.length, 0);
    host.turn('我喜欢燕麦拿铁', '好的');
    await settle();
    assert.equal(log.writes.length, 1);
    const write = log.writes[0]!;
    assert.match(write, /^\[对话时间 2026-10-22T04:00:01\.000Z\]\n用户：我叫小陈\n助手：你好小陈\n\n\[对话时间/);
    assert.match(write, /用户：我对花生过敏/);
    assert.match(write, /用户：我喜欢燕麦拿铁\n助手：好的$/);
});

test('turn mode writes immediately; unload flushes pending batch turns', async () => {
    reset();
    const host = fakeHost({ writeMode: 'turn' });
    host.turn('a1', 'b1');
    await settle();
    assert.equal(log.writes.length, 1);
    host.set({ writeMode: 'batch' });
    host.turn('a2', 'b2');
    await settle();
    assert.equal(log.writes.length, 1);
    host.dispose();
    await settle();
    assert.equal(log.writes.length, 2);
    assert.match(log.writes[1]!, /用户：a2/);
});

test('transcripts are split at 8000 chars and long answers clipped', () => {
    const cfg = { language: 'en', maxAssistantChars: 10 };
    const turns = Array.from({ length: 3 }, (_, index) => ({ at: `t${index}`, user: ['x'.repeat(3000)], assistant: 'y'.repeat(50) }));
    const out = renderTranscripts(turns, cfg);
    assert.equal(out.length, 2);
    assert.ok(out.every((message) => message.length <= 8000));
    assert.match(out[0]!, /Assistant: y{10}…/);
    assert.match(out[0]!, /^\[Conversation at t0\]\nUser: /);
});

test('images: uploaded once and attached to MCP write_memory', async () => {
    reset();
    const host = fakeHost(
        { writeMode: 'turn', attachments: 'images', maxAttachmentMB: 1 },
        {
            attachments: {
                readImage: async () => ({ data: Uint8Array.from([1, 2, 3]) }),
                readFileStream: async function* () { /* no files in this test */ },
            },
        },
    );
    const image = { type: 'image', attachment: { attachmentId: 'sha256:abcd', name: 'pic.png', mediaType: 'image/png', bytes: 3 } };
    host.turnWith([{ type: 'text', text: '看看这张图' }, image], '看到了');
    await settle();
    assert.equal(log.writes.length, 0, 'attachment writes use MCP write_memory');
    assert.equal(log.uploads.length, 1);
    assert.match(log.uploads[0]!.contentType, /multipart\/form-data/);
    assert.equal(log.mcpWrites.length, 1);
    assert.match(log.mcpWrites[0]!.message, /用户：看看这张图/);
    assert.deepEqual(log.mcpWrites[0]!.files, [{
        type: 'image', transfer_method: 'local_file', upload_file_id: 'file-1', name: 'pic.png', size: 3, file_type: 'image/png',
    }]);
});

test('panel route: quota and work sections work; panel=false disables panel sections', async () => {
    const host = fakeHost({ panel: true }, { connection: true });
    const route = host.route(INSIGHTS_PATH);
    assert.ok(route, 'insights route registered when connection is present');
    const quota = await (await route.fetch(new Request('http://127.0.0.1/x?section=quota'))).json() as any;
    assert.equal(quota.configured, true);
    assert.equal(quota.quota.available, 93);
    const work = await (await route.fetch(new Request('http://127.0.0.1/x?section=work'))).json() as any;
    assert.equal(work.configured, true);
    assert.equal(work.conversations.ok, true);
    assert.equal(work.conversations.data.items[0].title, '测试会话');
    assert.equal(work.sources.data[1].source, 'mcp');
    const personality = await (await route.fetch(new Request('http://127.0.0.1/x?section=personality'))).json() as any;
    assert.equal(personality.personality.ok, true);
    assert.equal(personality.personality.data.words[0].word, '温和');
    assert.equal(personality.personality.data.dimensions.expression, 1);
    assert.equal(personality.pending.data.batch_id, 'batch-1');
    const entryId = '11111111-1111-1111-1111-111111111111';
    const entry = await (await route.fetch(new Request(`http://127.0.0.1/x?section=personality-entry&entry_id=${entryId}`))).json() as any;
    assert.equal(entry.entry.ok, true);
    assert.equal(entry.entry.data.ai_interaction_rule, '先复述需求再给建议');
    const pendingEntryId = '22222222-2222-2222-2222-222222222222';
    const pendingEntry = await (await route.fetch(new Request(`http://127.0.0.1/x?section=personality-pending-entry&entry_id=${pendingEntryId}&batch_id=batch-1`))).json() as any;
    assert.equal(pendingEntry.entry.ok, true);
    assert.equal(pendingEntry.entry.data.ai_interaction_rule, '直接指出问题');
    assert.equal((await route.fetch(new Request('http://127.0.0.1/x?section=personality-entry&entry_id=bad'))).status, 400);
    const page2 = await (await route.fetch(new Request('http://127.0.0.1/x?section=work-messages&conversation_id=c1&page=2&pagesize=20'))).json() as any;
    assert.equal(page2.messages.items[0].content, '第 2 页消息');
    const disabled = fakeHost({ panel: false }, { connection: true });
    const res = await disabled.route(INSIGHTS_PATH)!.fetch(new Request('http://127.0.0.1/x?section=overview'));
    assert.equal(res.status, 404);
});

test('extended tools: memory_short_term and memory_work', async () => {
    const host = fakeHost();
    const shortTool = host.tools.get('memory_short_term');
    const workTool = host.tools.get('memory_work');
    assert.ok(shortTool);
    assert.ok(workTool);
    const exec = { signal: new AbortController().signal };
    const short = await shortTool.execute({ scope: 'current', limit: 3 }, exec) as { text: string };
    assert.match(short.text, /最近在学 Rust/);
    assert.match(short.text, /下周三交报告/);
    const overview = await workTool.execute({}, exec) as { text: string };
    assert.match(overview.text, /service_api=1/);
    assert.match(overview.text, /测试会话/);
    const detail = await workTool.execute({ conversation_id: 'c1', limit: 5 }, exec) as { text: string };
    assert.match(detail.text, /上次讨论的发布计划是什么/);
    assert.match(detail.text, /\[attachments: plan\.png\]/);
    assert.match(detail.text, /theme: 发布计划/);
    const disabled = fakeHost({ tool: false });
    assert.equal(disabled.tools.size, 0);
});

test('actions route forwards personality and permanent-memory mutations', async () => {
    reset();
    const host = fakeHost({ panel: true }, { connection: true });
    const route = host.route(ACTIONS_PATH);
    assert.ok(route, 'actions route registered when connection is present');
    const post = async (body: Record<string, unknown>) => {
        const res = await route.fetch(new Request('http://127.0.0.1/x', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }));
        return { status: res.status, body: await res.json() as any };
    };
    const entry = '11111111-1111-1111-1111-111111111111';
    assert.equal((await post({ action: 'personality-confirm', entry_id: entry, ai_interaction_rule: 'Rule', applicable_scope: 'work' })).status, 200);
    assert.equal((await post({ action: 'personality-reject', entry_id: entry, batch_id: 'batch-1' })).status, 200);
    assert.equal((await post({ action: 'personality-update', entry_id: entry, ai_interaction_rule: 'Rule 2' })).status, 200);
    assert.equal((await post({ action: 'personality-delete', entry_id: entry })).status, 200);
    assert.equal((await post({ action: 'personality-restore', entry_id: entry })).status, 200);
    assert.equal((await post({ action: 'permanent-unmark', node_id: 'neo4j:1' })).status, 200);
    assert.equal(log.actions.length, 6);
    assert.equal(log.actions[0]!.method, 'POST');
    assert.match(log.actions[0]!.url, /pending\/entries\/11111111-1111-1111-1111-111111111111\/confirm$/);
    assert.deepEqual(log.actions[0]!.body, { ai_interaction_rule: 'Rule', applicable_scope: 'work' });
    assert.equal(log.actions[3]!.method, 'DELETE');
    assert.equal(log.actions[5]!.method, 'PATCH');
    const invalid = await post({ action: 'personality-confirm', entry_id: 'bad', ai_interaction_rule: 'Rule', applicable_scope: 'work' });
    assert.equal(invalid.status, 400);
    assert.equal(invalid.body.ok, false);
});

test('missing key: warns, recall fails soft, turn still proceeds', async () => {
    const host = fakeHost({ recall: true }, { key: '' });
    const out = await host.preStep('我是谁');
    assert.equal(out.messages.length, 1);
    await settle();
    assert.ok(host.warnings.some((warning) => /no API key under MS_TEST_KEY/.test(warning)));
    assert.ok(host.warnings.some((warning) => /profile load failed/.test(warning)));
});

test('SSE parser picks the reply with the matching id', () => {
    const body = 'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/progress"}\n\nevent: message\ndata: {"jsonrpc":"2.0","id":7,"result":{}}\n\n';
    const expected: JsonRpcReply = { jsonrpc: '2.0', id: 7, result: {} } as JsonRpcReply;
    assert.deepEqual(parseRpcBody('text/event-stream', body, 7), expected);
});
