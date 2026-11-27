import { createHash } from 'node:crypto';
import { BEARS } from '../../public/helpers.mjs';
import { DshWebAdapter } from './dsh-web.mjs';
import { EventType, contentText, questionsFrom } from './events.mjs';
import { AdapterError, DshTransport, SecretFilter } from './transport.mjs';

const PRESET_BY_NAME = new Map(BEARS.map(({ name, id }) => [name, id]));
const SKILL_PACKS = {
  知识库: ['mb-kb-launch', 'mb-kb-bulk-import', 'mb-kb-repair', 'mb-kb-graph', 'mb-retrieval-diagnosis', 'mb-faq-eval'],
  记忆: ['mb-user-profile', 'mb-memory-timeline', 'mb-emotion-report', 'mb-memory-graph-explore', 'mb-memory-forgetting-review',
    'mb-memory-quality', 'mb-memory-recall-eval', 'mb-cross-user-insight', 'mb-memory-migration', 'mb-memory-integration-test'],
  配置: ['mb-memory-config-tuning', 'mb-ontology-setup', 'mb-industry-config'],
  演示: ['mb-demo-data', 'mb-demo-script', 'mb-demo-reset', 'mb-poc-setup'],
  交付: ['mb-workspace-inspection', 'mb-ops-weekly', 'mb-test-data-audit', 'mb-delivery-report', 'mb-delivery-checklist', 'mb-handover-guide'],
};
const VIEW_ACTIONS = new Set(['options', 'confirm', 'form', 'submit']);
const VIEW_INPUTS = new Set(['slider', 'choice', 'toggle', 'number']);
const noSession = () => new AdapterError('熊的对话不存在或已移除。', 404);
const noInteraction = () => new AdapterError('该请求已结束，请刷新会话。', 409);
const invalidResponse = () => new AdapterError('DS-Bot 返回的数据无效。');

function presetId(bot) {
  return PRESET_BY_NAME.get(bot.name.trim()) ?? `dsbot-${bot.id}`;
}

function botDetails(bot, state) {
  return {
    id: bot.id, name: bot.name, role: bot.role ?? '', model: bot.model ?? bot.appliedModel ?? null,
    main: state.mainBotId === bot.id || state.mainBotIds?.includes(bot.id) === true,
    presetId: presetId(bot), instructions: bot.instructions,
    hasAvatar: Boolean(bot.avatar ?? bot.avatarRef), sessionId: bot.sessionId ?? bot.id,
  };
}

function partRows(state) {
  const rows = new Map();
  for (const bot of state.bots) {
    const addThread = (head, current) => {
      [...(head.parts ?? []), head.sessionId].forEach((id, index) => {
        if (!rows.has(id)) rows.set(id, { id, bot, index, head, current: current && id === head.sessionId });
      });
    };
    addThread(bot, true);
    for (const head of bot.openParts ?? []) addThread(head, false);
  }
  return [...rows.values()];
}

function partDetails(part, state, history) {
  const { id, bot, current } = part;
  const preview = (current ? bot.preview : history?.text)?.trim();
  const createdAt = part.id === part.head.sessionId && !current ? part.head.startedAt
    : part.index === 0 ? bot.createdAt : undefined;
  return {
    id, botId: bot.id, botName: bot.name, presetId: presetId(bot), current,
    title: `${bot.name} · ${preview || '新对话'}`,
    createdAt, updatedAt: (current ? bot.lastAt : history?.time) ?? createdAt,
    running: state.partsRunning?.[id] === true,
    active: current,
  };
}

function projectView({ title, view }) {
  const actions = [];
  const inputs = [];
  const lines = [];
  const visit = node => {
    if (!node) return;
    if (VIEW_ACTIONS.has(node.type)) actions.push(node);
    if (VIEW_INPUTS.has(node.type)) inputs.push(node);
    switch (node.type) {
      case 'text':
      case 'callout':
        if (typeof node.text === 'string') lines.push(node.text);
        break;
      case 'metric':
      case 'progress': {
        const value = node.valueLabel ?? node.value ?? node.percent;
        lines.push([node.label, typeof value === 'object' ? undefined : value, node.caption].filter(item => item != null && item !== '').join(' · '));
        break;
      }
      case 'table':
        lines.push((node.columns ?? []).map(column => column.label).join(' | '));
        lines.push(...(node.rows ?? []).map(row => row.map(cell => typeof cell === 'object' ? '' : cell).join(' | ')));
        break;
      case 'chart':
        if (node.caption) lines.push(node.caption);
        for (const series of node.series ?? []) {
          if (series.name) lines.push(series.name);
          lines.push((node.categories ?? []).map((label, index) => {
            const value = series.values?.[index];
            return typeof value === 'number' ? `${label}：${value}${node.unit ?? ''}` : label;
          }).join(' / '));
        }
        break;
      case 'html':
        lines.push(node.summary || node.html?.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
        break;
      case 'sources':
        lines.push(...(node.items ?? []).map(item => item.label));
        break;
    }
    for (const child of node.children ?? []) visit(child);
  };
  visit(view);
  return { title: title || '小熊展示', body: lines.filter(Boolean).join('\n'), actions, inputs };
}

function questionEvent(question) {
  const questions = questionsFrom([question]);
  if (!questions.length) return;
  return {
    type: EventType.QUESTION, id: question.id, questions, callId: question.callId,
    time: question.askedAt, state: 'pending',
  };
}

function viewEvent(view) {
  if (!view?.id) return;
  return {
    type: EventType.QUESTION, id: view.id, view: projectView(view), callId: view.callId,
    time: view.askedAt, state: 'pending',
  };
}

function interactions(state, id) {
  return [
    questionEvent(state.questions?.[id]),
    viewEvent(state.views?.[id]),
    ...(state.work?.approvals ?? []).filter(approval => approval.sessionId === id).map(approval => ({
      type: EventType.APPROVAL, id: approval.id, toolName: approval.tool,
      reason: approval.reason, detail: { text: approval.detail?.text, code: approval.detail?.code },
      canApprove: approval.answerable === true, time: approval.at,
    })),
  ].filter(Boolean);
}

function itemKey(item) {
  const identity = [
    item.seq ?? item.id ?? item.callId ?? item.time, item.kind,
    item.text ?? item.texts ?? item.reply ?? item.answers ?? item.title,
  ];
  return createHash('sha256').update(JSON.stringify(identity)).digest('hex').slice(0, 24);
}

function itemEvents(item, state) {
  const id = itemKey(item);
  const common = { id, time: item.time };
  const assistant = text => ({ ...common, type: EventType.ASSISTANT, phase: 'committed', text });
  const user = text => ({ ...common, type: EventType.USER, text });
  switch (item.kind) {
    case 'user':
      return item.text ? [user(item.text)] : [];
    case 'bot':
      return item.text ? [assistant(item.text)] : [];
    case 'post':
    case 'relay': {
      const reply = item.reply ?? item;
      const sourceId = reply.botId ?? item.botId;
      const source = reply.name ?? item.name ?? state.bots.find(bot => bot.id === sourceId)?.name ?? '另一只小熊';
      const text = reply.text ?? reply.texts?.join('\n\n');
      return text ? [assistant(`来自 ${source}：${text}`)] : [];
    }
    case 'view':
    case 'closed': {
      if (!item.view && !item.title) return [];
      const { title, body } = projectView(item);
      return [assistant([title, body].filter(Boolean).join('\n\n'))];
    }
    case 'answer': {
      const text = item.text ?? item.answers?.flatMap(answer => [...(answer.selected ?? []), answer.custom].filter(Boolean)).join(' / ');
      return text ? [user(text)] : [];
    }
    case 'steps':
      return (item.tools ?? []).map((tool, index) => ({
        ...common, id: `${id}-${index}`, type: EventType.TOOL, name: tool.name, detail: tool.label,
        state: tool.ok === false ? 'failed' : tool.ok === true ? 'completed' : 'called',
      }));
    case 'event': {
      const label = { request: '收到协作请求', reply: '收到协作回复', report: '收到协作汇报', stopped: '协作已停止', schedule: '定时任务' }[item.role];
      const text = [item.name && `来自 ${item.name}`, item.text || label].filter(Boolean).join(' · ');
      return text ? [assistant(text)] : [];
    }
    case 'task-brief':
      return item.text ? [assistant(item.text)] : [];
    default:
      return [];
  }
}

function turnEvent(turn, phase, time, reason) {
  return { type: EventType.TURN, id: turn, turn, phase, time, reason };
}

function parkedItems(records, hidden) {
  const items = [];
  let turn;
  const tools = new Map();
  for (const { event } of records) {
    const { type, data, seq, time } = event;
    if (type === 'turn/start') {
      turn = data.turn;
      continue;
    }
    const stamp = { seq, time, turn: data.turn ?? turn };
    if (type === 'assistant/message') {
      if (hidden.has(stamp.turn)) continue;
      for (const block of data.message?.content ?? []) {
        if (block.type === 'text' && block.text.trim()) items.push({ kind: 'bot', text: block.text, ...stamp });
      }
    } else if (type === 'user/message') {
      const message = data.message ?? data;
      const source = message.source;
      const text = contentText(message.content);
      if (source?.kind === 'user') items.push({ kind: 'user', text, ...stamp });
      if (source?.kind === 'bot' && source.role === 'post') {
        items.push({ kind: 'post', text, name: source.senderName, botId: source.senderSessionId, ...stamp });
      } else if (source?.kind === 'bot' && !source.handoff && !source.deferred && ['request', 'reply', 'report', 'stopped'].includes(source.role)) {
        items.push({ kind: 'event', role: source.role, name: source.senderName, ...stamp });
      }
    } else if (type === 'tool/call') {
      if (hidden.has(stamp.turn)) continue;
      const tool = { name: data.name };
      tools.set(data.callId, tool);
      items.push({ kind: 'steps', tools: [tool], ...stamp });
    } else if (type === 'tool/result') {
      const tool = tools.get(data.message?.toolCallId);
      if (tool) tool.ok = !data.error && data.message.ok !== false;
    }
  }
  return items;
}

function historyEvents(items, state, session) {
  const events = [];
  const seen = new Set();
  let turn;
  let hasUser = false;
  const start = (id, time) => {
    if (turn !== undefined) events.push(turnEvent(turn, 'ended', time, 'completed'));
    turn = id;
    hasUser = false;
    events.push(turnEvent(turn, 'started', time));
  };
  for (const item of items) {
    const mapped = itemEvents(item, state);
    if (!mapped.length) continue;
    const number = item.turn;
    if (turn === undefined || (number !== undefined && turn !== number) || (number === undefined && hasUser && item.kind === 'user')) {
      start(number ?? `turn-${itemKey(item)}`, item.time);
    }
    if (item.kind === 'user') hasUser = true;
    seen.add(itemKey(item));
    events.push(...mapped.map(event => ({ ...event, turn })));
  }
  const since = state.work?.turns?.[session.id];
  if (session.running && (turn === undefined || (since !== undefined && items.at(-1)?.time < since))) {
    start(`live-${since ?? session.id}`, since);
  }
  const pending = interactions(state, session.id);
  if (pending.length && turn === undefined) start(`card-${pending[0].id}`, pending[0].time);
  events.push(...pending.map(event => ({ ...event, turn })));
  if (!session.running && turn !== undefined) events.push(turnEvent(turn, 'ended', items.at(-1)?.time, 'completed'));
  return { events, seen, turn, since, pending: new Map(pending.map(event => [event.id, event])) };
}

function botError(code) {
  switch (code) {
    case 'bot/not-found': return noSession();
    case 'bot/stale': return noInteraction();
    case 'bot/invalid': return new AdapterError('熊的操作参数无效。', 400);
    case 'bot/read-only': return new AdapterError('当前小熊团队为只读状态。', 403);
    case 'bot/busy': return new AdapterError('这只熊正在处理对话，请稍后重试。', 409);
    case 'bot/refused': return new AdapterError('DS-Bot 未受理操作，请核对熊的名称、模型和状态。', 409);
    default: return new AdapterError('DS-Bot 请求失败，请重试。');
  }
}

export class DsBotAdapter {
  #transport;
  #memoryBear;
  #filter = new SecretFilter();
  #watches = new Map();
  #past = new Map();
  #creating = new Map();
  #feed;
  #retry;
  #closed = false;

  constructor({ transport, memoryBear, origin, logPath } = {}) {
    this.#transport = transport ?? new DshTransport({
      origin, logPath, filter: this.#filter, onLost: () => {},
      onEvent: (current, frame) => {
        if (frame?.type !== 'waterfall' || typeof frame.eventId !== 'string') return;
        void this.#transport.rpc(current, '$events/result', {
          clientId: current.clientId, eventId: frame.eventId, outcome: { kind: 'next' },
        }).catch(() => {});
      },
    });
    this.#memoryBear = memoryBear ?? new DshWebAdapter({ origin, logPath });
  }

  getMemoryBearMetrics() { return this.#memoryBear.getMemoryBearMetrics(); }
  checkMemoryBearAccess() { return this.#memoryBear.checkMemoryBearAccess(); }
  getMemoryBearSettings() { return this.#memoryBear.getMemoryBearSettings(); }
  setMemoryBearKey(key) { return this.#memoryBear.setMemoryBearKey(key); }
  updateMemoryBearBaseURL(url, revision) { return this.#memoryBear.updateMemoryBearBaseURL(url, revision); }

  async #call(endpoint, payload, current) {
    const generation = current ?? await this.#transport.connect();
    const result = await this.#transport.rpc(generation, 'dsBot/call', { endpoint, payload });
    if (result?.ok !== true) throw botError(result?.error?.code);
    return result.value;
  }

  async #state(current) {
    const state = await this.#call('state', { locale: 'zh', avatars: 'ref' }, current);
    if (!Array.isArray(state?.bots) || state.bots.some(bot =>
      typeof bot?.id !== 'string' || typeof bot.name !== 'string' || typeof bot.sessionId !== 'string')) {
      throw invalidResponse();
    }
    return state;
  }

  async listBots() {
    const state = await this.#state();
    return this.#filter.scrub(state.bots.map(bot => botDetails(bot, state)));
  }

  async listModels() {
    const state = await this.#state();
    return this.#filter.scrub((state.models ?? []).map(model => model.ref).filter(ref => typeof ref === 'string'));
  }

  async createBot({ avatar, skills = [], ...fields }) {
    const created = await this.#call('create-bot', { ...fields, ...(avatar && { avatar: { image: avatar } }) });
    if (typeof created?.id !== 'string' || typeof created.name !== 'string') throw invalidResponse();
    const before = await this.#state();
    const bot = before.bots.find(candidate => candidate.id === created.id);
    if (!bot) throw invalidResponse();
    if (presetId(bot) !== BEARS[0].id) {
      const labels = [fields.name, fields.role, fields.instructions].join('\n');
      const requested = new Set(skills);
      const names = Object.entries(SKILL_PACKS).flatMap(([keyword, pack]) =>
        labels.includes(keyword) ? pack : pack.filter(name => requested.has(name)));
      const library = new Set((before.capabilities ?? []).filter(item => item.kind === 'skill').map(item => item.name));
      for (const name of names) {
        if (library.has(name)) await this.#call('bot-capability', { botId: bot.id, name, attached: true });
      }
    }
    const { part, state } = await this.#newPart(bot);
    return this.#filter.scrub(botDetails(part.bot, state));
  }

  async listSessions() {
    const state = await this.#state();
    return this.#filter.scrub(partRows(state).map(part => partDetails(part, state, this.#past.get(part.id))));
  }

  async #ownedPart(id) {
    const state = await this.#state();
    const part = partRows(state).find(entry => entry.id === id);
    if (!part) throw noSession();
    return { part, state };
  }

  async openSession(id) {
    const { part, state } = await this.#ownedPart(id);
    return this.#filter.scrub(partDetails(part, state, this.#past.get(id)));
  }

  async createSession(id) {
    if (this.#creating.has(id)) return this.#creating.get(id);
    const creating = this.#newSession(id);
    this.#creating.set(id, creating);
    try {
      return await creating;
    } finally {
      this.#creating.delete(id);
    }
  }

  async #newSession(id) {
    const before = await this.#state();
    const bot = before.bots.find(candidate => presetId(candidate) === id);
    if (!bot) throw new AdapterError('该职责熊尚未配置 DS-Bot。', 404);
    const { part, state } = await this.#newPart(bot);
    return this.#filter.scrub(partDetails(part, state));
  }

  async #newPart(bot) {
    if (await this.#call('bot-new-part', { botId: bot.id }) !== true) throw invalidResponse();
    const state = await this.#state();
    const part = partRows(state).find(entry => entry.bot.id === bot.id && entry.current);
    if (!part || part.id === bot.sessionId) throw new AdapterError('DS-Bot 未返回新对话。');
    return { part, state };
  }

  async sendMessage(id, text) {
    const { part } = await this.#ownedPart(id);
    if (!part.current) throw new AdapterError('请在这只熊的当前对话中发送消息。', 409);
    if (await this.#call('send', { sessionId: id, text }) !== true) throw invalidResponse();
    return { accepted: true };
  }

  async cancel(id) {
    const { part } = await this.#ownedPart(id);
    if (!part.current) throw new AdapterError('请在这只熊的当前对话中停止工作。', 409);
    const watch = this.#watches.get(id);
    if (watch?.running) watch.stopping = watch.turn;
    try {
      const stopped = await this.#call('stop-chat', { botId: part.bot.id });
      if (typeof stopped !== 'boolean') throw invalidResponse();
      if (!stopped && watch) watch.stopping = undefined;
    } catch (error) {
      if (watch) watch.stopping = undefined;
      throw error;
    }
    if (this.#feed) this.#invalidate(this.#feed);
    return { accepted: true };
  }

  async respondApproval(id, reqId, allow) {
    const { state } = await this.#ownedPart(id);
    const approval = state.work?.approvals?.find(item => item.id === reqId && item.sessionId === id);
    if (approval?.answerable !== true) throw noInteraction();
    await this.#call('approval-answer', { id: reqId, choice: allow ? 'allow' : 'reject' });
  }

  async answerQuestion(id, reqId, answers) {
    const { state } = await this.#ownedPart(id);
    const question = state.questions?.[id];
    if (question?.id !== reqId) throw noInteraction();
    if (answers === null) {
      await this.#call('dismiss-question', { sessionId: id });
      return;
    }
    const [answer] = answers;
    if (answers.length !== 1 || answer?.id !== reqId ||
        (!question.multiSelect && answer.selected.length > 1) ||
        answer.selected.some(label => !(question.options ?? []).some(option => option.label === label)) ||
        (!answer.selected.length && !answer.custom?.trim())) {
      throw new AdapterError('请检查所选答案是否仍然有效。', 400);
    }
    const { selected, custom } = answer;
    await this.#call('answer-question', { sessionId: id, questionId: reqId, answer: { selected, ...(custom !== undefined && { custom }) } });
  }

  async respondView(id, reqId, action, values = {}) {
    const { state } = await this.#ownedPart(id);
    if (state.views?.[id]?.id !== reqId) throw noInteraction();
    await this.#call('view-reply', { sessionId: id, viewId: reqId, action, values });
  }

  subscribe(id, listener) {
    if (this.#closed) {
      queueMicrotask(() => listener({ type: EventType.ERROR, message: '连接已关闭。', status: 503 }));
      return () => {};
    }
    let watch = this.#watches.get(id);
    if (!watch) {
      watch = { id, listeners: new Set(), buffer: [], pending: new Map(), seen: new Set(), attempts: new Map() };
      this.#watches.set(id, watch);
    }
    watch.listeners.add(listener);
    queueMicrotask(() => {
      if (!watch.listeners.has(listener)) return;
      if (watch.snapshot) {
        const deltas = [...watch.attempts].filter(([, attempt]) => attempt.shown).map(([id, attempt]) => ({
          type: EventType.ASSISTANT, phase: 'delta', id, text: attempt.shown, turn: attempt.turn,
        }));
        this.#deliver(watch, listener, { ...watch.snapshot, events: [...watch.snapshot.events, ...deltas] });
      } else this.#deliver(watch, listener, { type: EventType.CONNECTION, state: 'reconnecting' });
      this.#startFeed();
      if (this.#feed?.ready && !watch.snapshot) this.#invalidate(this.#feed);
    });
    return () => {
      watch.listeners.delete(listener);
      this.#removeIdleWatch(watch);
    };
  }

  close() {
    this.#closed = true;
    this.#watches.clear();
    this.#stopFeed();
    this.#transport.close();
    this.#memoryBear.close?.();
    this.#filter.clear();
  }

  #stopFeed() {
    clearTimeout(this.#retry);
    this.#retry = undefined;
    const feed = this.#feed;
    this.#feed = undefined;
    feed?.stop?.();
  }

  #removeIdleWatch(watch) {
    if (watch.listeners.size !== 0 || this.#watches.get(watch.id) !== watch) return;
    this.#watches.delete(watch.id);
    if (this.#watches.size === 0) this.#stopFeed();
  }

  #deliver(watch, listener, event) {
    try {
      listener(this.#filter.scrub(event));
    } catch {
      watch.listeners.delete(listener);
      this.#removeIdleWatch(watch);
    }
  }

  #emit(watch, event) {
    if (event.type === EventType.SNAPSHOT) watch.snapshot = event;
    else if (watch.snapshot && ![EventType.CONNECTION, EventType.ERROR].includes(event.type) &&
      (event.type !== EventType.ASSISTANT || event.phase === 'committed')) watch.snapshot.events.push(event);
    for (const listener of watch.listeners) this.#deliver(watch, listener, event);
  }

  #startFeed() {
    if (this.#closed || this.#feed || this.#retry || this.#watches.size === 0) return;
    const feed = {};
    this.#feed = feed;
    this.#transport.connect().then(current => {
      if (this.#feed !== feed) return;
      feed.current = current;
      feed.stop = this.#transport.stream(current, 'dsBot/feed', {}, frame => this.#receive(feed, frame),
        error => this.#restartFeed(feed, error));
    }).catch(error => this.#restartFeed(feed, error));
  }

  #restartFeed(feed, error) {
    if (this.#feed !== feed) return;
    this.#stopFeed();
    for (const watch of this.#watches.values()) {
      watch.snapshot = undefined;
      watch.buffer = [];
      watch.attempts.clear();
      this.#emit(watch, { type: EventType.CONNECTION, state: 'reconnecting' });
      if (error instanceof AdapterError) this.#emit(watch, { type: EventType.ERROR, message: error.message, status: error.status });
    }
    if (this.#closed || this.#watches.size === 0) return;
    this.#retry = setTimeout(() => {
      this.#retry = undefined;
      this.#startFeed();
    }, 1500);
    this.#retry.unref();
  }

  #invalidate(feed) {
    if (this.#feed !== feed || !feed.ready) return;
    feed.dirty = true;
    if (feed.synchronizing) return;
    feed.synchronizing = true;
    void (async () => {
      while (feed.dirty && this.#feed === feed) {
        feed.dirty = false;
        const state = await this.#state(feed.current);
        if (this.#feed !== feed) return;
        feed.state = state;
        const parts = new Map(partRows(state).map(part => [part.id, part]));
        await Promise.all([...this.#watches.values()].map(async watch => {
          const part = parts.get(watch.id);
          if (!part) {
            this.#emit(watch, { type: EventType.ERROR, status: 404, message: noSession().message });
            return;
          }
          if (watch.snapshot) this.#syncLive(watch, part, state);
          else await this.#initialSnapshot(feed, watch, part, state);
        }));
      }
    })().catch(error => this.#restartFeed(feed, error)).finally(() => {
      feed.synchronizing = false;
      if (feed.dirty) this.#invalidate(feed);
    });
  }

  async #history(part, current, state) {
    // A parked branch head is absent from DS-Bot's history reads, but its own
    // enrolled session journal can be read without switching the team's active part.
    if (part.head !== part.bot && part.id === part.head.sessionId) {
      return this.#parkedHistory(part, current, new Set(state.exchangeTurns?.[part.id]));
    }
    const pages = [];
    let cursor = { part: part.index };
    do {
      const page = part.head === part.bot
        ? await this.#call('chat', { botId: part.bot.id, cursor, steps: true }, current)
        : await this.#call('earlier', { sessionId: part.head.sessionId, cursor }, current);
      if (!Array.isArray(page?.items)) throw invalidResponse();
      pages.push(page.items);
      if (page.cursor?.part !== part.index) break;
      if (!Number.isInteger(page.cursor.beforeSeq) ||
          (cursor.beforeSeq !== undefined && page.cursor.beforeSeq >= cursor.beforeSeq)) throw invalidResponse();
      cursor = page.cursor;
    } while (cursor);
    return pages.reverse().flat();
  }

  async #parkedHistory(part, current, hidden) {
    const address = { kind: 'session', sessionId: part.id };
    const pages = [];
    let beforeSeq;
    for (;;) {
      const page = await this.#transport.rpc(current, 'session/page', { request: { address, beforeSeq } });
      if (!Array.isArray(page?.records)) throw invalidResponse();
      pages.push(page.records);
      if (!page.hasMore) break;
      const next = page.records[0]?.event?.seq;
      if (!Number.isSafeInteger(next) || (beforeSeq !== undefined && next >= beforeSeq)) throw invalidResponse();
      beforeSeq = next;
    }
    return parkedItems(pages.reverse().flat(), hidden);
  }

  async #initialSnapshot(feed, watch, part, state) {
    const items = await this.#history(part, feed.current, state);
    if (this.#feed !== feed || this.#watches.get(watch.id) !== watch) return;
    if (!part.current) {
      const preview = items.findLast(item => typeof item.text === 'string' && item.text.trim());
      if (preview) this.#past.set(part.id, { time: preview.time, text: preview.text.trim().slice(0, 100) });
    }
    const session = partDetails(part, state, this.#past.get(part.id));
    const { events, ...live } = historyEvents(items, state, session);
    Object.assign(watch, live, { running: session.running, tool: undefined, stopping: undefined });
    this.#emit(watch, { type: EventType.SNAPSHOT, session, events });
    for (const frame of watch.buffer) this.#applyFrame(watch, frame, feed.state);
    watch.buffer = [];
    this.#syncTool(watch, session.current ? state.work?.bots?.[part.bot.id] : undefined);
  }

  #receive(feed, frame) {
    if (this.#feed !== feed) return;
    if (frame?.event === 'hello') feed.ready = true;
    if (['hello', 'revision', 'live'].includes(frame?.event)) {
      this.#invalidate(feed);
      return;
    }
    if (!['message', 'stream'].includes(frame?.event)) return;
    const watch = this.#watches.get(frame.data?.sessionId);
    if (!watch) return;
    if (watch.snapshot) this.#applyFrame(watch, frame, feed.state);
    else watch.buffer.push(frame);
  }

  #syncLive(watch, part, state) {
    if (!part.current && !this.#past.has(part.id)) {
      const { title, updatedAt } = watch.snapshot.session;
      this.#past.set(part.id, { text: title.slice(part.bot.name.length + 3), time: updatedAt });
    }
    const session = partDetails(part, state, this.#past.get(part.id));
    const switched = session.current !== watch.snapshot.session.current;
    const next = new Map(interactions(state, watch.id).map(event => [event.id, event]));
    for (const id of watch.pending.keys()) {
      if (!next.has(id)) this.#emit(watch, { type: EventType.INTERACTION_CLOSED, id });
    }
    const since = state.work?.turns?.[watch.id];
    if (session.running && (!watch.running || (since !== undefined && watch.since !== undefined && watch.since !== since))) {
      if (watch.running) this.#endTurn(watch);
      this.#startTurn(watch, `live-${since ?? Date.now()}`, since);
    }
    watch.since = since;
    this.#syncTool(watch, session.running && session.current ? state.work?.bots?.[part.bot.id] : undefined);
    for (const event of next.values()) {
      const previous = watch.pending.get(event.id);
      if (JSON.stringify(event) !== JSON.stringify(previous)) this.#emit(watch, { ...event, turn: watch.turn });
    }
    watch.pending = next;
    if (!session.running && watch.running) this.#endTurn(watch);
    watch.snapshot.session = session;
    if (switched) this.#emit(watch, watch.snapshot);
  }

  #startTurn(watch, turn, time) {
    watch.turn = turn;
    watch.running = true;
    this.#emit(watch, turnEvent(turn, 'started', time));
  }

  #endTurn(watch) {
    this.#syncTool(watch);
    for (const id of watch.attempts.keys()) this.#discard(watch, id);
    this.#emit(watch, turnEvent(watch.turn, 'ended', undefined, watch.stopping === watch.turn ? 'aborted' : 'completed'));
    watch.running = false;
    watch.stopping = undefined;
  }

  #syncTool(watch, work) {
    const name = work?.roomId === undefined ? work?.tool : undefined;
    const detail = work?.note ?? work?.said ?? work?.target;
    const tool = watch.tool;
    if (tool?.name === name && tool?.detail === detail) return;
    if (tool) this.#emit(watch, { ...tool, state: 'completed' });
    watch.tool = name ? {
      type: EventType.TOOL, id: `tool-${createHash('sha256').update(JSON.stringify([watch.turn, name, detail, Date.now()])).digest('hex').slice(0, 24)}`,
      turn: watch.turn, name, detail, state: 'called',
    } : undefined;
    if (watch.tool) this.#emit(watch, watch.tool);
  }

  #applyFrame(watch, { event, data }, state) {
    if (event === 'stream') {
      this.#streamText(watch, data);
      return;
    }
    const item = data.item;
    if (!item) return;
    if (item.kind === 'question' || (item.kind === 'view' && item.id && projectView(item).actions.length)) {
      const pending = item.kind === 'question' ? questionEvent(item) : viewEvent(item);
      if (pending && !watch.pending.has(pending.id)) {
        watch.pending.set(pending.id, pending);
        this.#emit(watch, { ...pending, turn: watch.turn });
      }
      return;
    }
    if (item.kind === 'closed') {
      const pending = [...watch.pending.values()].find(entry => entry.callId && entry.callId === item.callId);
      if (pending) {
        watch.pending.delete(pending.id);
        this.#emit(watch, { type: EventType.INTERACTION_CLOSED, id: pending.id });
      }
      return;
    }
    const key = itemKey(item);
    if (watch.seen.has(key)) return;
    const events = itemEvents(item, state);
    if (!events.length) return;
    watch.seen.add(key);
    if (events.some(mapped => mapped.type === EventType.USER || mapped.type === EventType.ASSISTANT)) {
      if (!watch.running) this.#startTurn(watch, item.turn ?? `turn-${key}`, item.time);
    }
    if (item.kind === 'bot') {
      for (const id of watch.attempts.keys()) this.#discard(watch, id);
    }
    for (const mapped of events) this.#emit(watch, { ...mapped, turn: watch.turn });
    if (this.#feed) this.#invalidate(this.#feed);
  }

  #discard(watch, id) {
    const attempt = watch.attempts.get(id);
    if (!attempt) return;
    watch.attempts.delete(id);
    if (attempt.shown) this.#emit(watch, { type: EventType.ASSISTANT, phase: 'discarded', id, turn: attempt.turn });
  }

  #streamText(watch, { attemptId, phase, text }) {
    if (typeof attemptId !== 'string') return;
    if (phase === 'end') {
      this.#discard(watch, attemptId);
      return;
    }
    if (phase === 'start') {
      if (!watch.running) this.#startTurn(watch, `stream-${attemptId}`);
      watch.attempts.set(attemptId, { turn: watch.turn, raw: '', shown: '' });
      return;
    }
    const attempt = watch.attempts.get(attemptId);
    if (!attempt || typeof text !== 'string') return;
    attempt.raw += text;
    const next = this.#filter.scrubPartial(attempt.raw);
    if (!next.startsWith(attempt.shown)) {
      if (attempt.shown) this.#emit(watch, { type: EventType.ASSISTANT, phase: 'discarded', id: attemptId, turn: attempt.turn });
      attempt.shown = '';
    }
    const delta = next.slice(attempt.shown.length);
    attempt.shown = next;
    if (delta) this.#emit(watch, { type: EventType.ASSISTANT, phase: 'delta', id: attemptId, text: delta, turn: attempt.turn });
  }
}
