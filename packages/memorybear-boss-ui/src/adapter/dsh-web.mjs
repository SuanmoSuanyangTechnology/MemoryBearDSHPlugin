import { randomUUID } from 'node:crypto';
import { EventType, SessionJournal, catalogEntry, childRuns, questionsFrom, sessionSummary } from './events.mjs';
import { AdapterError, DshTransport, SecretFilter } from './transport.mjs';

export { EventType };

const WAIT_FOR_SESSION = 25_000;
const MEMORYBEAR_SETTINGS = 'memorybear-admin';
const MEMORYBEAR_CHANNEL = '/memorybear-admin';
const MEMORYBEAR_KEY_REF = 'MEMORYBEAR_API_KEY';
const firstRoot = (id) => ({ kind: 'session', sessionId: id });
const idOf = (address) => address.sessionId ?? address.childSessionId;
const noInteraction = () => new AdapterError('该请求已结束，请刷新会话。', 409);

export class DshWebAdapter {
  #transport;
  #filter = new SecretFilter();
  #generation;
  #connecting;
  #watching = new Map();
  #pending = new Map();
  #knownSessions = new Set();
  #retryTimer;
  #retryDelay = 500;
  #closed = false;

  constructor({ origin, logPath } = {}) {
    this.#transport = new DshTransport({
      origin,
      logPath,
      filter: this.#filter,
      onLost: (generation) => this.#disconnected(generation),
      onEvent: (generation, frame) => this.#forwarded(generation, frame),
    });
  }

  getMemoryBearMetrics() {
    return this.#readMemoryBearPanel('metrics');
  }

  checkMemoryBearAccess() {
    return this.#readMemoryBearPanel('check-access');
  }

  async #readMemoryBearPanel(endpoint) {
    const generation = await this.#connect();
    const result = await this.#transport.channel(generation, MEMORYBEAR_CHANNEL, endpoint, {});
    if (!result.ok) {
      if (result.error?.code === 'forbidden') throw new AdapterError('当前连接无法访问 MemoryBear 插件通道。', 403);
      throw new AdapterError('MemoryBear 插件读取失败，请重试。');
    }
    return result.value;
  }

  async getMemoryBearSettings() {
    const generation = await this.#connect();
    const [settings, credentials] = await Promise.all([
      this.#transport.rpc(generation, 'settings/describe', {}),
      this.#transport.rpc(generation, 'credentials/describe', { refs: [MEMORYBEAR_KEY_REF] }),
    ]);
    const namespace = Array.isArray(settings?.namespaces)
      ? settings.namespaces.find((entry) => entry?.ns === MEMORYBEAR_SETTINGS)
      : undefined;
    const keyConfigured = credentials?.[MEMORYBEAR_KEY_REF]?.configured;
    if (typeof namespace?.value?.baseURL !== 'string' ||
        !Number.isSafeInteger(namespace.revision) || typeof settings.writable !== 'boolean' ||
        typeof keyConfigured !== 'boolean') {
      throw new AdapterError('无法读取 MemoryBear 插件设置，请检查当前 dsh 配置。');
    }
    return {
      baseURL: this.#filter.scrub(namespace.value.baseURL),
      keyConfigured,
      writable: settings.writable,
      revision: namespace.revision,
    };
  }

  async setMemoryBearKey(apiKey) {
    const generation = await this.#connect();
    await this.#transport.rpc(generation, 'credentials/set', { ref: MEMORYBEAR_KEY_REF, value: apiKey });
  }

  async updateMemoryBearBaseURL(baseURL, expectedRevision) {
    const generation = await this.#connect();
    await this.#transport.rpc(generation, 'settings/update', {
      ns: MEMORYBEAR_SETTINGS,
      patch: { baseURL },
      expectedRevision,
    });
  }

  async createSession(presetId, { title } = {}) {
    const generation = await this.#connect();
    const value = await this.#transport.rpc(generation, 'session/create', { request: { agentPreset: presetId } });
    if (typeof value?.sessionId !== 'string') throw new AdapterError('dsh 返回的会话无效。');
    this.#knownSessions.add(value.sessionId);
    if (title !== undefined) {
      await this.#transport.rpc(generation, 'session/rename', { request: { sessionId: value.sessionId, title } });
    }
    return this.#filter.scrub({
      id: value.sessionId,
      presetId: value.agentPreset,
      title,
      updatedAt: Date.now(),
      running: false,
      active: true,
    });
  }

  async listSessions() {
    const generation = await this.#connect();
    const value = await this.#transport.rpc(generation, 'session/list', { _request: {} });
    if (!Array.isArray(value?.items)) throw new AdapterError('dsh 返回的会话列表无效。');
    return value.items
      .filter((row) => typeof row?.sessionId === 'string' && !row.parentSessionId && row.origin !== 'subagent')
      .map((row) => this.#filter.scrub(sessionSummary(row)));
  }

  async openSession(id) {
    await this.#connect();
    const ready = Promise.withResolvers();
    const stop = this.subscribe(id, (event) => {
      if (event.type === EventType.SNAPSHOT) ready.resolve(event.session);
      if (event.type === EventType.ERROR) ready.reject(new AdapterError(event.message, event.status));
    });
    const timeout = setTimeout(() => ready.reject(new AdapterError('加载会话超时，请重试。', 503)), WAIT_FOR_SESSION);
    try {
      return await ready.promise;
    } finally {
      clearTimeout(timeout);
      stop();
    }
  }

  subscribe(id, listener) {
    if (this.#closed) {
      queueMicrotask(() => listener({ type: EventType.ERROR, message: '连接已关闭。', status: 503 }));
      return () => {};
    }
    this.#knownSessions.add(id);
    let watch = this.#watching.get(id);
    if (!watch) {
      watch = { id, listeners: new Set(), tracks: new Map(), continued: new Map(), status: undefined };
      this.#watching.set(id, watch);
    }
    watch.listeners.add(listener);
    queueMicrotask(() => {
      if (!watch.listeners.has(listener)) return;
      this.#deliver(watch, listener, this.#connection());
      if (watch.session && this.#generation && watch.journal) this.#deliver(watch, listener, this.#snapshot(watch));
      this.#connect().then((generation) => {
        if (this.#watching.get(id) === watch) this.#startFollow(watch, firstRoot(id), generation);
      }).catch(() => this.#scheduleReconnect());
    });
    return () => {
      watch.listeners.delete(listener);
      if (watch.listeners.size === 0 && this.#watching.get(id) === watch) {
        this.#watching.delete(id);
        this.#clearFollow(watch);
      }
    };
  }

  async sendMessage(id, text) {
    const generation = await this.#connect();
    this.#knownSessions.add(id);
    const value = await this.#transport.rpc(generation, 'session/prompt', { request: {
      sessionId: id,
      requestId: randomUUID(),
      mode: 'queue',
      content: [{ type: 'text', text }],
      clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    } });
    if (value?.accepted !== true) throw new AdapterError('消息未进入会话。');
    return { accepted: true };
  }

  async cancel(id) {
    const generation = await this.#connect();
    const value = await this.#transport.rpc(generation, 'session/cancel', { request: { sessionId: id } });
    if (value?.accepted !== true) throw new AdapterError('dsh 未受理取消请求。');
    return { accepted: true };
  }

  async respondApproval(id, reqId, allow) {
    const request = this.#pending.get(reqId);
    if (!request || this.#watchFor(request.agentId)?.id !== id || request.type !== EventType.APPROVAL) throw noInteraction();
    if (allow && !this.#canApprove(request)) {
      throw new AdapterError('无法核实这项操作符合确认限制，请取消。', 409);
    }
    await this.#respond(request, { kind: 'result', value: allow ? 'allowed-once' : 'rejected' });
  }

  async answerQuestion(id, reqId, answers) {
    const request = this.#pending.get(reqId);
    const isLive = request && request.type === EventType.QUESTION && this.#watchFor(request.agentId)?.id === id;
    const watch = this.#watching.get(id);
    const continued = watch?.continued.get(reqId);
    if (!isLive && !continued) throw noInteraction();
    if (isLive && answers === null) {
      await this.#respond(request, {
        kind: 'rejected',
        error: { name: 'UserQuestionError', code: 'ASK_CANCELLED', message: '用户取消了提问。' },
      });
      return;
    }
    const questions = isLive ? request.questions : continued.questions;
    const batch = normalizeAnswers(questions, answers);
    if (isLive) {
      await this.#respond(request, { kind: 'result', value: { answers: batch } });
      return;
    }
    const generation = await this.#connect();
    const accepted = await this.#transport.rpc(generation, 'userQuestions/answer', {
      agentId: id, callId: reqId, answer: { answers: batch },
    });
    if (accepted !== true) throw noInteraction();
  }

  close() {
    this.#closed = true;
    clearTimeout(this.#retryTimer);
    this.#transport.close();
    for (const watch of this.#watching.values()) this.#clearFollow(watch);
    this.#watching.clear();
    this.#pending.clear();
    this.#knownSessions.clear();
    this.#filter.clear();
  }

  async #connect() {
    if (this.#generation) return this.#generation;
    if (this.#connecting) return this.#connecting;
    const pending = this.#transport.connect().then((generation) => {
      if (this.#closed) throw new AdapterError('连接已关闭。', 503);
      this.#generation = generation;
      this.#retryDelay = 500;
      clearTimeout(this.#retryTimer);
      this.#retryTimer = undefined;
      this.#startControl(generation);
      for (const watch of this.#watching.values()) {
        this.#broadcast(watch, this.#connection());
        this.#startFollow(watch, firstRoot(watch.id), generation);
      }
      return generation;
    });
    this.#connecting = pending;
    try {
      return await pending;
    } finally {
      if (this.#connecting === pending) this.#connecting = undefined;
    }
  }

  #connection() {
    return { type: EventType.CONNECTION, state: this.#generation ? 'connected' : 'reconnecting' };
  }

  #disconnected(generation) {
    if (this.#generation !== generation) return;
    this.#generation = undefined;
    this.#pending.clear();
    for (const watch of this.#watching.values()) {
      this.#clearFollow(watch);
      this.#broadcast(watch, this.#connection());
    }
    this.#scheduleReconnect();
  }

  #scheduleReconnect() {
    if (this.#closed || this.#generation || this.#retryTimer || this.#watching.size === 0) return;
    this.#retryTimer = setTimeout(() => {
      this.#retryTimer = undefined;
      this.#connect().catch(() => this.#scheduleReconnect());
    }, this.#retryDelay);
    this.#retryTimer.unref();
    this.#retryDelay = Math.min(this.#retryDelay * 2, 10_000);
  }

  #startControl(generation) {
    this.#transport.stream(generation, 'session/control', {}, (frame) => {
      if (frame?.type === 'projection') {
        const watch = this.#watching.get(frame.sessionId);
        if (!watch) return;
        if (frame.key === 'userQuestions') {
          this.#setContinued(watch, frame.value, frame.seq);
        } else if (frame.key === 'title' && typeof frame.value === 'string' && watch.session) {
          watch.session.title = this.#filter.scrub(frame.value);
        }
      }
    }, () => {
      if (!generation.lifetime.signal.aborted) {
        const timer = setTimeout(() => {
          if (generation === this.#generation) this.#startControl(generation);
        }, 1500);
        timer.unref();
      }
    });
  }

  #clearFollow(watch) {
    for (const track of watch.tracks.values()) {
      clearTimeout(track.retry);
      track.stop?.();
    }
    watch.tracks.clear();
    watch.journal = undefined;
    watch.status = undefined;
    watch.continuedSeq = undefined;
    watch.continued.clear();
  }

  #deliver(watch, listener, event) {
    try {
      listener(event);
    } catch {
      watch.listeners.delete(listener);
      if (watch.listeners.size === 0 && this.#watching.get(watch.id) === watch) {
        this.#watching.delete(watch.id);
        this.#clearFollow(watch);
      }
    }
  }

  #broadcast(watch, event) {
    for (const listener of watch.listeners) this.#deliver(watch, listener, event);
  }

  #snapshot(watch) {
    const session = { ...watch.session };
    const interactions = this.#interactions(watch);
    const subagents = [...watch.tracks.values()].flatMap((track) => {
      if (!track.card) return [];
      const tools = track.journal?.events.filter((event) => event.type === EventType.TOOL) ?? [];
      return [...this.#childCards(track), ...tools.map((event) => this.#childTool(track, event))];
    });
    return {
      type: EventType.SNAPSHOT,
      session,
      events: [...watch.journal.snapshotEvents(), ...subagents, ...interactions],
    };
  }

  #startFollow(watch, address, generation, entry, announce = true) {
    const id = idOf(address);
    if (watch.tracks.has(id) || this.#watching.get(watch.id) !== watch || generation !== this.#generation) return;
    const card = entry ? {
      type: EventType.SUBAGENT,
      id,
      parentId: address.parentSessionId,
      label: entry.label,
      turn: entry.turn,
      time: entry.time,
      state: entry.mode === 'external' ? 'unknown' : 'running',
    } : undefined;
    const track = { address, card };
    watch.tracks.set(id, track);
    if (card && announce) this.#broadcast(watch, this.#filter.scrub(card));
    if (entry?.mode === 'external') return;
    this.#openFollow(watch, track, generation);
  }

  #openFollow(watch, track, generation) {
    const { address } = track;
    const id = idOf(address);
    const valid = () => generation === this.#generation && !generation.lifetime.signal.aborted &&
      this.#watching.get(watch.id) === watch && watch.tracks.get(id) === track;
    const retry = (error) => {
      track.stop?.();
      if (!valid() || track.retry) return;
      if (track.card) {
        if (track.runs) track.runs.states.set(track.runs.turn, { state: 'unknown' });
        else track.card.state = 'unknown';
        this.#broadcast(watch, this.#childCard(track));
        if (error?.status === 404) return;
      } else {
        const safeError = error ?? new AdapterError('会话事件流中断，正在恢复。', 503);
        this.#broadcast(watch, { type: EventType.ERROR, message: safeError.message, status: safeError.status });
        if (safeError.status === 404 || safeError.status === 409) return;
      }
      track.retry = setTimeout(() => {
        track.retry = undefined;
        if (valid()) this.#openFollow(watch, track, generation);
      }, 1500);
      track.retry.unref();
    };
    let pending = [];
    let snapshotStarted = false;
    let snapshotFinished = false;
    track.journal = undefined;
    track.stop = this.#transport.stream(generation, 'session/follow', {
      request: { address, assistantStream: !track.card || undefined },
    }, (frame) => {
      if (!valid()) return;
      if (!snapshotStarted) {
        snapshotStarted = true;
        this.#initializeTrack(watch, track, generation, frame, valid).then(() => {
          if (!valid() || track.retry) return;
          snapshotFinished = true;
          for (const buffered of pending) {
            if (!this.#trackUpdate(watch, track, generation, buffered)) {
              retry();
              break;
            }
          }
          pending = [];
        }).catch(() => retry(new AdapterError('无法读取 dsh 会话历史，正在重试。')));
      } else if (!snapshotFinished) {
        pending.push(frame);
      } else if (!this.#trackUpdate(watch, track, generation, frame)) {
        retry();
      }
    }, retry);
  }

  async #initializeTrack(watch, track, generation, frame, valid) {
    if (frame?.type !== 'snapshot' || frame.header?.id !== idOf(track.address) ||
        !Number.isInteger(frame.cursor) || !Array.isArray(frame.records)) {
      throw new AdapterError('dsh 返回的会话快照无效。');
    }
    const pages = [frame.records];
    let page = frame;
    while (page.hasMore && valid() && !track.retry) {
      const beforeSeq = page.records[0]?.event?.seq;
      if (!Number.isSafeInteger(beforeSeq)) throw new AdapterError('dsh 返回的历史游标无效。');
      page = await this.#transport.rpc(generation, 'session/page', {
        request: { address: track.address, throughSeq: frame.cursor, beforeSeq },
      });
      pages.unshift(page.records);
    }
    if (!valid() || track.retry) return;
    const journal = new SessionJournal(this.#filter);
    journal.initialize(pages.flat(), frame.cursor, frame.assistantStream);
    track.journal = journal;
    const projections = frame.projections?.values ?? {};
    if (track.card) {
      const timing = projections.subagentTiming;
      track.card.presetId = projections.agentPreset ?? frame.header.agentPreset;
      track.card.label = projections.subagent?.label ?? track.card.label;
      const runs = this.#childRuns(watch, track);
      track.runs = runs;
      if (timing?.active || journal.running) {
        runs.states.set(runs.turn, { state: 'running' });
      } else if (!journal.events.some((event) => event.type === EventType.TURN && event.phase === 'ended') &&
                 typeof timing?.lastTurnCompleted === 'boolean') {
        runs.states.set(runs.turn, { state: timing.lastTurnCompleted ? 'completed' : 'failed' });
      }
      for (const card of this.#childCards(track)) this.#broadcast(watch, card);
      for (const event of journal.events) {
        if (event.type === EventType.TOOL) this.#broadcast(watch, this.#childTool(track, event));
      }
      for (const request of this.#pending.values()) {
        if (request.agentId === track.card.id) this.#broadcast(watch, this.#interactionEvent(request));
      }
      for (const item of projections.subagentCatalog ?? []) this.#discover(watch, track, generation, item);
    } else {
      watch.journal = journal;
      watch.session = this.#filter.scrub({
        id: watch.id,
        presetId: projections.agentPreset ?? frame.header.agentPreset,
        title: projections.title,
        updatedAt: watch.session?.updatedAt ?? frame.records.at(-1)?.event?.time ?? frame.header.createdAt,
        running: watch.status?.running ?? journal.running,
        active: watch.status?.active ?? journal.running,
      });
      this.#setContinued(watch, projections.userQuestions, frame.cursor, false);
      for (const item of projections.subagentCatalog ?? []) this.#discover(watch, track, generation, item, false);
      for (const child of watch.tracks.values()) {
        if (child.runs && child.journal) this.#syncChildOwners(watch, child);
      }
      this.#broadcast(watch, this.#snapshot(watch));
    }
  }

  #trackUpdate(watch, track, generation, frame) {
    if (!track.journal) return false;
    const event = track.journal.update(frame);
    if (event === null) return false;
    const wire = frame.type === 'event' ? frame.event : undefined;
    const data = wire?.data;
    if (wire?.type === 'subagent/catalog') this.#discover(watch, track, generation, data);
    if (track.card) {
      if (wire?.type === 'agent-preset/selected') track.card.presetId = data.agentPreset;
      if (wire?.type === 'subagent/descriptor' && data.label) track.card.label = data.label;
      if (event?.type === EventType.TURN) track.runs = this.#childRuns(watch, track);
      if (event?.type === EventType.TURN || wire?.type === 'agent-preset/selected' || wire?.type === 'subagent/descriptor') {
        this.#broadcast(watch, this.#childCard(track));
      }
      if (event?.type === EventType.TOOL) this.#broadcast(watch, this.#childTool(track, event));
    } else {
      if (wire?.type === 'session/title') watch.session.title = this.#filter.scrub(data.title);
      if (wire?.type === 'agent-preset/selected') watch.session.presetId = this.#filter.scrub(data.agentPreset);
      if (event?.type === EventType.USER) watch.session.updatedAt = wire.time;
      if (event?.type === EventType.TURN) watch.session.running = event.phase === 'started';
      if (event) this.#broadcast(watch, event);
    }
    if (event?.type === EventType.TOOL && (event.state === 'called' || event.state === 'failed')) {
      const child = watch.tracks.get(track.journal.tool(event.id)?.target);
      // The parent and child follow streams can deliver the same relay in either order.
      if (child?.journal && child.card?.parentId === idOf(track.address) && this.#syncChildOwners(watch, child)) {
        this.#broadcast(watch, this.#snapshot(watch));
      }
    }
    if (wire?.type === 'tool/call') {
      for (const request of this.#pending.values()) {
        if (request.agentId === idOf(track.address) && request.type === EventType.APPROVAL && request.callId === data.callId) {
          this.#broadcast(watch, this.#interactionEvent(request));
        }
      }
    }
    return true;
  }

  #discover(watch, track, generation, data, announce = true) {
    const entry = catalogEntry(data);
    if (!entry) return;
    const recorded = track.journal.catalog.get(entry.id);
    const turn = track.runs?.owners.get(recorded?.turn) ?? track.runs?.turn ?? track.card?.turn ?? recorded?.turn;
    this.#startFollow(watch, {
      kind: 'subagent', parentSessionId: idOf(track.address), childSessionId: entry.id, mode: entry.mode,
    }, generation, { ...entry, ...recorded, turn }, announce);
  }

  #childRuns(watch, track) {
    const parent = watch.tracks.get(track.card.parentId);
    const journal = parent.card ? parent.journal : watch.journal;
    return childRuns(track.journal.events, track.card.turn, (after, through) => {
      const turn = journal?.relayedTurn(track.card.id, after, through);
      return parent.card ? parent.runs?.owners.get(turn) : turn;
    });
  }

  #syncChildOwners(watch, child) {
    const runs = this.#childRuns(watch, child);
    if (!runs.owners.entries().some(([number, owner]) => owner !== child.runs.owners.get(number))) return false;
    child.runs = runs;
    return true;
  }

  #childCard(track, turn = track.runs?.turn ?? track.card.turn) {
    return this.#filter.scrub({ ...track.card, ...track.runs?.states.get(turn), turn });
  }

  #childCards(track) {
    return track.runs
      ? [...track.runs.states.keys()].map((turn) => this.#childCard(track, turn))
      : [this.#childCard(track)];
  }

  #childTool(track, event) {
    return this.#filter.scrub({
      ...event, id: `${track.card.id}:${event.id}`, sessionId: track.card.id,
      turn: track.runs?.owners.get(event.turn) ?? track.runs?.turn ?? track.card.turn,
    });
  }

  #watchFor(agentId) {
    return this.#watching.get(agentId) ?? [...this.#watching.values()].find((watch) => watch.tracks.has(agentId));
  }

  #forwarded(generation, frame) {
    if (frame?.type === 'cancel') {
      const request = this.#pending.get(frame.eventId);
      if (request) this.#removePending(request);
      return;
    }
    if (frame?.type === 'emit' && Array.isArray(frame.args)) {
      if (frame.event === 'api-session/added' && typeof frame.args[0]?.sessionId === 'string') {
        const row = sessionSummary(frame.args[0]);
        const watch = this.#watching.get(row.id);
        if (watch) {
          watch.status = { running: row.running, active: row.active };
          if (watch.session) Object.assign(watch.session, this.#filter.scrub(row));
        }
      }
      const [id, running] = frame.args;
      const watch = this.#watching.get(id);
      if (watch && frame.event === 'api-session/status' && typeof running === 'boolean') {
        watch.status = { ...watch.status, running, active: true };
        if (watch.session) Object.assign(watch.session, watch.status);
      }
      if (watch && frame.event === 'api-session/error') {
        this.#broadcast(watch, { type: EventType.ERROR, message: 'dsh 会话运行出错，请重试。' });
      }
      return;
    }
    if (frame?.type !== 'waterfall' || typeof frame.eventId !== 'string' || typeof frame.agentId !== 'string') return;
    const watch = this.#watchFor(frame.agentId);
    const request = frame.request;
    const type = frame.event === 'approval/request' ? EventType.APPROVAL
      : frame.event === 'user-questions/request' ? EventType.QUESTION : undefined;
    if (!request || !type || (!watch && !this.#knownSessions.has(frame.agentId))) {
      this.#transport.rpc(generation, '$events/result', {
        clientId: generation.clientId, eventId: frame.eventId, outcome: { kind: 'next' },
      }).catch(() => {});
      return;
    }
    const pending = {
      id: frame.eventId,
      type,
      agentId: frame.agentId,
      generation,
      callId: type === EventType.APPROVAL ? request.callId : request.wait?.callId,
      toolName: request.toolName,
      reason: request.displayReason?.['zh-CN'] ?? request.displayReason?.zh ?? request.reason,
      questions: type === EventType.QUESTION ? questionsFrom(request.questions) : undefined,
    };
    this.#pending.set(pending.id, pending);
    if (type === EventType.QUESTION && request.wait?.timed === true && typeof pending.callId === 'string') {
      pending.release = this.#transport.stream(generation, 'userQuestions/attachWait', {
        agentId: frame.agentId, callId: pending.callId,
      }, (value) => {
        if (this.#pending.get(pending.id) !== pending || typeof value?.remainingMs !== 'number') return;
        pending.remainingMs = value.remainingMs;
        const target = this.#watchFor(pending.agentId);
        if (target) this.#broadcast(target, this.#interactionEvent(pending));
      }, () => {});
    }
    if (watch) this.#broadcast(watch, this.#interactionEvent(pending));
  }

  #canApprove(request) {
    const tool = this.#watchFor(request.agentId)?.tracks.get(request.agentId)?.journal?.tool(request.callId);
    return Boolean(tool?.name === request.toolName && tool?.safe);
  }

  #interactionEvent(request) {
    const event = request.type === EventType.APPROVAL ? {
      type: request.type, id: request.id, toolName: request.toolName, reason: request.reason,
      callId: request.callId, canApprove: this.#canApprove(request),
    } : {
      type: request.type, id: request.id, questions: request.questions,
      callId: request.callId, state: 'pending', remainingMs: request.remainingMs,
    };
    return this.#filter.scrub(event);
  }

  #interactions(watch) {
    const live = [...this.#pending.values()].filter((request) => this.#watchFor(request.agentId) === watch);
    const continued = [...watch.continued.values()].filter((question) => !live.some((request) => request.callId === question.id));
    return [...live.map((request) => this.#interactionEvent(request)), ...continued.map((question) => this.#filter.scrub(question))];
  }

  #setContinued(watch, value, seq, announce = true) {
    if (seq < (watch.continuedSeq ?? -1)) return;
    const next = new Map();
    const active = Array.isArray(value?.active) ? value.active : [];
    for (const item of active) {
      if (item.state === 'continued' && typeof item.callId === 'string') {
        next.set(item.callId, {
          type: EventType.QUESTION, id: item.callId, callId: item.callId,
          questions: questionsFrom(item.questions), state: 'continued',
        });
      }
    }
    const previous = watch.continued;
    watch.continued = next;
    watch.continuedSeq = seq;
    if (!announce || !watch.journal) return;
    for (const [id] of previous) {
      if (!next.has(id)) this.#broadcast(watch, this.#filter.scrub({ type: EventType.INTERACTION_CLOSED, id }));
    }
    for (const [id, question] of next) {
      if (!previous.has(id) && ![...this.#pending.values()].some((request) => request.agentId === watch.id && request.callId === id)) {
        this.#broadcast(watch, this.#filter.scrub(question));
      }
    }
  }

  async #respond(request, outcome) {
    if (request.responding || request.generation !== this.#generation) throw noInteraction();
    request.responding = true;
    try {
      await this.#transport.rpc(request.generation, '$events/result', {
        clientId: request.generation.clientId, eventId: request.id, outcome,
      });
    } finally {
      request.responding = false;
    }
    if (this.#pending.get(request.id) === request) this.#removePending(request);
  }

  #removePending(request) {
    this.#pending.delete(request.id);
    request.release?.();
    const watch = this.#watchFor(request.agentId);
    if (!watch) return;
    this.#broadcast(watch, this.#filter.scrub({ type: EventType.INTERACTION_CLOSED, id: request.id }));
    const continued = watch.continued.get(request.callId);
    if (continued) this.#broadcast(watch, this.#filter.scrub(continued));
  }
}

function normalizeAnswers(questions, answers) {
  if (!questions.length) throw noInteraction();
  if (answers === null) return questions.map((question) => {
    const reject = question.intent && question.options.find((option) => option.label !== question.intent.approve);
    return { id: question.id, selected: reject ? [reject.label] : [] };
  });
  const invalid = () => new AdapterError('请检查所选答案是否仍然有效。', 400);
  if (!Array.isArray(answers) || answers.length !== questions.length) throw invalid();
  return questions.map((question) => {
    const matches = answers.filter((item) => item?.id === question.id);
    if (matches.length !== 1) throw invalid();
    const [answer] = matches;
    if (!Array.isArray(answer.selected) ||
        (!question.multiSelect && answer.selected.length > 1) ||
        new Set(answer.selected).size !== answer.selected.length ||
        answer.selected.some((label) => !question.options.some((option) => option.label === label)) ||
        (answer.custom !== undefined && typeof answer.custom !== 'string')) throw invalid();
    return { id: answer.id, selected: answer.selected, custom: answer.custom };
  });
}
