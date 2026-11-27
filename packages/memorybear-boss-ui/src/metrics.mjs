const LEGACY_TITLE = '记忆熊老板版 · 首页指标';
const SUCCESS_MS = 60_000;
const FAILURE_MS = 30_000;
const COUNT_FIELDS = ['knowledgeBases', 'documents', 'memories', 'users'];
const SHORT_REASON = /^[\p{Script=Han}，。；：、（）！？ ]{1,60}$/u;
const EMPTY = Object.freeze({
  knowledgeBases: null,
  documents: null,
  memories: null,
  users: null,
  serviceAvailable: null,
  updatedAt: null,
  errors: Object.freeze({}),
  error: null,
});
const READ_FAILED = '空间概况读取失败';

async function fetchMetrics(adapter) {
  let result;
  try {
    result = await adapter.getMemoryBearMetrics();
  } catch {
    return { ...EMPTY, error: READ_FAILED };
  }
  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    return { ...EMPTY, error: READ_FAILED };
  }

  const fields = Object.fromEntries(COUNT_FIELDS.map(field => [
    field,
    Number.isSafeInteger(result[field]) && result[field] >= 0 ? result[field] : null,
  ]));
  fields.serviceAvailable = typeof result.serviceAvailable === 'boolean' ? result.serviceAvailable : null;

  const errors = {};
  for (const [field, value] of Object.entries(fields)) {
    if (value !== null && value !== false) continue;
    const detail = result.errors?.[field];
    const reason = typeof detail === 'string' ? detail.trim() : '';
    const fallback = field === 'serviceAvailable' ? '服务连接检查失败' : '该指标未读到';
    errors[field] = SHORT_REASON.test(reason) ? reason : fallback;
  }
  return {
    ...fields,
    updatedAt: new Date(Date.now()).toISOString(),
    errors,
    error: Object.values(fields).every(value => value === null) ? READ_FAILED : null,
  };
}

export function createMetrics(adapter) {
  let value = EMPTY;
  let expiresAt = 0;
  let pending;

  const snapshot = () => ({ ...value, loading: Boolean(pending) });

  function refresh({ force = false } = {}) {
    if (pending) return pending;
    if (!force && Date.now() < expiresAt) return Promise.resolve(snapshot());

    const request = fetchMetrics(adapter).then(next => {
      if (pending !== request) return refresh();
      value = next;
      const complete = !next.error && Object.keys(next.errors).length === 0;
      expiresAt = Date.now() + (complete ? SUCCESS_MS : FAILURE_MS);
      pending = undefined;
      return snapshot();
    });
    pending = request;
    return request;
  }

  return {
    read() {
      void refresh();
      return snapshot();
    },
    refresh,
    waitForIdle: () => pending,
    invalidate() {
      value = EMPTY;
      expiresAt = 0;
      pending = undefined;
    },
    isPrivate(session) {
      return session.title === LEGACY_TITLE;
    },
  };
}
