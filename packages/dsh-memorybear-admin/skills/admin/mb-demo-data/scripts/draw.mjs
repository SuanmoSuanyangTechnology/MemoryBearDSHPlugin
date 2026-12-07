import { createHash, randomInt } from 'node:crypto';
import { readFile, writeFile, mkdir, realpath } from 'node:fs/promises';
import { resolve, dirname, relative, isAbsolute, parse } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

// Compare code points rather than UTF-16 code units (including supplementary characters).
const codePointCompare = (a, b) => {
  const x = Array.from(a, c => c.codePointAt(0));
  const y = Array.from(b, c => c.codePointAt(0));
  for (let i = 0; i < Math.min(x.length, y.length); i++) {
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return x.length - y.length;
};
export function normalizeFacts(facts) {
  if (!Array.isArray(facts) || !facts.every(f => typeof f === 'string')) throw new TypeError('facts 必须是字符串数组');
  return facts.map(f => f.trim().normalize('NFKC').replace(/[\s\p{White_Space}]/gu, '')).sort(codePointCompare).join('\n');
}
export function factFingerprint(facts) {
  return `sha256:${createHash('sha256').update(normalizeFacts(facts)).digest('hex')}`;
}
const nonempty = x => typeof x === 'string' && x.trim().length > 0;
function requireValue(condition, message) {
  if (!condition) throw new Error(message);
}
export function validatePool(pool) {
  requireValue(pool?.schema === 'mb-demo-persona-pool' && nonempty(pool.version) && Array.isArray(pool.personas), '模板池 schema、version 或 personas 无效');
  const ids = new Set(), fingerprints = new Set();
  for (const p of pool.personas) {
    requireValue(p && typeof p === 'object', '人设必须是对象');
    for (const key of ['id', 'version', 'scenario', 'scene_segment', 'nickname', 'assistant_nickname', 'emotion_arc', 'fingerprint']) {
      requireValue(nonempty(p[key]), `人设缺少有效字段：${key}`);
    }
    requireValue(['legacy-scenario', 'pool-v1'].includes(p.origin), `${p.id}: origin 无效`);
    for (const key of ['age_band', 'region', 'family', 'occupation', 'hobby']) {
      requireValue(nonempty(p[key]) || (p.origin === 'legacy-scenario' && p[key] === null), `${p.id}: ${key} 无效`);
    }
    if (p.origin === 'legacy-scenario') requireValue(p.legacy_source === `scenarios/${p.scenario}.md`, `${p.id}: legacy_source 无效`);
    requireValue(Array.isArray(p.facts) && p.facts.length >= 3 && p.facts.length <= 6 && p.facts.every(nonempty), `${p.id}: facts 无效`);
    requireValue(Array.isArray(p.timeline) && p.timeline.length === 6 && p.timeline.every((t, i) => t && Number.isInteger(t.day) && (i === 0 ? t.day === 0 : t.day > p.timeline[i - 1].day) && nonempty(t.summary) && nonempty(t.user_quote)), `${p.id}: timeline 无效`);
    requireValue(Array.isArray(p.questions) && (p.origin === 'legacy-scenario' ? p.questions.length >= 3 && p.questions.length <= 6 : p.questions.length === 4) && p.questions.every(q => q && nonempty(q.question) && Array.isArray(q.keywords) && q.keywords.length > 0 && q.keywords.every(nonempty)), `${p.id}: questions 无效`);
    requireValue(!ids.has(p.id), `重复 id：${p.id}`);
    requireValue(p.fingerprint === factFingerprint(p.facts), `${p.id}: fingerprint 与 facts 不一致`);
    requireValue(!fingerprints.has(p.fingerprint), `${p.id}: 重复 fingerprint`);
    ids.add(p.id); fingerprints.add(p.fingerprint);
  }
  return true;
}
export async function loadPool(path) {
  const pool = JSON.parse(await readFile(path, 'utf8'));
  validatePool(pool);
  return pool;
}
function validateState(state) {
  requireValue(state?.schema === 'mb-demo-draw-state' && nonempty(state.pool_version) && Array.isArray(state.draws), '抽取记录格式无效');
  for (const d of state.draws) requireValue(d && ['id', 'fingerprint', 'scenario', 'drawn_at'].every(k => nonempty(d[k])), '抽取记录条目无效');
}
export function drawPersonas({ pool, state, count = 1, scenario, rng = () => randomInt(0x100000000) / 0x100000000 }) {
  requireValue(Number.isInteger(count) && count >= 1 && count <= 5, 'count 必须是 1–5 的整数');
  validateState(state);
  const ids = new Set(state.draws.map(d => d.id));
  const fingerprints = new Set(state.draws.map(d => d.fingerprint));
  const candidates = pool.personas.filter(p => (!scenario || p.scenario === scenario) && !ids.has(p.id) && !fingerprints.has(p.fingerprint));
  const available = new Set(candidates.map(p => p.fingerprint)).size;
  const personas = [];
  while (candidates.length && personas.length < count) {
    const random = rng();
    requireValue(Number.isFinite(random) && random >= 0 && random < 1, 'rng 必须返回 [0, 1) 内的数字');
    const index = Math.floor(random * candidates.length);
    const [p] = candidates.splice(index, 1);
    personas.push(p);
    for (let i = candidates.length - 1; i >= 0; i--) {
      if (candidates[i].id === p.id || candidates[i].fingerprint === p.fingerprint) candidates.splice(i, 1);
    }
  }
  const exhausted = personas.length < count;
  return {
    personas, available, exhausted,
    message: exhausted ? `该场景模板池已用尽：剩余 ${available} 套可用，本次请求 ${count} 套。请扩充模板池（新增人设并升级版本号）或在确认后重置抽取记录。模板池容量有限，不承诺无限不重复。` : null,
    state: { schema: 'mb-demo-draw-state', pool_version: pool.version, draws: [...state.draws, ...personas.map(p => ({ id: p.id, fingerprint: p.fingerprint, scenario: p.scenario, drawn_at: new Date().toISOString() }))] },
  };
}
// Resolve existing ancestors as well, so a symlink cannot put state inside the plugin.
async function canonicalPath(path) {
  try { return await realpath(path); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (path === parse(path).root) throw error;
    return resolve(await canonicalPath(dirname(path)), relative(dirname(path), path));
  }
}
async function cli() {
  const { values } = parseArgs({ options: { state: { type: 'string' }, pool: { type: 'string' }, scenario: { type: 'string' }, count: { type: 'string' }, 'dry-run': { type: 'boolean' }, reset: { type: 'boolean' }, confirm: { type: 'boolean' }, list: { type: 'boolean' } } });
  requireValue(nonempty(values.state), '--state 必填，请使用工作目录下的记录文件');
  requireValue(!values.reset || values.confirm, '--reset 需要同时带 --confirm');
  const statePath = await canonicalPath(resolve(values.state));
  const pluginRoot = await realpath(fileURLToPath(new URL('../../../../', import.meta.url)));
  const within = relative(pluginRoot, statePath);
  requireValue(within.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(within), 'state 不能写到插件安装目录');
  const pool = await loadPool(values.pool ?? new URL('../personas/pool.v1.json', import.meta.url));
  let state = { schema: 'mb-demo-draw-state', pool_version: pool.version, draws: [] };
  if (!values.reset) {
    try { state = JSON.parse(await readFile(statePath, 'utf8')); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  validateState(state);
  let result;
  if (values.reset) result = { message: '抽取记录已重置', state };
  else if (values.list) result = { personas: pool.personas.filter(p => !values.scenario || p.scenario === values.scenario), state };
  else result = drawPersonas({ pool, state, count: values.count === undefined ? 1 : Number(values.count), scenario: values.scenario });
  if (!values['dry-run'] && (!values.list || values.reset)) {
    await mkdir(dirname(statePath), { recursive: true });
    await writeFile(statePath, `${JSON.stringify(result.state, null, 2)}\n`);
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  if (result.personas?.length === 0 && result.exhausted) process.exitCode = 2;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  cli().catch(error => {
    process.stdout.write(`${JSON.stringify({ error: error.message })}\n`);
    process.exitCode = 1;
  });
}
