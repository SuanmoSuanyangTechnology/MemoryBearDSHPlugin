export const EventType = Object.freeze({
  SNAPSHOT: 'snapshot',
  CONNECTION: 'connection',
  USER: 'user',
  ASSISTANT: 'assistant',
  TOOL: 'tool',
  SUBAGENT: 'subagent',
  TURN: 'turn',
  APPROVAL: 'approval',
  QUESTION: 'question',
  INTERACTION_CLOSED: 'interaction-closed',
  ERROR: 'error',
});

export function contentText(content) {
  if (!Array.isArray(content)) return '';
  return content
    .filter((part) => part?.type === 'text' && typeof part.text === 'string')
    .map((part) => part.text)
    .join('');
}

function compactText(records) {
  if (!Array.isArray(records)) return '';
  return records.map((record) => {
    if (record?.type === 'text-chunks' && Array.isArray(record.texts)) return record.texts.join('');
    if (record?.type === 'chunk' && record.chunk?.type === 'text-delta') return record.chunk.text;
    return '';
  }).join('');
}

function parseToolArguments(raw) {
  if (typeof raw !== 'string') return undefined;
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return undefined;
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
}

export function isSafeToolArguments(raw) {
  return areSafeToolArguments(parseToolArguments(raw));
}

function areSafeToolArguments(parsed) {
  if (!parsed) return false;
  const pending = [parsed];
  while (pending.length > 0) {
    const value = pending.pop();
    if (!value || typeof value !== 'object') {
      if (typeof value === 'string' && /\bconfirm["']?\s*[:=]\s*true\b/i.test(value)) return false;
      continue;
    }
    if (Object.hasOwn(value, 'confirm') && value.confirm === true) return false;
    for (const item of Object.values(value)) pending.push(item);
  }
  return true;
}

function settledState(reason) {
  if (reason === 'completed') return 'completed';
  if (reason === 'aborted' || reason === 'interrupted') return 'stopped';
  return 'failed';
}

export function childRuns(events, originalTurn, relayedTurn) {
  const owners = new Map();
  const states = new Map([[originalTurn, { state: 'running' }]]);
  let turn = originalTurn;
  let endedAt;
  for (const event of events) {
    if (event.type !== EventType.TURN) continue;
    if (event.phase === 'started') {
      if (endedAt != null) turn = relayedTurn(endedAt, event.time) ?? turn;
      owners.set(event.turn, turn);
      states.set(turn, { state: 'running' });
    } else {
      endedAt = event.time;
      states.set(turn, { state: settledState(event.reason), reason: event.reason });
    }
  }
  return { turn, owners, states };
}

export function sessionSummary(row) {
  const projections = row.projections?.values ?? {};
  return {
    id: row.sessionId,
    presetId: projections.agentPreset ?? row.agentPreset ?? undefined,
    title: projections.title ?? undefined,
    updatedAt: row.updatedAt,
    running: row.running === true,
    active: row.agentAvailable === true,
  };
}

export function catalogEntry(data) {
  const id = data?.childId ?? data?.id;
  if (typeof id !== 'string') return undefined;
  if (!['one-shot', 'continuable', 'unknown', 'external'].includes(data.mode)) return undefined;
  return { id, mode: data.mode, label: data.label, time: data.childCreatedAt ?? data.createdAt };
}

export function questionsFrom(input) {
  if (!Array.isArray(input)) return [];
  return input.filter((item) => typeof item?.id === 'string' && typeof item.question === 'string').map((item) => ({
    id: item.id,
    text: item.question,
    detail: typeof item.detail === 'string' ? item.detail : undefined,
    header: typeof item.header === 'string' ? item.header : undefined,
    options: Array.isArray(item.options)
      ? item.options.filter((option) => typeof option?.label === 'string').map((option) => ({
        label: option.label,
        description: typeof option.description === 'string' ? option.description : undefined,
      }))
      : [],
    multiSelect: item.multiSelect === true,
    intent: item.intent?.kind === 'plan-review' && typeof item.intent.approve === 'string'
      ? { kind: 'plan-review', approve: item.intent.approve }
      : undefined,
  }));
}

const shortDetail = (filter, value) => typeof value === 'string' ? filter.scrub(value).slice(0, 3000) : undefined;

export class SessionJournal {
  #filter;
  #attempt;
  #committed = new Map();
  #revision = 0;
  #turn;
  #tools = new Map();
  #relays = new Map();
  catalog = new Map();
  events = [];
  running = false;
  cursor = -1;

  constructor(filter) {
    this.#filter = filter;
  }

  tool(callId) {
    return this.#tools.get(callId);
  }

  relayedTurn(childId, after, through) {
    return this.#relays.get(childId)?.findLast(({ time, failedAt }) =>
      time >= after && time <= through && (failedAt == null || failedAt > through))?.turn;
  }

  initialize(records, cursor, assistantStream) {
    this.cursor = cursor;
    for (const record of records) this.#durable(record.event);
    this.#revision = assistantStream?.revision ?? 0;
    const attempt = assistantStream?.activeAttempt;
    if (attempt) {
      this.running = true;
      this.#attempt = {
        ...attempt,
        raw: compactText(attempt.stream),
        shown: '',
      };
      this.#attempt.shown = this.#filter.scrubPartial(this.#attempt.raw);
    }
  }

  snapshotEvents() {
    const attempt = this.#attempt;
    if (!attempt?.shown) return this.events.slice();
    return [...this.events, this.#assistant(attempt, 'delta', attempt.shown)];
  }

  update(input) {
    if (input?.type === 'event') {
      const event = input.event;
      if (!event || !Number.isInteger(event.seq) || event.seq > this.cursor + 1) return null;
      if (event.seq <= this.cursor) return undefined;
      this.cursor = event.seq;
      return this.#durable(event);
    }
    if (input?.type === 'assistant-stream') return this.#live(input.frame);
    return null;
  }

  #assistant(attempt, phase, text) {
    return { type: EventType.ASSISTANT, phase, id: attempt.attemptId, text, turn: attempt.turn, step: attempt.step };
  }

  #durable(event) {
    if (!event || typeof event.data !== 'object' || event.data === null) return undefined;
    if (event.surfaceOp && event.surfaceOp !== 'append') return undefined;
    const data = event.data;
    let mapped;
    switch (event.type) {
      case 'turn/start':
        this.#turn = data.turn;
        this.running = true;
        mapped = { type: EventType.TURN, phase: 'started', id: data.turn, turn: data.turn };
        break;
      case 'turn/end':
        this.#turn = data.turn;
        this.running = false;
        mapped = { type: EventType.TURN, phase: 'ended', id: data.turn, turn: data.turn, reason: data.reason?.kind };
        break;
      case 'user/message': {
        const message = data.message ?? data;
        const text = contentText(message.content);
        if (text && message.source?.kind === 'user') {
          mapped = { type: EventType.USER, id: message.id ?? String(event.seq), text, turn: this.#turn };
        }
        break;
      }
      case 'assistant/message':
      case 'assistant/attempt': {
        const attempt = this.#attempt?.turn === data.turn && this.#attempt?.step === data.step ? this.#attempt : undefined;
        const id = attempt?.attemptId ?? this.#committed.get(event.seq) ?? data.message?.id ?? String(event.seq);
        this.#committed.delete(event.seq);
        if (attempt) this.#attempt = undefined;
        const text = event.type === 'assistant/attempt' ? undefined : contentText(data.message?.content) || compactText(data.stream);
        if (text || attempt?.shown || event.type === 'assistant/attempt') {
          mapped = this.#assistant({ ...data, attemptId: id }, text ? 'committed' : 'discarded', text);
        }
        break;
      }
      case 'tool/call': {
        if (typeof data.callId !== 'string' || typeof data.name !== 'string') break;
        const args = parseToolArguments(data.arguments);
        const target = data.name === 'send_message' && typeof args?.agent_id === 'string' ? args.agent_id : undefined;
        const tool = { name: data.name, safe: areSafeToolArguments(args), target };
        this.#tools.set(data.callId, tool);
        if (target) {
          if (!this.#relays.has(target)) this.#relays.set(target, []);
          tool.relay = { turn: data.turn, time: event.time };
          this.#relays.get(target).push(tool.relay);
        }
        mapped = { type: EventType.TOOL, state: 'called', id: data.callId, name: data.name,
          detail: shortDetail(this.#filter, data.arguments), turn: data.turn, step: data.step };
        break;
      }
      case 'tool/result': {
        const id = data.message?.toolCallId;
        if (typeof id !== 'string') break;
        const failed = Boolean(data.error || data.message.isError);
        const tool = this.#tools.get(id);
        if (failed && tool?.relay) tool.relay.failedAt = event.time;
        mapped = { type: EventType.TOOL, state: failed ? 'failed' : 'completed', id, name: tool?.name,
          detail: shortDetail(this.#filter, contentText(data.message?.content)), turn: data.turn, step: data.step };
        break;
      }
      case 'subagent/catalog': {
        const entry = catalogEntry(data);
        if (entry) this.catalog.set(entry.id, { ...entry, turn: this.#turn });
        break;
      }
    }
    if (mapped) {
      const safe = this.#filter.scrub({ ...mapped, time: event.time });
      if (safe.phase !== 'discarded') this.events.push(safe);
      return safe;
    }
    return undefined;
  }

  #live(frame) {
    if (!frame || !Number.isSafeInteger(frame.revision) || typeof frame.attemptId !== 'string') return null;
    if (frame.revision <= this.#revision) return undefined;
    if (frame.revision !== this.#revision + 1) return null;
    this.#revision = frame.revision;
    if (frame.type === 'start') {
      this.#attempt = { ...frame, nextIndex: 0, raw: '', shown: '' };
      return undefined;
    }
    const attempt = this.#attempt;
    if (frame.type === 'end' && !attempt && frame.outcome?.kind === 'committed' && frame.outcome.seq <= this.cursor) return undefined;
    if (!attempt || attempt.attemptId !== frame.attemptId || attempt.nextIndex !== frame.index) return null;
    if (frame.type === 'end') {
      this.#attempt = undefined;
      if (frame.outcome?.kind === 'committed') {
        if (frame.outcome.seq > this.cursor) this.#committed.set(frame.outcome.seq, attempt.attemptId);
        return undefined;
      }
      return attempt.shown ? this.#filter.scrub(this.#assistant(attempt, 'discarded')) : undefined;
    }
    if (frame.type !== 'chunk') return null;
    attempt.nextIndex++;
    if (frame.chunk?.type !== 'text-delta' || typeof frame.chunk.text !== 'string') return undefined;
    attempt.raw += frame.chunk.text;
    const next = this.#filter.scrubPartial(attempt.raw);
    if (!next.startsWith(attempt.shown)) return null;
    const text = next.slice(attempt.shown.length);
    attempt.shown = next;
    return text ? this.#assistant(attempt, 'delta', text) : undefined;
  }
}
