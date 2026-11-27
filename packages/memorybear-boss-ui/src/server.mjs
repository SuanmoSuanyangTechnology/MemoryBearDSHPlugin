import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { DsBotAdapter } from './adapter/ds-bot.mjs';
import { DshWebAdapter } from './adapter/dsh-web.mjs';
import { SecretFilter } from './adapter/transport.mjs';
import { BEARS } from '../public/helpers.mjs';
import { createMetrics } from './metrics.mjs';

const LOOPBACK_HOST = '127.0.0.1';
const DEFAULT_PORT = 64400;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_BOT_AVATAR_LENGTH = 160_000;
const MAX_SETTING_LENGTH = 2048;
const LOOPBACK_ADDRESSES = new Set([LOOPBACK_HOST, '::1', '::ffff:127.0.0.1']);
const ACCESS_STATES = new Set(['ok', 'missing-scope', 'error']);
const secretFilter = new SecretFilter();
const SESSION_ROUTE = /^\/api\/sessions\/([a-zA-Z0-9_-]{1,180})(?:\/(events|messages|approvals|questions|views|cancel))?$/;
const PRESETS = new Set(BEARS.map(bear => bear.id));
const BOT_AVATAR = /^data:image\/(?:png|jpeg|webp|gif|svg\+xml);base64,[A-Za-z0-9+/]+={0,2}$/;
const STATIC = new Map([
  ['/', ['../public/index.html', 'text/html; charset=utf-8']],
  ['/app.mjs', ['../public/app.mjs', 'text/javascript; charset=utf-8']],
  ['/helpers.mjs', ['../public/helpers.mjs', 'text/javascript; charset=utf-8']],
  ['/styles.css', ['../public/styles.css', 'text/css; charset=utf-8']],
  ...BEARS.map(bear => {
    const fileName = `bear-${bear.key}.png`;
    return [`/assets/${fileName}`, [`../../dsh-memorybear-admin/assets/icons/png/${fileName}`, 'image/png']];
  }),
]);

const ERRORS = {
  400: '请求参数无效。',
  403: '请求的主机或来源不受信任。',
  404: '未找到页面或对话。',
  405: '此入口不支持该请求方式。',
  409: '对话当前状态不支持该操作，请刷新后重试。',
  413: '请求内容过长。',
  415: '请使用 JSON 请求。',
  502: '暂时无法与小熊服务通信，请稍后重试。',
  503: '小熊服务正在重连，请稍后重试。',
};

class RequestError extends Error {
  constructor(status, message = ERRORS[status]) {
    super(message);
    this.status = status;
  }
}

function json(response, status, value) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(value));
}

async function readJson(request, maxBytes = MAX_BODY_BYTES) {
  if (request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase() !== 'application/json') {
    throw new RequestError(415);
  }
  if (Number(request.headers['content-length']) > maxBytes) throw new RequestError(413);
  const buffer = [];
  let size = 0;
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBytes) {
      request.resume();
      throw new RequestError(413);
    }
    buffer.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(buffer).toString('utf8'));
  } catch (error) {
    if (error instanceof SyntaxError) throw new RequestError(400);
    throw error;
  }
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new RequestError(400);
  return value;
}

const isText = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;

function botPayload({ name, role, instructions, model, color, avatar, skills }) {
  const cleanName = typeof name === 'string' ? name.trim() : '';
  if (!cleanName || cleanName.length > 40) {
    throw new RequestError(400, '熊的名称须为 1 至 40 个字符。');
  }
  const fields = { name: cleanName };
  for (const [key, value, max] of [
    ['role', role, 24], ['instructions', instructions, MAX_BODY_BYTES], ['model', model, 240], ['color', color, 80],
  ]) {
    if (value === undefined) continue;
    if (typeof value !== 'string') throw new RequestError(400);
    const trimmed = value.trim();
    if (trimmed.length > max) throw new RequestError(400);
    if (trimmed) fields[key] = trimmed;
  }
  if (avatar !== undefined) {
    if (typeof avatar !== 'string' || avatar.length > MAX_BOT_AVATAR_LENGTH || !BOT_AVATAR.test(avatar)) {
      throw new RequestError(400, '头像须使用受支持的图片 data URL，长度上限为 160,000 个字符。');
    }
    fields.avatar = avatar;
  }
  if (skills !== undefined) {
    if (!Array.isArray(skills) || !skills.every(skill => isText(skill, 80))) throw new RequestError(400);
    fields.skills = skills.map(skill => skill.trim());
  }
  return fields;
}

function normalizeBaseURL(value) {
  if (!isText(value, MAX_SETTING_LENGTH) || secretFilter.scrub(value) !== value) return;
  const source = value.trim();
  if (!URL.canParse(source)) return;
  const url = new URL(source);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return;
  const normalized = url.origin + url.pathname.replace(/\/+$/, '');
  if (normalized.length <= MAX_SETTING_LENGTH) return normalized;
}

async function checkAccess(adapter) {
  const result = await adapter.checkMemoryBearAccess().catch(() => null);
  return Object.fromEntries(['rag', 'memory'].map(scope => {
    const status = result?.[scope]?.status;
    if (!ACCESS_STATES.has(status)) return [scope, { status: 'error', message: '暂时无法完成连接测试。' }];
    if (status === 'ok') return [scope, { status }];
    const reason = result[scope].message;
    const message = typeof reason === 'string' ? secretFilter.scrub(reason).replace(/\s+/g, ' ').trim().slice(0, 160) : '';
    return [scope, { status, message: message || (status === 'missing-scope' ? '缺少权限。' : '连接测试失败。') }];
  }));
}

function subscribe(response, adapter, id) {
  response.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store, no-transform',
    'X-Accel-Buffering': 'no',
  });
  response.write('retry: 1500\n\n');
  const unsubscribe = adapter.subscribe(id, event => {
    if (response.destroyed || response.writableEnded) return;
    if (response.writableLength > 1024 * 1024) {
      response.end();
      return;
    }
    response.write(`data: ${JSON.stringify(event)}\n\n`);
  });
  const heartbeat = setInterval(() => response.write(': 保持连接\n\n'), 15000);
  response.once('close', () => {
    clearInterval(heartbeat);
    unsubscribe();
  });
}

function answerPayload(value) {
  if (value === null) return null;
  if (!Array.isArray(value) || !value.length || value.length > 20) throw new RequestError(400);
  return value.map(item => {
    if (!item || !isText(item.id, 180) || !Array.isArray(item.selected) || item.selected.length > 20
        || item.selected.some(label => !isText(label, 500))
        || (item.custom !== undefined && !isText(item.custom, 4000))) {
      throw new RequestError(400);
    }
    return { id: item.id, selected: item.selected, ...(item.custom !== undefined && { custom: item.custom }) };
  });
}

function ipv4Interfaces(interfaces) {
  return Object.values(interfaces).flat().filter(({ family }) => family === 'IPv4');
}

export function isAllowedRequest({ host, origin, secFetchSite }, { port, listenHost, interfaces, extraHosts }) {
  if (secFetchSite === 'cross-site' || secFetchSite === 'same-site') return false;
  if (origin !== undefined && origin !== `http://${host}`) return false;

  if (host === `${LOOPBACK_HOST}:${port}` || host === `localhost:${port}`) return true;
  if (listenHost !== LOOPBACK_HOST && ipv4Interfaces(interfaces).some(({ address }) => host === `${address}:${port}`)) {
    return true;
  }
  return extraHosts.some(value => {
    const authority = value.trim();
    return authority !== '' && host === (/:[0-9]+$/.test(authority) ? authority : `${authority}:${port}`);
  });
}

export function createBossServer({
  port = DEFAULT_PORT, listenHost = LOOPBACK_HOST, extraHosts = [], kernel = process.env.BOSS_UI_KERNEL,
  adapter = kernel === 'dsbot' ? new DsBotAdapter() : new DshWebAdapter(),
  isLoopbackPeer = request => LOOPBACK_ADDRESSES.has(request.socket.remoteAddress),
} = {}) {
  if (!isIP(listenHost)) throw new Error('BOSS_UI_HOST 必须是有效的 IP 地址。');
  const dsBot = kernel === 'dsbot';
  const metrics = createMetrics(adapter);
  let settingsWrite = Promise.resolve();
  let accessCheck;

  const visible = session => dsBot || (PRESETS.has(session.presetId) && !metrics.isPrivate(session));

  async function saveSettings({ baseURL, apiKey, expectedRevision }) {
    const current = await adapter.getMemoryBearSettings();
    const updateURL = baseURL !== normalizeBaseURL(current.baseURL);
    if (updateURL && expectedRevision !== undefined && expectedRevision !== current.revision) {
      throw new RequestError(409, '设置已变更，请重新打开设置后重试。');
    }
    if (updateURL && !current.writable) throw new RequestError(403, '当前 dsh 配置不可写入。');
    // Read-only probes can bind a new key to the service origin on first use.
    if (apiKey !== undefined && updateURL) await Promise.allSettled([metrics.waitForIdle(), accessCheck]);
    try {
      if (apiKey !== undefined) await adapter.setMemoryBearKey(apiKey);
      if (updateURL) await adapter.updateMemoryBearBaseURL(baseURL, current.revision);
      return { saved: true, access: await checkAccess(adapter) };
    } catch (error) {
      if (error.status === 409) throw new RequestError(409, '设置已变更，请重新打开设置后重试。');
      throw error;
    } finally {
      metrics.invalidate();
    }
  }

  async function handle(request, response) {
    const { host, origin, 'sec-fetch-site': secFetchSite } = request.headers;
    const requestPort = server.address()?.port ?? port;
    const path = new URL(request.url, 'http://localhost').pathname;
    const method = request.method;
    const canWrite = isLoopbackPeer(request)
      && (host === `${LOOPBACK_HOST}:${requestPort}` || host === `localhost:${requestPort}`);
    if (path === '/api/settings' && method === 'POST' && !canWrite) {
      throw new RequestError(403, '设置只能在本机修改');
    }
    if (!isAllowedRequest({ host, origin, secFetchSite }, {
      port: requestPort,
      listenHost,
      interfaces: listenHost === LOOPBACK_HOST ? {} : networkInterfaces(),
      extraHosts,
    })) throw new RequestError(403);
    const asset = STATIC.get(path);
    if (asset) {
      if (method !== 'GET') throw new RequestError(405);
      const [file, contentType] = asset;
      const data = await readFile(new URL(file, import.meta.url));
      response.writeHead(200, {
        'Content-Type': contentType,
        'Cache-Control': contentType === 'image/png' ? 'public, max-age=3600' : 'no-cache',
      });
      response.end(data);
      return;
    }
    if (path === '/api/health') {
      if (method !== 'GET') throw new RequestError(405);
      json(response, 200, { status: 'ok' });
      return;
    }
    if (path === '/api/metrics' || path === '/api/metrics/refresh') {
      const force = path === '/api/metrics/refresh';
      if (method !== (force ? 'POST' : 'GET')) throw new RequestError(405);
      await settingsWrite;
      json(response, 200, force ? await metrics.refresh({ force }) : metrics.read());
      return;
    }
    if (path === '/api/settings/check') {
      if (method !== 'POST') throw new RequestError(405);
      await settingsWrite;
      accessCheck ??= checkAccess(adapter).finally(() => { accessCheck = undefined; });
      json(response, 200, await accessCheck);
      return;
    }
    if (path === '/api/settings') {
      if (method === 'GET') {
        const { baseURL, keyConfigured, writable, revision } = await adapter.getMemoryBearSettings();
        json(response, 200, { baseURL: normalizeBaseURL(baseURL) ?? '', keyConfigured, writable, revision, canWrite });
      } else if (method === 'POST') {
        const { baseURL: source, apiKey, expectedRevision } = await readJson(request);
        const baseURL = normalizeBaseURL(source);
        if (!baseURL) throw new RequestError(400, '请输入有效的 HTTP 或 HTTPS 服务地址。');
        if (apiKey !== undefined && (!isText(apiKey, MAX_SETTING_LENGTH) || !/^sk-service-[A-Za-z0-9_-]+$/.test(apiKey))) {
          throw new RequestError(400, 'API Key 格式无效。');
        }
        if (expectedRevision !== undefined && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)) {
          throw new RequestError(400);
        }
        const saved = settingsWrite.then(() => saveSettings({ baseURL, apiKey, expectedRevision }));
        settingsWrite = saved.then(() => {}, () => {});
        json(response, 200, await saved);
      } else {
        throw new RequestError(405);
      }
      return;
    }
    if (path === '/api/bots' || path === '/api/bots/models') {
      if (!dsBot) throw new RequestError(404);
      if (method === 'GET') {
        json(response, 200, await (path === '/api/bots' ? adapter.listBots() : adapter.listModels()));
      } else if (path === '/api/bots' && method === 'POST') {
        const fields = botPayload(await readJson(request, MAX_BODY_BYTES + MAX_BOT_AVATAR_LENGTH));
        json(response, 201, await adapter.createBot(fields));
      } else {
        throw new RequestError(405);
      }
      return;
    }
    if (path === '/api/sessions') {
      if (method === 'GET') {
        const sessions = await adapter.listSessions();
        json(response, 200, sessions.filter(visible));
      } else if (method === 'POST') {
        const { presetId } = await readJson(request);
        const validPreset = dsBot ? isText(presetId, 180) : PRESETS.has(presetId);
        if (!validPreset) throw new RequestError(400);
        json(response, 201, await adapter.createSession(presetId));
      } else {
        throw new RequestError(405);
      }
      return;
    }

    const route = path.match(SESSION_ROUTE);
    if (!route) throw new RequestError(404);
    const [, id, action] = route;
    if (action === 'views' && !dsBot) throw new RequestError(404);
    if (method !== (!action || action === 'events' ? 'GET' : 'POST')) throw new RequestError(405);
    const session = await adapter.openSession(id);
    if (!visible(session)) throw new RequestError(404);
    if (!action) {
      json(response, 200, session);
      return;
    }
    if (action === 'events') {
      if (!response.destroyed) subscribe(response, adapter, id);
      return;
    }

    if (action === 'cancel') {
      await adapter.cancel(id);
    } else {
      const body = await readJson(request);
      if (action === 'messages') {
        if (!isText(body.text, 20000)) throw new RequestError(400);
        await adapter.sendMessage(id, body.text.trim());
      } else {
        if (!isText(body.reqId, 180)) throw new RequestError(400);
        if (action === 'approvals') {
          if (typeof body.allow !== 'boolean') throw new RequestError(400);
          await adapter.respondApproval(id, body.reqId, body.allow);
        } else if (action === 'views') {
          if (!isText(body.action, 180) || (body.values !== undefined &&
              (!body.values || typeof body.values !== 'object' || Array.isArray(body.values)))) {
            throw new RequestError(400);
          }
          await adapter.respondView(id, body.reqId, body.action, body.values);
        } else {
          await adapter.answerQuestion(id, body.reqId, answerPayload(body.answers));
        }
      }
    }
    json(response, 200, { ok: true });
  }

  const server = createServer((request, response) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('Referrer-Policy', 'no-referrer');
    response.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'");
    void handle(request, response).catch(error => {
      if (response.destroyed) return;
      if (response.headersSent) {
        response.end();
        return;
      }
      const status = Object.hasOwn(ERRORS, error.status) ? error.status : 502;
      json(response, status, { error: error instanceof RequestError ? error.message : ERRORS[status] });
    });
  });
  server.once('close', () => adapter.close());
  return server;
}

export async function startBossServer(options = {}) {
  const { port = DEFAULT_PORT, listenHost = LOOPBACK_HOST } = options;
  const server = createBossServer(options);
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, listenHost, () => {
      server.off('error', reject);
      resolve();
    });
  });
  return server;
}

if (import.meta.main) {
  const port = Number(process.env.BOSS_UI_PORT ?? DEFAULT_PORT);
  const listenHost = process.env.BOSS_UI_HOST ?? LOOPBACK_HOST;
  const extraHosts = (process.env.BOSS_UI_ALLOWED_HOSTS ?? '').split(',');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('BOSS_UI_PORT 必须是 1 至 65535 的整数。');
    process.exitCode = 1;
  } else {
    try {
      const server = await startBossServer({ port, listenHost, extraHosts });
      const addresses = listenHost === '0.0.0.0'
        ? new Set([LOOPBACK_HOST, ...ipv4Interfaces(networkInterfaces())
          .filter(({ internal }) => !internal).map(({ address }) => address)])
        : [listenHost];
      console.log('记忆熊老板版已启动');
      for (const address of addresses) {
        const host = address.includes(':') ? `[${address}]` : address;
        console.log(`http://${host}:${port}`);
      }
      for (const signal of ['SIGINT', 'SIGTERM']) {
        process.once(signal, () => {
          server.close();
          server.closeAllConnections();
        });
      }
    } catch (error) {
      console.error(`记忆熊老板版启动失败。${error.message}`);
      process.exitCode = 1;
    }
  }
}
