import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';

const DEFAULT_ORIGIN = 'http://127.0.0.1:64357';
const DEFAULT_LOG = '/tmp/mbdsh-design/web-070b.log';
const DEADLINE = 15_000;
const CHANNEL_DEADLINE = 30_000;
const HIDDEN = '[已隐藏]';
const AUTH_PREFIXES = ['?token=', '&token=', '%3ftoken%3d', '%26token%3d', 'cookie:', 'set-cookie:', 'authorization:', 'bearer ', '"token":', '"cookie":', '"authorization":'];

export class AdapterError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'AdapterError';
    this.status = status;
  }
}

export function upstreamError(code) {
  switch (code) {
    case 'session/not-found':
      return new AdapterError('会话不存在或已移除。', 404);
    case 'session/writer-held':
    case 'session/agent-busy':
      return new AdapterError('会话正由其他连接使用。', 409);
    case 'agent-preset/not-found':
    case 'agent-preset/invalid':
      return new AdapterError('该熊预设在当前 dsh 服务中不可用。', 409);
    case 'session/provider-credentials-unavailable':
    case 'session/provider-models-unavailable':
    case 'session/model-unavailable':
      return new AdapterError('当前会话的模型不可用。', 503);
    case 'settings/conflict':
      return new AdapterError('设置已被修改，请重新读取后再保存。', 409);
    case 'settings/rejected':
      return new AdapterError('dsh 未能保存服务设置。');
    case 'credential/rejected':
      return new AdapterError('dsh 未能保存 API Key。');
    default:
      return new AdapterError('dsh 请求失败，请重试。');
  }
}

export class SecretFilter {
  #values = new Set();

  remember(value) {
    if (typeof value === 'string' && value.length > 0) this.#values.add(value);
  }

  #maskKnown(text) {
    for (const secret of this.#values) text = text.replaceAll(secret, HIDDEN);
    return text;
  }

  scrub(value) {
    if (typeof value === 'string') {
      return this.#maskKnown(value)
        .replace(/([?&]token\s*=)[^\s&#"'<>]+/gi, '$1' + HIDDEN)
        .replace(/(%(?:3f|26)token%3d)[^\s"'<>]+/gi, '$1' + HIDDEN)
        .replace(/\b((?:set-)?cookie|authorization)\s*:\s*[^\r\n]+/gi, '$1: ' + HIDDEN)
        .replace(/\bBearer\s+[^\s,;"'<>]+/gi, 'Bearer ' + HIDDEN)
        .replace(/sk-service-[A-Za-z0-9_-]+/gi, HIDDEN)
        .replace(/("(?:token|cookie|authorization)"\s*:\s*")[^"]+/gi, '$1' + HIDDEN);
    }
    if (Array.isArray(value)) return value.map((item) => this.scrub(item));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([key, item]) => [
        this.scrub(key),
        /^(?:token|cookie|set-cookie|authorization)$/i.test(key) ? HIDDEN : this.scrub(item),
      ]));
    }
    return value;
  }

  // Hold only a possible secret prefix at the end of an unfinished model stream.
  scrubPartial(text) {
    text = this.#maskKnown(text);
    let hold = 0;
    const lowerText = text.toLowerCase();
    for (const prefix of AUTH_PREFIXES) {
      for (let n = Math.min(prefix.length, text.length); n > hold; n--) {
        if (lowerText.endsWith(prefix.slice(0, n))) {
          hold = n;
          break;
        }
      }
    }
    for (const secret of this.#values) {
      for (let n = Math.min(secret.length - 1, text.length); n > hold; n--) {
        if (text.endsWith(secret.slice(0, n))) {
          hold = n;
          break;
        }
      }
    }
    return this.scrub(text.slice(0, text.length - hold));
  }

  clear() {
    this.#values.clear();
  }
}

function parseOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new AdapterError('DSH_WEB_ORIGIN 必须是本机 HTTP 地址。', 500);
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.hostname !== '127.0.0.1' ||
      url.pathname !== '/' || url.search || url.hash || url.username || url.password) {
    throw new AdapterError('DSH_WEB_ORIGIN 必须是本机 HTTP 地址。', 500);
  }
  return url.origin;
}

async function readLaunchToken(path) {
  let content;
  try {
    content = await readFile(path, 'utf8');
  } catch {
    throw new AdapterError('无法读取 dsh Web 启动日志。', 503);
  }
  const line = content.split(/\r?\n/).findLast((value) => value.startsWith('dsh web:'));
  try {
    const token = new URL(line?.slice('dsh web:'.length).trim()).searchParams.get('token');
    if (/^[A-Za-z0-9_-]{43}$/.test(token ?? '')) return token;
  } catch {
    // A malformed URL error can quote the original line.
  }
  throw new AdapterError('dsh Web 启动日志缺少有效链接。', 503);
}

function transportError() {
  return new AdapterError('无法连接本机 dsh Web，正在重连。', 503);
}

export class DshTransport {
  #origin;
  #logPath;
  #filter;
  #current;
  #connecting;
  #closed = false;
  #onLost;
  #onEvent;

  constructor({ origin = process.env.DSH_WEB_ORIGIN || DEFAULT_ORIGIN,
    logPath = process.env.DSH_WEB_LOG || DEFAULT_LOG, filter, onLost, onEvent }) {
    this.#origin = parseOrigin(origin);
    this.#logPath = logPath;
    this.#filter = filter;
    this.#onLost = onLost;
    this.#onEvent = onEvent;
  }

  async connect() {
    if (this.#closed) throw transportError();
    if (this.#current?.clientId) return this.#current;
    if (this.#connecting) return this.#connecting;
    const attempt = this.#handshake();
    this.#connecting = attempt;
    try {
      return await attempt;
    } finally {
      if (this.#connecting === attempt) this.#connecting = undefined;
    }
  }

  async #handshake() {
    const token = await readLaunchToken(this.#logPath);
    if (this.#closed) throw transportError();
    this.#filter.remember(token);
    const url = new URL('/connect', this.#origin);
    url.searchParams.set('token', token);
    url.searchParams.set('interactions', 'answer');
    let response;
    try {
      response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(DEADLINE) });
    } catch {
      throw transportError();
    }
    if (this.#closed) throw transportError();
    if (response.status !== 302) {
      throw new AdapterError('dsh Web 鉴权失败，请检查服务与启动日志。', 503);
    }
    const header = response.headers.getSetCookie()[0];
    const cookie = header?.split(';', 1)[0];
    if (!cookie || !/^[\w.-]+=[^\s;]+$/.test(cookie)) throw transportError();
    this.#filter.remember(cookie);
    this.#filter.remember(cookie.slice(cookie.indexOf('=') + 1));
    const mux = new URL('/api/remote.mux', this.#origin);
    mux.protocol = mux.protocol === 'https:' ? 'wss:' : 'ws:';
    let socket;
    try {
      socket = new WebSocket(mux, { headers: { cookie } });
    } catch {
      throw transportError();
    }
    const ready = Promise.withResolvers();
    const current = { socket, cookie, streams: new Map(), ready, clientId: null, lifetime: new AbortController() };
    this.#current = current;
    const deadline = setTimeout(() => this.#lose(current), DEADLINE);
    socket.addEventListener('open', () => {
      if (current !== this.#current) return;
      this.stream(current, '$events', {}, (frame) => {
        if (!current.clientId) {
          if (frame?.type !== 'ready' || typeof frame.clientId !== 'string' || !frame.clientId) {
            this.#lose(current);
            return;
          }
          current.clientId = frame.clientId;
          ready.resolve(current);
        } else {
          this.#onEvent(current, frame);
        }
      }, () => this.#lose(current));
    }, { once: true });
    socket.addEventListener('message', (event) => this.#receive(current, event.data));
    socket.addEventListener('error', () => this.#lose(current), { once: true });
    socket.addEventListener('close', () => this.#lose(current), { once: true });
    try {
      return await ready.promise;
    } finally {
      clearTimeout(deadline);
    }
  }

  stream(current, endpoint, args, item, end) {
    const streamId = randomUUID();
    const send = (frame) => current.socket.send(JSON.stringify({ ...frame, streamId }));
    if (current !== this.#current || current.socket.readyState !== WebSocket.OPEN) {
      queueMicrotask(() => end(transportError()));
      return () => {};
    }
    current.streams.set(streamId, { item, end });
    try {
      send({ type: 'open', endpoint, payload: { args } });
    } catch {
      this.#lose(current);
    }
    return () => {
      if (current.streams.delete(streamId) && current.socket.readyState === WebSocket.OPEN) {
        try {
          send({ type: 'cancel' });
        } catch {
          this.#lose(current);
        }
      }
    };
  }

  #receive(current, data) {
    if (current !== this.#current) return;
    let frame;
    try {
      frame = JSON.parse(data);
    } catch {
      this.#lose(current);
      return;
    }
    if (!frame || typeof frame.streamId !== 'string') {
      this.#lose(current);
      return;
    }
    const stream = current.streams.get(frame.streamId);
    if (!stream) return;
    if (frame.type === 'item') {
      try {
        stream.item(frame.value);
      } catch {
        this.#lose(current);
      }
      return;
    }
    if (frame.type !== 'end' && frame.type !== 'error') {
      this.#lose(current);
      return;
    }
    current.streams.delete(frame.streamId);
    stream.end(frame.type === 'error' ? upstreamError(frame.error?.code) : undefined);
  }

  async rpc(current, endpoint, args) {
    const result = await this.#request(current, '/api', endpoint, { args }, DEADLINE);
    if (!result.ok) throw upstreamError(result.error?.code);
    return result.value;
  }

  async channel(current, channel, endpoint, payload) {
    const result = await this.#request(current, channel, endpoint, payload, CHANNEL_DEADLINE);
    return this.#filter.scrub(result);
  }

  async #request(current, channel, endpoint, payload, deadline) {
    if (current !== this.#current) throw transportError();
    const url = new URL(this.#origin);
    url.pathname = `${channel}/${endpoint}`;
    const rpcId = randomUUID();
    let response;
    try {
      response = await fetch(url, {
        method: 'POST',
        redirect: 'manual',
        headers: { 'content-type': 'application/json', cookie: current.cookie },
        body: JSON.stringify({ type: 'client-request', rpcId, method: endpoint, payload }),
        signal: AbortSignal.any([current.lifetime.signal, AbortSignal.timeout(deadline)]),
      });
    } catch {
      throw transportError();
    }
    if (response.status === 401) {
      this.#lose(current);
      throw transportError();
    }
    if (channel !== '/api') {
      if (response.status === 404 || response.status === 405) {
        throw new AdapterError('MemoryBear 插件通道不可用，请检查插件版本。');
      }
      if (response.status === 403) throw new AdapterError('当前连接无法访问 MemoryBear 插件通道。', 403);
    }
    if (!response.ok) throw upstreamError();
    let body;
    try {
      body = await response.json();
    } catch {
      throw upstreamError();
    }
    if (body?.type !== 'server-response' || body.rpcId !== rpcId || typeof body.result?.ok !== 'boolean') {
      throw upstreamError();
    }
    return body.result;
  }

  #lose(current) {
    if (current !== this.#current) return;
    this.#current = undefined;
    current.lifetime.abort();
    const error = transportError();
    current.ready.reject(error);
    if (current.socket.readyState < WebSocket.CLOSING) current.socket.close();
    for (const stream of current.streams.values()) stream.end(error);
    current.streams.clear();
    if (current.clientId && !this.#closed) this.#onLost(current);
  }

  close() {
    this.#closed = true;
    if (this.#current) this.#lose(this.#current);
  }
}
