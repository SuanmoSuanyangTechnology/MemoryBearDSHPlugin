import {
  ACTIONS, BEARS, DEFAULT_DEMO_SCENE, DEMO_COUNTS, DEMO_SCENES,
  actionMessageTitle, actionPrompt, groupTurns, hasTextConfirmation, mapBear, metricDisplay, quoteContext, quotedMessage, quotePreview,
  renderInlineMarkdown, renderMarkdown, reportParts,
  sessionTime, sessionTitle, shortStatusReason, shouldShowReportFollowUp, shouldShowTextConfirmation, sortSessions,
  stuckStatus, stuckThresholdMs,
} from './helpers.mjs';

const byId = (id) => document.getElementById(id);
const view = {
  masthead: byId('masthead'),
  roster: byId('roster'), historyList: byId('history-list'), newButton: byId('new-button'),
  home: byId('home'), chat: byId('chat'), transcript: byId('transcript'), quick: byId('quick'),
  composerWrap: byId('composer-wrap'), homeComposer: byId('home-composer'), chatComposer: byId('chat-composer'),
  composer: byId('composer'), message: byId('message'), send: byId('send-button'), stop: byId('stop-button'),
  error: byId('composer-error'), hint: byId('composer-hint'),
  quote: byId('composer-quote'), quoteCaption: byId('quote-caption'), removeQuote: byId('remove-quote'),
};
const [lead] = BEARS;
const settingsView = {
  open: byId('settings-button'), panel: byId('settings-panel'), close: byId('settings-close'),
  form: byId('settings-form'), baseURL: byId('settings-base-url'), apiKey: byId('settings-api-key'),
  save: byId('settings-save'), check: byId('settings-check'), feedback: byId('settings-feedback'),
  error: byId('settings-error'), results: byId('settings-results'),
};
const botView = {
  section: byId('bot-section'), list: byId('bot-list'), open: byId('bot-create'),
  panel: byId('bot-panel'), close: byId('bot-close'), form: byId('bot-form'),
  save: byId('bot-save'), models: byId('bot-models'), error: byId('bot-error'),
};
const metricsRefresh = byId('metrics-refresh');
const state = {
  bear: lead, session: null, sessions: null, historyStatus: '正在加载对话…',
  source: null, turns: [], groups: [], snapshot: false,
  posting: false, awaitingTurn: false, cancelling: false, revision: 0,
  lastProgressAt: null, pendingText: null, awaitingAfter: null, retrying: null,
  draftChat: null, bots: null,
};
const stuckAfter = stuckThresholdMs(location.search);
const dayFormat = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' });
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const newPlaceholder = '例如：这周新增了多少记忆？';
const chatPlaceholder = '接着向小熊提问';
const maxMessageLength = 20_000;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

function avatar(bear, className) {
  const img = element('img', className);
  img.src = bear.avatar;
  img.alt = '';
  return img;
}

function button(className, label, action) {
  const node = element('button', className, label);
  node.type = 'button';
  node.addEventListener('click', action);
  return node;
}

async function api(path, method = 'GET', body) {
  const response = await fetch(`/api${path}`, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || '请求失败，请重试。');
    error.status = response.status;
    throw error;
  }
  return data;
}

const transient = (error) => error instanceof TypeError || error.status === 502 || error.status === 503;

function showError(error, source = 'action') {
  view.error.textContent = error ? (error instanceof TypeError ? '连接已断开，请稍后重试。' : error.message) : '';
  view.error.dataset.source = error ? source : '';
  view.error.hidden = !error;
}

function setConnection(connection) {
  byId('connection-dot').classList.toggle('ok', connection === 'connected');
  byId('connection-status').textContent = {
    connecting: '正在连接空间…', connected: '已连接本机空间', reconnecting: '连接已断开，正在重连…',
  }[connection];
}

for (const bear of BEARS) {
  const entry = button('bear', null, () => {
    openNewConversation(bear);
    view.message.focus();
  });
  entry.dataset.preset = bear.id;
  if (bear === lead) entry.setAttribute('data-default', '');
  entry.setAttribute('aria-label', bear.name);
  entry.title = bear.description;
  entry.append(avatar(bear), element('span', 'nm', bear.name));
  view.roster.append(entry);
}

function actionSelect(name, testId, options, selected) {
  const select = element('select');
  select.name = name;
  select.dataset.testid = testId;
  for (const value of options) {
    const option = element('option', '', value);
    option.value = value;
    select.append(option);
  }
  select.value = selected;
  return select;
}

function actionField(label, control) {
  const field = element('label', '', label);
  field.append(control);
  return field;
}

function actionForm(kind) {
  const form = element('form', 'action-form');
  form.id = `action-${kind}-form`;
  form.hidden = true;
  if (kind === 'demo') {
    form.append(
      actionField('场景', actionSelect('scene', 'action-demo-scene', DEMO_SCENES, DEFAULT_DEMO_SCENE)),
      actionField('人数', actionSelect('count', 'action-demo-count', DEMO_COUNTS, DEMO_COUNTS[0])),
    );
  } else {
    const topic = element('input');
    topic.type = 'text';
    topic.name = 'topic';
    topic.placeholder = '比如：售后退换货政策';
    topic.required = true;
    topic.dataset.testid = 'action-kb-topic';
    topic.addEventListener('input', () => topic.setCustomValidity(''));
    form.append(actionField('主题', topic));
  }
  const submit = element('button', '', '开始');
  submit.type = 'submit';
  submit.dataset.testid = 'action-submit';
  form.append(submit);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const fields = new FormData(form);
    let prompt;
    if (kind === 'demo') {
      prompt = actionPrompt(kind, { scene: fields.get('scene'), count: Number(fields.get('count')) });
    } else {
      try {
        prompt = actionPrompt(kind, { topic: fields.get('topic') });
      } catch (error) {
        if (!(error instanceof RangeError)) throw error;
        const topic = form.elements.namedItem('topic');
        topic.setCustomValidity(error.message);
        topic.reportValidity();
        return;
      }
    }
    void sendAction(prompt);
  });
  return form;
}

let expandedAction;
function closeAction(restoreFocus = false) {
  if (!expandedAction) return;
  const { entry, form } = expandedAction;
  form.hidden = true;
  entry.setAttribute('aria-expanded', 'false');
  expandedAction = null;
  if (restoreFocus) entry.focus();
}

for (const [kind, { bear, title, description }] of Object.entries(ACTIONS)) {
  const card = element('div', 'action-card');
  const form = kind === 'demo' || kind === 'kb' ? actionForm(kind) : null;
  const entry = button('qbtn', null, () => {
    if (!form) {
      void sendAction(actionPrompt(kind));
      return;
    }
    const wasOpen = !form.hidden;
    closeAction();
    if (wasOpen) return;
    form.hidden = false;
    entry.setAttribute('aria-expanded', 'true');
    expandedAction = { entry, form };
    form.elements[0].focus();
  });
  entry.dataset.testid = `action-${kind}`;
  const caption = element('div');
  caption.append(element('b', '', title), element('span', '', description));
  entry.append(avatar(mapBear(bear)), caption);
  card.append(entry);
  if (form) {
    entry.setAttribute('aria-expanded', 'false');
    entry.setAttribute('aria-controls', form.id);
    card.append(form);
  }
  view.quick.append(card);
}

window.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !expandedAction || settingsView.panel.open || botView.panel.open || event.isComposing) return;
  event.preventDefault();
  closeAction(true);
});

function paintQuote() {
  const report = state.draftChat?.report;
  view.quote.hidden = !report;
  view.quoteCaption.textContent = report ? `引用：${quotePreview(report)}` : '';
}

function screen() {
  const chat = Boolean(state.session || state.draftChat);
  const composerSlot = chat ? view.chatComposer : view.homeComposer;
  const movingComposer = composerSlot !== view.composerWrap.parentElement;
  const focusedInput = movingComposer && document.activeElement === view.message;
  view.home.hidden = chat;
  view.chat.hidden = !chat;
  view.chatComposer.hidden = !chat;
  if (movingComposer) {
    composerSlot.append(view.composerWrap);
    fitInput();
    if (focusedInput) view.message.focus({ preventScroll: true });
  }
  view.hint.hidden = chat;
  view.message.placeholder = isArchivedConversation()
    ? '这是历史对话。请新建对话继续。'
    : chat ? chatPlaceholder : newPlaceholder;
  for (const entry of view.roster.children) {
    const selected = entry.dataset.preset === state.bear.id;
    entry.classList.toggle('on', selected);
    entry.setAttribute('aria-pressed', String(selected));
  }
  for (const id of ['top-avatar', 'composer-avatar']) byId(id).src = state.bear.avatar;
  for (const id of ['top-bear', 'composer-bear']) {
    const name = byId(id);
    name.textContent = state.bear.name;
    name.classList.toggle('custom-bot-name', Boolean(state.bear.custom));
  }
  byId('top-title').textContent = sessionTitle(state.session?.title);
  const hours = new Date().getHours();
  const greeting = hours < 12 ? '上午好' : hours < 18 ? '下午好' : '晚上好';
  byId('greeting').textContent = `${greeting}。`;
  byId('hero-text').textContent = state.bear === lead
    ? '直接说你想查的事。总管熊会分给小队，再把结果讲给你听。'
    : state.bear.custom
      ? state.bear.description || `直接向${state.bear.name}提问。`
      : `${state.bear.name}负责${state.bear.description}。有什么想查的，直接问我。`;
  renderHistory();
  renderBots();
  paintQuote();
  composerStatus();
}

function renderHistory() {
  const now = new Date();
  const focusedId = document.activeElement?.dataset.sessionId;
  const entries = state.sessions?.map((session) => {
    const entry = button('history-entry', null, () => openChat(session));
    const name = sessionTitle(session.title);
    const time = sessionTime(session, now);
    entry.append(avatar(bearForSession(session) || lead), element('span', 'history-name', name));
    if (time) entry.append(element('span', 'history-time', time));
    entry.dataset.testid = 'recent-session';
    entry.dataset.sessionId = session.id;
    entry.title = name;
    entry.setAttribute('aria-label', name);
    entry.setAttribute('aria-current', String(session.id === state.session?.id));
    return entry;
  });
  view.historyList.replaceChildren(...(entries?.length ? entries : [element('p', 'history-empty', state.historyStatus)]));
  if (focusedId) entries?.find((entry) => entry.dataset.sessionId === focusedId)?.focus({ preventScroll: true });
}

function bearForSession(session) {
  if (!session.botId) return mapBear(session.presetId);
  return BEARS.find((bear) => bear.id === session.presetId) || {
    id: session.presetId, name: session.botName, avatar: lead.avatar, custom: true,
    description: state.bots?.get(session.presetId)?.role,
  };
}

function openBotChat(bot) {
  if (bot.sessionId) {
    const current = state.sessions?.find((session) => session.id === bot.sessionId && session.current);
    openChat(current ?? { id: bot.sessionId, botId: bot.id, botName: bot.name, presetId: bot.presetId });
  } else {
    openNewConversation(bearForSession({ botId: bot.id, botName: bot.name, presetId: bot.presetId }));
  }
  if (!view.message.disabled) view.message.focus();
}

function renderBots() {
  if (!state.bots) return;
  const focused = document.activeElement?.dataset.botId;
  const entries = [...state.bots.values()].filter((bot) => !BEARS.some((bear) => bear.id === bot.presetId)).map((bot) => {
    const entry = button('history-entry bot-entry', null, () => openBotChat(bot));
    entry.dataset.botId = bot.id;
    entry.title = bot.role ? `${bot.name} · ${bot.role}` : bot.name;
    entry.setAttribute('aria-current', String(bot.presetId === state.bear.id));
    entry.append(avatar(lead), element('span', 'history-name', bot.name));
    return entry;
  });
  botView.list.replaceChildren(...entries);
  botView.list.hidden = !entries.length;
  if (focused) entries.find((entry) => entry.dataset.botId === focused)?.focus({ preventScroll: true });
}

async function loadBots() {
  try {
    const bots = await api('/bots');
    state.bots = new Map(bots.map((bot) => [bot.presetId, bot]));
    botView.section.hidden = false;
    if (state.session?.botId) state.bear = bearForSession(state.session);
    screen();
  } catch (error) {
    if (transient(error)) setTimeout(loadBots, 6000);
  }
}

let loadingModels;
botView.open.addEventListener('click', () => {
  botView.form.reset();
  botView.error.hidden = true;
  botView.panel.showModal();
  loadingModels ??= api('/bots/models').then((models) => {
    botView.models.replaceChildren(...models.map((model) => {
      const option = element('option');
      option.value = model;
      return option;
    }));
  }).catch(() => { loadingModels = null; });
});
botView.close.addEventListener('click', () => botView.panel.close());
botView.panel.addEventListener('cancel', (event) => {
  if (botView.save.disabled) event.preventDefault();
});
botView.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (botView.save.disabled) return;
  const values = Object.fromEntries([...new FormData(botView.form)]
    .map(([key, value]) => [key, value.trim()]).filter(([, value]) => value));
  botView.save.disabled = true;
  botView.close.disabled = true;
  botView.error.hidden = true;
  try {
    const bot = await api('/bots', 'POST', values);
    state.bots.set(bot.presetId, bot);
    botView.panel.close();
    openBotChat(bot);
    void refreshSessions();
  } catch (error) {
    botView.error.textContent = error instanceof TypeError ? '连接已断开，请稍后重试。' : error.message;
    botView.error.hidden = false;
  } finally {
    botView.save.disabled = false;
    botView.close.disabled = false;
  }
});

let sessionsFetch;
let sessionsRetry;
function listSessions() {
  if (sessionsFetch) return sessionsFetch;
  clearTimeout(sessionsRetry);
  sessionsFetch = api('/sessions').then((sessions) => {
    state.sessions = sortSessions(sessions);
    for (const session of sessions) {
      const bot = session.current && state.bots?.get(session.presetId);
      if (bot) bot.sessionId = session.id;
    }
    state.historyStatus = '还没有历史对话';
    if (!state.session) setConnection('connected');
    return state.sessions;
  }).catch(() => {
    state.historyStatus = '暂时无法加载历史对话';
    if (!state.session) setConnection('reconnecting');
    sessionsRetry = setTimeout(listSessions, 6000);
    return [];
  }).finally(() => {
    sessionsFetch = null;
    renderHistory();
  });
  return sessionsFetch;
}

function refreshSessions() {
  return sessionsFetch ? sessionsFetch.then(listSessions) : listSessions();
}

const metricFields = [
  ['knowledgeBases', 'metric-kb'], ['documents', 'document-count', '份文档'],
  ['memories', 'metric-memories', '条记录'], ['users', 'metric-users', '人'],
  ['serviceAvailable', 'metric-service'],
];

function paintMetrics(values) {
  const { loading, errors, error } = values;
  let unavailable = 0;
  for (const [field, id, unit] of metricFields) {
    const metric = byId(id);
    const { text, placeholder, reason } = metricDisplay(values[field], { loading, reason: errors?.[field], error });
    metric.title = reason;
    unavailable += Number(placeholder);
    if (field === 'documents') {
      metric.textContent = placeholder ? `文档 ${text}` : `${text} ${unit}`;
      continue;
    }
    metric.textContent = '';
    metric.classList.toggle('ok', values[field] === true);
    if (placeholder) metric.append(element('span', 'metric-placeholder', text));
    else {
      metric.append(text);
      if (unit) metric.append(element('small', '', unit));
    }
  }
  const status = byId('stats-status');
  const message = loading ? '读取中' : unavailable === metricFields.length ? '读取失败' : unavailable ? '部分指标未读到' : '';
  if (status.textContent !== message) status.textContent = message;
  return loading ? 4000 : unavailable ? 30_000 : 60_000;
}

let metricsValues = { loading: true };
let metricsRequest;
let metricsTimer;
async function loadMetrics({ force = false } = {}) {
  if (metricsRequest && !force) return;
  clearTimeout(metricsTimer);
  metricsRefresh.disabled = true;
  if (force) paintMetrics({ ...metricsValues, loading: true });
  const request = (force ? api('/metrics/refresh', 'POST') : api('/metrics')).catch(() => ({ error: '暂时无法读取空间概况' }));
  metricsRequest = request;
  const values = await request;
  if (metricsRequest !== request) return;
  metricsRequest = null;
  metricsValues = values;
  metricsRefresh.disabled = false;
  metricsTimer = setTimeout(loadMetrics, paintMetrics(values));
}

let settings;
let settingsBusy = false;

function setSettingsFeedback(message, failed = false) {
  settingsView.feedback.textContent = failed ? '' : message;
  settingsView.feedback.hidden = failed || !message;
  settingsView.error.textContent = failed ? message : '';
  settingsView.error.hidden = !failed;
}

function paintSettingsControls() {
  const editable = !settingsBusy && settings?.canWrite && settings.writable;
  settingsView.baseURL.readOnly = !editable;
  settingsView.apiKey.disabled = !editable;
  settingsView.save.disabled = !editable;
  settingsView.check.disabled = settingsBusy;
}

async function readSettings() {
  settings = await api('/settings');
  settingsView.baseURL.value = settings.baseURL ?? '';
  settingsView.apiKey.placeholder = settings.keyConfigured ? '已配置（留空则保持不变）' : '未配置';
}

function paintAccess(access) {
  settingsView.results.replaceChildren(...['rag', 'memory'].map((scope) => {
    const probe = access[scope];
    const row = element('div');
    const value = element('dd');
    const ok = probe?.status === 'ok';
    value.append(element('strong', ok ? 'settings-result-ok' : 'settings-result-error', ok ? '正常' : '失败'));
    if (!ok) value.append(element('span', 'settings-result-reason', shortStatusReason(probe?.message, '连接检查失败')));
    row.append(element('dt', '', scope), value);
    return row;
  }));
  settingsView.results.hidden = false;
}

async function runSettings(progress, fallback, operation) {
  settingsBusy = true;
  paintSettingsControls();
  settingsView.results.hidden = true;
  settingsView.results.replaceChildren();
  setSettingsFeedback(progress);
  try {
    await operation();
  } catch (error) {
    setSettingsFeedback(shortStatusReason(error.status && error.message, fallback), true);
  } finally {
    settingsBusy = false;
    paintSettingsControls();
  }
}

settingsView.open.addEventListener('click', () => {
  settingsView.panel.showModal();
  if (settingsBusy) return;
  settings = null;
  settingsView.baseURL.value = '';
  settingsView.apiKey.placeholder = '';
  void runSettings('正在读取设置…', '无法读取设置，请重新打开重试。', async () => {
    await readSettings();
    const restriction = !settings.canWrite ? '当前设置为只读。' : !settings.writable ? 'dsh 配置当前为只读。' : '';
    setSettingsFeedback(restriction);
  });
});
settingsView.close.addEventListener('click', () => settingsView.panel.close());
settingsView.panel.addEventListener('close', () => { settingsView.apiKey.value = ''; });
settingsView.check.addEventListener('click', () => {
  void runSettings('正在测试连接…', '暂时无法测试连接。', async () => {
    paintAccess(await api('/settings/check', 'POST'));
    setSettingsFeedback('');
  });
});
settingsView.form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (settingsBusy || !settings?.canWrite || !settings.writable) return;
  const payload = { baseURL: settingsView.baseURL.value, expectedRevision: settings.revision };
  if (settingsView.apiKey.value) payload.apiKey = settingsView.apiKey.value;
  void runSettings('正在保存并测试连接…', '暂时无法保存设置。', async () => {
    const { access } = await api('/settings', 'POST', payload);
    settingsView.apiKey.value = '';
    paintAccess(access);
    void loadMetrics({ force: true });
    settings = null;
    try {
      await readSettings();
      setSettingsFeedback('设置已保存。');
    } catch {
      setSettingsFeedback('设置已保存。无法读取最新设置，请重新打开重试。', true);
    }
  });
});

metricsRefresh.addEventListener('click', () => void loadMetrics({ force: true }));

function fitInput() {
  view.message.style.height = '24px';
  view.message.style.height = `${Math.min(120, view.message.scrollHeight)}px`;
}

function isArchivedConversation() {
  return Boolean(state.session?.botId && state.session.active === false);
}

function waitingForTurn(group = state.groups.at(-1)) {
  return Boolean(state.awaitingTurn || group?.running || group?.waitingForNotification);
}

function composerStatus() {
  const historical = isArchivedConversation();
  const group = state.groups.at(-1);
  const waiting = waitingForTurn(group);
  view.message.disabled = historical || Boolean(group?.waitingForNotification);
  view.send.disabled = historical || state.posting || state.cancelling || waiting || Boolean(state.retrying);
  view.stop.hidden = historical || !waiting;
  view.stop.disabled = state.cancelling || state.posting || Boolean(state.retrying);
  view.removeQuote.disabled = state.posting;
  for (const entry of view.quick.querySelectorAll('button')) entry.disabled = state.posting;
}

let routeRetry;
let streamRetry;
function resetConversation(preserveInput) {
  state.source?.close();
  clearTimeout(routeRetry);
  clearTimeout(streamRetry);
  state.source = null;
  state.snapshot = false;
  state.turns = [];
  state.groups = [];
  state.posting = false;
  state.awaitingTurn = false;
  state.cancelling = false;
  state.lastProgressAt = null;
  state.pendingText = null;
  state.awaitingAfter = null;
  state.retrying?.finish?.();
  state.retrying = null;
  clearStuckCard();
  state.revision += 1;
  if (!preserveInput) {
    state.draftChat = null;
    view.message.value = '';
    fitInput();
  }
  view.transcript.replaceChildren();
  view.home.scrollTop = 0;
  view.chat.scrollTop = 0;
  view.masthead.classList.remove('compact');
  closeAction();
  showError(null);
}

function openNewConversation(bear = state.bear, { updateHash = true, report = null } = {}) {
  resetConversation(false);
  state.bear = bear;
  state.session = null;
  if (report) state.draftChat = { report };
  if (updateHash && location.hash !== '#home') history.pushState(null, '', '#home');
  screen();
  paintConversation();
  void listSessions();
}

function openChat(session, { updateHash = true, preserveInput = false } = {}) {
  if (state.session?.id === session.id) return;
  resetConversation(preserveInput);
  state.bear = bearForSession(session) || state.bear;
  state.session = session;
  if (updateHash) history.pushState(null, '', `#chat/${encodeURIComponent(session.id)}`);
  screen();
  paintConversation();
  connectStream(`/sessions/${encodeURIComponent(session.id)}`);
}

function connectStream(path) {
  const stream = new EventSource(`/api${path}/events`);
  state.source = stream;
  stream.onmessage = ({ data }) => {
    if (state.source !== stream) return;
    receive(JSON.parse(data));
  };
  stream.onerror = () => {
    if (state.source !== stream) return;
    setConnection('reconnecting');
    if (stream.readyState === EventSource.CLOSED) {
      clearTimeout(streamRetry);
      streamRetry = setTimeout(retry, 1500);
    }
  };

  async function retry() {
    if (state.source !== stream) return;
    try {
      await api(path);
      if (state.source === stream) connectStream(path);
    } catch (error) {
      if (state.source !== stream) return;
      if (transient(error)) streamRetry = setTimeout(retry, 1500);
      else showError(error, 'stream');
    }
  }
}

async function followRoute() {
  clearTimeout(routeRetry);
  const hash = location.hash;
  if (!hash.startsWith('#chat')) {
    if (state.session) openNewConversation(state.bear, { updateHash: false });
    return;
  }
  const revision = state.revision;
  try {
    const session = hash.startsWith('#chat/')
      ? await api(`/sessions/${encodeURIComponent(decodeURIComponent(hash.slice(6)))}`)
      : (await listSessions())[0];
    if (location.hash !== hash || state.revision !== revision) return;
    if (session) openChat(session, { updateHash: false });
    else openNewConversation(state.bear, { updateHash: false });
  } catch (error) {
    if (location.hash !== hash || state.revision !== revision) return;
    if (transient(error)) {
      setConnection('reconnecting');
      routeRetry = setTimeout(followRoute, 1500);
    } else {
      openNewConversation(state.bear, { updateHash: false });
      showError(error);
    }
  }
}

async function sendAction(text) {
  closeAction();
  const revision = state.revision;
  if (!state.sessions) await listSessions();
  if (revision !== state.revision) return;
  const current = state.sessions?.find((session) => session.presetId === lead.id && session.current);
  const bot = state.bots?.get(lead.id);
  if (current) openChat(current);
  else if (bot?.sessionId) openBotChat(bot);
  else if (state.session?.presetId !== lead.id || isArchivedConversation()) openNewConversation(lead);
  await sendText(text);
}

async function sendText(text, { draft = false, retry = false } = {}) {
  if (!text || (retry ? state.posting : view.send.disabled)) return false;
  const report = draft ? state.draftChat?.report : null;
  const payload = report ? quoteContext(report, text) : text;
  if (report && payload.length > maxMessageLength) {
    showError(new Error('带引用的消息过长，请缩短提问或移除引用。'));
    return false;
  }
  let revision = state.revision;
  state.posting = true;
  state.awaitingTurn = true;
  noteProgress();
  composerStatus();
  showError(null);
  try {
    let session = state.session;
    if (!session) {
      session = await api('/sessions', 'POST', { presetId: state.bear.id });
      if (revision !== state.revision) return false;
      const bot = state.bots?.get(session.presetId);
      if (bot) bot.sessionId = session.id;
      openChat(session, { preserveInput: true });
      revision = state.revision;
      state.posting = true;
      state.awaitingTurn = true;
      noteProgress();
      composerStatus();
    }
    state.pendingText = payload;
    const last = state.turns.at(-1);
    state.awaitingAfter = retry && last?.active ? last.number : null;
    await api(`/sessions/${encodeURIComponent(session.id)}/messages`, 'POST', { text: payload });
    const refreshed = refreshSessions();
    if (session.botId) void refreshed.then((sessions) => {
      if (revision !== state.revision) return;
      const current = sessions.find((part) => part.botId === session.botId && part.current);
      if (!current || current.id === session.id) return;
      openChat(current, { preserveInput: true });
      state.awaitingTurn = true;
      state.pendingText = payload;
      noteProgress();
      composerStatus();
      schedulePaint();
    });
    if (revision !== state.revision) return false;
    if (draft && state.draftChat) {
      state.draftChat = null;
      paintQuote();
    }
    if (draft && view.message.value.trim() === text) {
      view.message.value = '';
      fitInput();
    }
    return true;
  } catch (error) {
    if (revision === state.revision) {
      state.awaitingTurn = false;
      state.pendingText = null;
      state.awaitingAfter = null;
      showError(error);
    }
    return false;
  } finally {
    if (revision === state.revision) {
      state.posting = false;
      composerStatus();
      schedulePaint();
    }
  }
}

const childStopNotice = '停止请求已发送。已派出的子熊可能会继续处理。';

async function cancelTurn() {
  if (state.cancelling || state.posting) return false;
  const revision = state.revision;
  const group = state.groups.at(-1);
  const childOnly = group?.running && !group.turns.some((turn) => turn.active);
  state.cancelling = true;
  composerStatus();
  schedulePaint();
  showError(null);
  try {
    await api(`/sessions/${encodeURIComponent(state.session.id)}/cancel`, 'POST');
    if (revision === state.revision) {
      state.awaitingTurn = false;
      if (childOnly) {
        if (state.groups.at(-1)?.running) showError(new Error(childStopNotice));
        return false;
      }
      if (!state.turns.at(-1)?.active) state.pendingText = null;
    }
    return true;
  } catch (error) {
    if (revision === state.revision) {
      showError(childOnly ? new Error('暂时无法停止已派出的任务，请等待子熊处理结束。') : error);
    }
    return false;
  } finally {
    if (revision === state.revision) {
      state.cancelling = false;
      composerStatus();
      schedulePaint();
    }
  }
}

async function retryTurn(turn, text) {
  if (!text || state.retrying || state.cancelling || state.posting) return;
  const revision = state.revision;
  const retry = {
    turnNumber: turn?.number, index: turn ? state.turns.indexOf(turn) : state.turns.length, ended: turn?.ended,
  };
  state.retrying = retry;
  try {
    if (!await cancelTurn() || revision !== state.revision) return;
    if (!retry.ended) await new Promise((resolve) => {
      const timer = setTimeout(resolve, 8000);
      retry.finish = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    if (revision !== state.revision) return;
    if (state.groups.at(-1)?.tasks.some((task) => task.state === 'running')) {
      showError(new Error(childStopNotice));
      return;
    }
    await sendText(text, { retry: true });
  } finally {
    if (revision === state.revision) {
      state.retrying = null;
      composerStatus();
      schedulePaint();
    }
  }
}

function retryTarget(retry) {
  return retry.turnNumber == null
    ? state.turns[retry.index]
    : state.turns.find((turn) => turn.number === retry.turnNumber);
}

function noteTurnEnd(turn) {
  const retry = state.retrying;
  if (!retry || retryTarget(retry) !== turn) return;
  retry.ended = true;
  retry.finish?.();
}

function isAwaitingAfter(turn) {
  return state.awaitingAfter != null && turn?.number === state.awaitingAfter;
}

function newTurn(number) {
  const turn = {
    number, users: new Map(), replies: new Map(), tools: new Map(), tasks: new Map(), interactions: new Map(),
    resolved: new Set(), active: false, ended: false, dirty: true, time: null,
  };
  state.turns.push(turn);
  return turn;
}

function turnFor(event) {
  const number = event.turn ?? (event.type === 'turn' ? event.id : undefined);
  const known = number == null ? null : state.turns.find((turn) => turn.number === number);
  if (known) return known;
  const last = state.turns.at(-1);
  if (!last || (number != null && last.number != null && number !== last.number)
      || (last.ended && (event.type === 'user' || event.phase === 'started'))) return newTurn(number);
  last.number ??= number;
  return last;
}

function record(event, replay) {
  if (event.type === 'user' && state.turns.some((turn) => turn.users.has(event.id))) return;
  const collection = {
    tool: 'tools', subagent: 'tasks', approval: 'interactions', question: 'interactions', 'interaction-closed': 'interactions',
  }[event.type];
  const owner = event.turn == null && collection && state.turns.findLast((item) =>
    item[collection].has(event.id) || (collection === 'interactions' && item.resolved.has(event.id)));
  const turn = owner || turnFor(event);
  turn.dirty = true;
  turn.time ??= event.time ?? event.timestamp ?? null;
  switch (event.type) {
    case 'user':
      turn.users.set(event.id, event.text);
      if (!replay && state.awaitingTurn && turn === state.turns.at(-1) && turn.active && !isAwaitingAfter(turn)) {
        state.awaitingTurn = false;
        state.awaitingAfter = null;
      }
      if (state.session && !state.session.title && event.text) {
        state.session.title = sessionTitle(event.text).slice(0, 42);
        byId('top-title').textContent = state.session.title;
      }
      if (!replay) void refreshSessions();
      break;
    case 'assistant': {
      if (event.phase === 'discarded') {
        turn.replies.delete(event.id);
        break;
      }
      const previous = turn.replies.get(event.id);
      const text = event.phase === 'delta' ? (previous?.text || '') + event.text : event.text;
      turn.replies.set(event.id, { text, step: event.step, phase: event.phase, userCount: turn.users.size });
      break;
    }
    case 'tool': {
      const detail = event.state === 'called' ? { input: event.detail } : { output: event.detail };
      turn.tools.set(event.id, { ...turn.tools.get(event.id), ...event, ...detail });
      break;
    }
    case 'subagent':
      turn.tasks.set(event.id, { ...turn.tasks.get(event.id), ...event });
      break;
    case 'approval':
    case 'question':
      if (!turn.resolved.has(event.id)) turn.interactions.set(event.id, event);
      break;
    case 'interaction-closed':
      turn.interactions.delete(event.id);
      turn.resolved.add(event.id);
      break;
    case 'turn':
      if (event.phase === 'started') turn.active = true;
      if (event.phase === 'ended') {
        turn.active = false;
        turn.ended = true;
        turn.reason = event.reason;
        if (!replay) {
          noteTurnEnd(turn);
          void refreshSessions();
        }
      }
      if (!replay && turn === state.turns.at(-1) && !isAwaitingAfter(turn)) {
        state.awaitingTurn = false;
        state.awaitingAfter = null;
        if (turn.ended) state.pendingText = null;
      }
      break;
  }
}

function receive(event) {
  if (event.type !== 'connection') noteProgress();
  switch (event.type) {
    case 'snapshot': {
      const previous = state.turns.at(-1);
      const previousIds = new Set(state.turns.flatMap((turn) => [...turn.users.keys()]));
      const dismissed = new Set(state.turns.filter((turn) => turn.previewResolved).map((turn) => turn.number));
      const hadSnapshot = state.snapshot;
      state.turns = [];
      state.snapshot = true;
      view.transcript.replaceChildren();
      state.session = { ...state.session, ...event.session };
      state.bear = bearForSession(state.session) || state.bear;
      for (const item of event.events) record(item, true);
      for (const turn of state.turns) turn.previewResolved = dismissed.has(turn.number);
      state.groups = groupTurns(state.turns);
      const retry = state.retrying;
      if (retry) {
        if (!hadSnapshot && retry.turnNumber == null) retry.index = state.turns.length;
        const target = retryTarget(retry);
        if (target?.ended) noteTurnEnd(target);
      }
      const last = state.turns.at(-1);
      const lastUserTurn = state.groups.at(-1)?.root;
      const containsNewUser = lastUserTurn && [...lastUserTurn.users.keys()].some((id) => !previousIds.has(id));
      if (state.awaitingTurn && !isAwaitingAfter(last) && (last?.active || previous?.active || containsNewUser)) {
        state.awaitingTurn = false;
        state.awaitingAfter = null;
        if (last?.ended) state.pendingText = null;
      }
      if (view.error.dataset.source === 'stream') showError(null);
      setConnection('connected');
      screen();
      break;
    }
    case 'connection':
      setConnection(event.state);
      break;
    case 'error':
      if (event.status === 502 || event.status === 503) setConnection('reconnecting');
      showError(new Error(event.message), 'stream');
      break;
    default:
      record(event, false);
      state.groups = groupTurns(state.turns);
  }
  schedulePaint();
  composerStatus();
}

function block(kind) {
  return element('div', kind);
}

function makeTurn(turn) {
  const section = element('section', 'turn');
  const users = block('turn-users');
  const assistant = block('turn-assistant');
  const say = block('say');
  const progress = element('ol', 'prog');
  progress.setAttribute('aria-label', '派活进度');
  const status = block('turn-status reply-markdown');
  const result = element('article', 'result');
  const interactions = block('interaction-list');
  const process = element('details', 'process');
  const summary = element('summary');
  const steps = element('ul');
  process.append(summary, steps);
  assistant.append(say, progress, status, result, interactions, process);
  section.append(users, assistant);
  turn.elements = { users, assistant, say, progress, status, result, interactions, process, summary, steps };
  view.transcript.append(section);
}

const progressStates = {
  completed: ['done', '完成'], running: ['run', '处理中'], stopped: ['stopped', '已停止'],
  unknown: ['unknown', '状态待更新'], failed: ['failed', '失败'],
};

function taskRow(task) {
  const node = element('li', 'task-row');
  let description = task.label || task.description || '';
  if (task.bear) {
    description = description.trim().replace(new RegExp(`^(?:${task.bear.emoji}\\s*)?${task.bear.name}[：:、\\s]*`, 'u'), '');
  }
  const [kind, label] = progressStates[task.state] || progressStates.unknown;
  node.append(
    avatar(task.bear || lead),
    element('b', 'task-name', task.bear?.name || '协作小熊'),
    element('span', 'task-description', description || '委派任务'),
    element('span', `task-status ${kind}`, label),
  );
  return node;
}

function exportReply(text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/markdown;charset=utf-8' }));
  const link = element('a');
  link.href = url;
  link.download = '记忆熊回复.md';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function paintResult(node, turn, tasks, text, fallbackTitle) {
  node.hidden = !text;
  if (!text) return;
  const done = tasks.filter((task) => task.bear && task.state === 'completed');
  const bears = [...new Set(done.map((task) => task.bear))];
  const attribution = bears.length === 1 ? bears[0] : state.bear;
  const credit = `由 ${attribution.name}${bears.length > 1 ? '汇总' : '完成'}`;
  const showFollowUp = shouldShowReportFollowUp(state.bear, attribution);
  const key = JSON.stringify([text, fallbackTitle, credit, showFollowUp]);
  if (turn.reportKey === key) return;
  turn.reportKey = key;
  const { title, body } = reportParts(text, fallbackTitle);
  const header = element('header', 'report-head');
  const heading = element('h2', 'report-title');
  heading.innerHTML = renderInlineMarkdown(title);
  const by = element('span', 'by');
  by.append(avatar(attribution), credit);
  header.append(heading, by);
  const content = block('reply-markdown');
  content.innerHTML = renderMarkdown(body);
  const footer = block('ft');
  footer.append(button('', '导出', () => exportReply(text)));
  if (showFollowUp) {
    footer.append(button('', `继续问${attribution.name}`, () => {
      openNewConversation(attribution, { report: body.trim() || title });
      view.message.focus();
    }));
  }
  node.replaceChildren(header, content, footer);
}

function confirmCard({ title, detail, question = false }) {
  const node = block(question ? 'confirm question' : 'confirm');
  const text = block('tx');
  text.append(element('b', '', title));
  if (detail) {
    const description = element('span');
    description.innerHTML = renderInlineMarkdown(detail);
    text.append(description);
  }
  const actions = block('actions');
  node.append(text, actions);
  return { node, text, actions };
}

let stuckCard;
function clearStuckCard() {
  stuckCard?.node.remove();
  stuckCard = null;
}

function noteProgress() {
  state.lastProgressAt = Date.now();
  clearStuckCard();
}

function paintStuckCard() {
  const last = state.groups.at(-1);
  const waiting = !isArchivedConversation() && waitingForTurn(last)
    && !last?.turns.some((turn) => turn.interactions.size) && !last?.root.preview;
  const { stuck, seconds, minutes } = stuckStatus({
    waiting, lastProgressAt: state.lastProgressAt, now: Date.now(), thresholdMs: stuckAfter,
  });
  if (!stuck) {
    clearStuckCard();
    return;
  }
  const part = last?.turns.at(-1);
  const group = last && (last.running || last.waitingForNotification || !part.ended) && !isAwaitingAfter(part) ? last : null;
  const turn = group?.turns.findLast((item) => item.active) ?? (group ? part : null);
  const lastUser = group && [...group.root.users.values()].at(-1);
  const text = group?.root.users.size > 1 ? lastUser : state.pendingText ?? lastUser;
  if (!stuckCard) {
    const card = confirmCard({ title: '好像卡住了' });
    card.node.classList.add('stuck');
    card.node.dataset.testid = 'stuck-card';
    const detail = element('span');
    card.text.append(detail);
    const cancel = button('btn sec', '取消', () => {
      if (!state.retrying) void cancelTurn();
    });
    const retry = button('btn pri', '重试', () => void retryTurn(turn, text));
    cancel.dataset.testid = 'stuck-cancel';
    retry.dataset.testid = 'stuck-retry';
    card.actions.append(cancel, retry);
    stuckCard = { node: card.node, detail, cancel, retry };
  }
  const duration = minutes ? `${minutes} 分钟` : `${seconds} 秒`;
  const detail = `已经 ${duration}没有新进展，${last?.waitingForNotification ? '仍在等待协作小熊汇报。' : '可能小熊在等模型返回。'}`;
  if (stuckCard.detail.textContent !== detail) stuckCard.detail.textContent = detail;
  const busy = state.posting || state.cancelling || Boolean(state.retrying);
  stuckCard.cancel.disabled = busy;
  stuckCard.retry.disabled = busy || !text;
  if (view.transcript.lastElementChild !== stuckCard.node) view.transcript.append(stuckCard.node);
}

function confirmButtons(actions, action, canApprove = true) {
  const revision = state.revision;
  const run = async (allow) => {
    showError(null);
    deny.disabled = true;
    approve.disabled = true;
    try {
      const handled = await action(allow);
      if (handled === false) deny.disabled = false;
      else return;
    } catch (error) {
      if (revision === state.revision) showError(error);
      deny.disabled = false;
    }
    approve.disabled = !canApprove;
  };
  const deny = button('btn sec', '取消', () => void run(false));
  const approve = button('btn pri', '确认', () => void run(true));
  approve.disabled = !canApprove;
  actions.append(deny, approve);
}

function questionsForm(questions) {
  const node = block('question-fields');
  const fields = questions.map((question) => {
    const field = element('fieldset');
    field.append(element('legend', '', question.text || question.header || '请选择或填写回答'));
    if (question.detail) field.append(element('span', '', question.detail));
    const options = (question.options || []).map((option) => {
      const label = element('label');
      const input = element('input');
      input.type = question.multiSelect ? 'checkbox' : 'radio';
      input.name = question.id;
      input.value = option.label;
      label.append(input, option.label);
      if (option.description) label.append(element('span', '', ` · ${option.description}`));
      field.append(label);
      return input;
    });
    const custom = element('input');
    custom.type = 'text';
    custom.setAttribute('aria-label', `补充回答：${question.text || '小熊的问题'}`);
    custom.placeholder = options.length ? '或填写其他回答' : '填写回答';
    field.append(custom);
    node.append(field);
    return { id: question.id, options, custom };
  });
  return {
    node,
    answers() {
      return fields.map(({ id, options, custom }) => {
        const selected = options.filter((option) => option.checked).map((option) => option.value);
        const answer = custom.value.trim();
        if (!selected.length && !answer) {
          custom.focus();
          throw new Error('请先逐项选择或填写回答。');
        }
        return { id, selected, ...(answer ? { custom: answer } : {}) };
      });
    },
  };
}

function viewInputs(container, inputs) {
  return inputs.map((item) => {
    const label = element('label', '', item.label);
    const input = element(item.type === 'choice' ? 'select' : 'input');
    let getValue;
    if (item.type === 'choice') {
      const values = item.options.map((option) => option.value ?? option.label);
      for (const option of item.options) {
        input.append(element('option', '', option.label));
      }
      if (item.value !== undefined) input.selectedIndex = values.indexOf(item.value);
      getValue = () => values[input.selectedIndex];
    } else if (item.type === 'toggle') {
      input.type = 'checkbox';
      input.checked = item.value === true;
      getValue = () => input.checked;
    } else {
      input.type = 'number';
      input.required = true;
      input.step = 'any';
      if (item.min !== undefined) input.min = item.min;
      if (item.max !== undefined) input.max = item.max;
      input.value = item.value;
      if (item.unit) label.append(`（${item.unit}）`);
      getValue = () => input.validity.valid ? input.valueAsNumber : item.value;
    }
    label.append(input);
    container.append(label);
    return { id: item.id, input, getValue };
  });
}

function viewAction(action, submit) {
  const form = element('form', 'view-fields view-action');
  const controls = block('actions');
  let answer = () => ({});
  let label = action.label || '提交';

  if (action.type === 'confirm') {
    label = action.confirmLabel || '确认';
    answer = () => ({ confirmed: true });
    controls.append(button('btn sec', action.cancelLabel || '取消', () => void submit({ confirmed: false }, true)));
  } else if (action.type === 'options') {
    const field = element('fieldset');
    field.append(element('legend', '', '请选择'));
    const choices = action.options.map((option) => {
      const optionLabel = element('label');
      const input = element('input');
      input.type = action.multi ? 'checkbox' : 'radio';
      input.name = 'choice';
      input.value = option.label;
      optionLabel.append(input, option.label);
      if (option.description) optionLabel.append(element('span', '', ` · ${option.description}`));
      field.append(optionLabel);
      return input;
    });
    form.append(field);
    answer = () => {
      const selected = choices.filter((choice) => choice.checked).map((choice) => choice.value);
      if (!selected.length) {
        choices[0].focus();
        showError(new Error('请至少选择一项。'));
        return null;
      }
      return { selected };
    };
    label = '提交选择';
  } else if (action.type === 'form') {
    const fields = action.fields.map((item) => {
      const field = element('label', '', item.label);
      const input = element(item.multiline ? 'textarea' : 'input');
      input.value = item.value ?? '';
      input.placeholder = item.placeholder ?? '';
      input.maxLength = 2000;
      input.readOnly = item.readOnly === true;
      input.required = item.required === true && !input.readOnly;
      field.append(input);
      form.append(field);
      return [item.id, input];
    });
    label = action.submitLabel || '提交';
    answer = () => ({ fields: Object.fromEntries(fields.map(([id, input]) => [id, input.value])) });
    controls.append(button('btn sec', action.cancelLabel || '取消', () => void submit({ canceled: true }, true)));
  }

  const send = element('button', 'btn pri', label);
  send.type = 'submit';
  controls.append(send);
  form.append(controls);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = answer();
    if (values) void submit(values);
  });
  return form;
}

function finishInteraction(turn, interaction, session) {
  if (state.session === session && state.groups.at(-1)?.turns.includes(turn) && turn.interactions.size) noteProgress();
  turn.interactions.delete(interaction.id);
  turn.resolved.add(interaction.id);
  turn.dirty = true;
  schedulePaint();
}

function viewCard(turn, interaction) {
  const card = confirmCard({ title: interaction.view.title || '小熊需要你确认', question: true });
  card.actions.remove();
  const body = block('reply-markdown view-body');
  body.innerHTML = renderMarkdown(interaction.view.body, { lead: false });
  card.text.append(body);
  const fields = block('view-fields');
  const inputs = viewInputs(fields, interaction.view.inputs || []);
  if (inputs.length) card.text.append(fields);
  const session = state.session;
  let busy = false;
  for (const action of interaction.view.actions) {
    card.text.append(viewAction(action, async (values, cancel) => {
      if (busy || (!cancel && inputs.some(({ input }) => !input.reportValidity()))) return;
      showError(null);
      const buttons = card.node.querySelectorAll('button');
      for (const button of buttons) button.disabled = true;
      busy = true;
      if (inputs.length) values.inputs = Object.fromEntries(inputs.map(({ id, getValue }) => [id, getValue()]));
      try {
        await api(`/sessions/${encodeURIComponent(session.id)}/views`, 'POST', { reqId: interaction.id, action: action.id, values });
        finishInteraction(turn, interaction, session);
      } catch (error) {
        if (state.session?.id === session.id) showError(error);
        for (const button of buttons) button.disabled = false;
        busy = false;
      }
    }));
  }
  return card.node;
}

function liveCard(turn, interaction) {
  if (interaction.view) return viewCard(turn, interaction);
  const question = interaction.type === 'question';
  const card = confirmCard({
    title: question ? '小熊需要你回答' : '小熊正在等待审批',
    detail: question ? null : [interaction.reason, interaction.toolName && `工具 ${interaction.toolName}`].filter(Boolean).join(' · '),
    question,
  });
  const form = question ? questionsForm(interaction.questions) : null;
  if (form) card.text.append(form.node);
  if (!question && interaction.detail?.text) card.text.append(element('p', 'approval-detail', interaction.detail.text));
  if (!question && interaction.detail?.code) card.text.append(element('pre', 'tool-detail', interaction.detail.code));
  const session = state.session;
  confirmButtons(card.actions, async (allow) => {
    const path = question ? 'questions' : 'approvals';
    const payload = { reqId: interaction.id };
    if (question) payload.answers = allow ? form.answers() : null;
    else payload.allow = allow;
    await api(`/sessions/${encodeURIComponent(session.id)}/${path}`, 'POST', payload);
    finishInteraction(turn, interaction, session);
  }, question || interaction.canApprove !== false);
  return card.node;
}

function previewCard(turn, detail) {
  const card = confirmCard({ title: '小熊正在等待你的确认', detail: detail || '请查看上方预览，再选择确认或取消。' });
  confirmButtons(card.actions, async (allow) => {
    if (!await sendText(allow ? '确认' : '取消，不执行')) return false;
    const owner = state.turns.includes(turn) ? turn : state.turns.find((part) => part.number === turn.number);
    if (owner) {
      owner.previewResolved = true;
      owner.dirty = true;
    }
    schedulePaint();
    return true;
  });
  return card.node;
}

const toolStates = { called: '已调用', running: '处理中', result: '已返回', completed: '已返回', failed: '失败' };

function toolStep(tool, bear) {
  const name = bear ? `${bear.name} · ${tool.name || '工具'}` : (tool.name || '工具');
  const item = element('li', '', `${name} · ${toolStates[tool.state] || '已记录'}`);
  for (const [label, value] of [['调用参数', tool.input], ['返回结果', tool.output]]) {
    if (value != null && value !== '') {
      const detail = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
      item.append(element('span', 'tool-label', label), element('pre', 'tool-detail', detail));
    }
  }
  return item;
}

function userMessage(text) {
  const msg = block('msg me');
  const quoted = quotedMessage(text);
  const action = actionMessageTitle(text);
  const bubble = block('bubble-me');
  bubble.append(element('p', '', quoted?.question ?? action ?? text));
  if (quoted || action) {
    const details = element('details', 'message-details');
    const summary = element('summary');
    summary.append(element('span', 'expand', '展开'), element('span', 'collapse', '收起'));
    summary.append(quoted ? '报告摘录' : '完整指令');
    details.append(summary, element('p', '', quoted?.excerpt ?? text));
    bubble.append(details);
  }
  msg.append(bubble);
  return msg;
}

function paintTurn(group, latest) {
  const { root: turn, turns, running, ended, status, final, finalTurn, waitingForNotification } = group;
  if (!turn.elements) makeTurn(turn);
  if (!turns.some((part) => part.dirty) && turn.latest === latest) return;
  for (const part of turns) part.dirty = false;
  turn.latest = latest;
  const items = turn.elements;
  for (const text of [...turn.users.values()].slice(items.users.childElementCount)) items.users.append(userMessage(text));
  const tools = turns.flatMap((part) => [...part.tools.values()]);
  const tasks = group.tasks.map((task) => {
    const preset = mapBear(task.presetId);
    const bear = preset && preset !== lead ? preset : (mapBear(task.label, task.description) || preset);
    return { ...task, bear };
  });
  const requests = turns.flatMap((owner) => [...owner.interactions.values()].map((request) => ({ owner, request })));
  const waiting = latest && running && !status && !tasks.length && !requests.length;
  const preview = !isArchivedConversation() && !requests.length && shouldShowTextConfirmation(group, latest);
  turn.preview = preview;
  const tail = preview ? final.match(/\r?\n\r?\n([^\n]{1,200})$/)?.[1] : null;
  const previewPrompt = tail && !/^(?:[#>|`]|[-+*]\s)/.test(tail.trim()) && hasTextConfirmation(tail) ? tail : null;
  let say = latest && waitingForNotification ? '正在等待协作小熊汇报…' : waiting ? '正在整理回复…' : '';
  if (ended && !final && !requests.length && turn.users.size && !waitingForNotification) {
    say = /cancel|abort|interrupt/i.test(turns.at(-1).reason || '') ? '已停止生成。' : '小熊没有返回最终回复。';
  }
  items.assistant.hidden = !(say || status || final || tasks.length || requests.length || tools.length);
  items.say.textContent = say;
  items.say.hidden = !say;
  items.progress.replaceChildren(...tasks.map(taskRow));
  items.progress.hidden = !tasks.length;
  if (turn.statusText !== status) {
    turn.statusText = status;
    items.status.innerHTML = renderMarkdown(status, { lead: false });
  }
  items.status.hidden = !status;
  const report = previewPrompt ? final.slice(0, -previewPrompt.length).trimEnd() : final;
  const foldedStatus = Boolean(report && status);
  const statusParent = foldedStatus ? items.process : items.assistant;
  if (items.status.parentElement !== statusParent) statusParent.insertBefore(items.status, foldedStatus ? items.steps : items.result);
  paintResult(items.result, turn, tasks, report, preview ? '执行预览' : '处理结果');
  const interactionKey = JSON.stringify([requests.map(({ request }) => request), preview, previewPrompt, finalTurn?.number]);
  if (turn.interactionKey !== interactionKey) {
    turn.interactionKey = interactionKey;
    items.interactions.replaceChildren(...requests.map(({ owner, request }) => liveCard(owner, request)),
      ...(preview ? [previewCard(finalTurn, previewPrompt)] : []));
  }
  items.process.hidden = !tools.length && !foldedStatus;
  const counts = [tasks.length && `${tasks.length} 项任务`, tools.length && `${tools.length} 个步骤`].filter(Boolean).join('，');
  items.summary.textContent = counts ? `查看过程（${counts}）` : '查看过程';
  const taskBears = new Map(tasks.map((task) => [task.id, task.bear]));
  items.steps.replaceChildren(...tools.map((tool) => toolStep(tool, taskBears.get(tool.sessionId))));
}

let frame;
function schedulePaint() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = null;
    paintConversation();
  });
}

function paintConversation() {
  if (!state.session && !state.draftChat) return;
  const keepBottom = view.chat.scrollHeight - view.chat.scrollTop - view.chat.clientHeight < 80;
  if (!state.turns.length) {
    const text = state.awaitingTurn ? '正在等待小熊回应…'
      : (state.snapshot || !state.session) ? '还没有消息，可以从一个问题开始。' : '正在加载对话…';
    const status = view.transcript.firstElementChild;
    if (status?.className !== 'chat-state') {
      const message = element('p', 'chat-state', text);
      message.setAttribute('role', 'status');
      view.transcript.replaceChildren(message);
    } else if (status.textContent !== text) status.textContent = text;
  } else if (!state.turns[0].elements) {
    const timestamp = state.turns[0].time ?? state.session.createdAt;
    const date = timestamp == null ? null : new Date(timestamp);
    const day = date && !Number.isNaN(date.valueOf())
      ? `${date.toDateString() === new Date().toDateString() ? '今天' : dayFormat.format(date)} ${timeFormat.format(date)}` : '';
    view.transcript.replaceChildren(...(day ? [element('div', 'day', day)] : []));
  }
  state.groups.forEach((group, index) => paintTurn(group, index === state.groups.length - 1));
  paintStuckCard();
  if (keepBottom) view.chat.scrollTop = view.chat.scrollHeight;
}

view.chat.addEventListener('scroll', () => {
  if (view.chat.hidden) return;
  const threshold = view.masthead.classList.contains('compact') ? 8 : 96;
  view.masthead.classList.toggle('compact', view.chat.scrollTop > threshold);
}, { passive: true });

view.newButton.addEventListener('click', () => {
  openNewConversation();
  view.message.focus();
});
view.removeQuote.addEventListener('click', () => {
  state.draftChat.report = '';
  paintQuote();
  view.message.focus({ preventScroll: true });
});
view.stop.addEventListener('click', () => void cancelTurn());
view.composer.addEventListener('submit', (event) => {
  event.preventDefault();
  void sendText(view.message.value.trim(), { draft: true });
});
view.message.addEventListener('input', fitInput);
view.message.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
  event.preventDefault();
  view.composer.requestSubmit();
});
window.addEventListener('hashchange', () => void followRoute());
setInterval(() => {
  if (waitingForTurn()) schedulePaint();
}, 5000);
screen();
void listSessions();
void loadBots();
void loadMetrics();
void followRoute();
