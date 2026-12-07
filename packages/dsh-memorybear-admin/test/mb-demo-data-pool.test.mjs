import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, access, mkdtemp, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { normalizeFacts, factFingerprint, loadPool, validatePool, drawPersonas } from '../skills/admin/mb-demo-data/scripts/draw.mjs';
const base = new URL('../skills/admin/mb-demo-data/', import.meta.url);
const pool = await loadPool(new URL('personas/pool.v1.json', base));
const empty = () => ({ schema: 'mb-demo-draw-state', pool_version: pool.version, draws: [] });
const draw = (options = {}) => drawPersonas({ pool, state: empty(), rng: () => 0, ...options });
test('池校验、数量、来源、分布、指定人设及属性唯一', () => {
  assert.equal(validatePool(pool), true);
  assert.equal(pool.personas.length, 21);
  const legacy = pool.personas.filter(p => p.origin === 'legacy-scenario');
  assert.equal(legacy.length, 8);
  assert.deepEqual(legacy.map(p => p.nickname).sort(), ['栗子云','砂糖帆','月饼船','桃核星','银杏团','枫糖匣','风铃雀','小墨团'].sort());
  const fresh = pool.personas.filter(p => p.origin === 'pool-v1');
  assert.equal(fresh.length, 13);
  for (const [scene, count] of Object.entries({ eldercare: 5, 'ecommerce-aftersales': 3, 'k12-tutoring': 3, 'community-public-service': 2 })) assert.equal(fresh.filter(p => p.scenario === scene).length, count);
  for (const key of ['region','occupation','family','hobby','nickname']) {
    assert.equal(new Set(fresh.map(p => p[key])).size, 13);
    const old = new Set(legacy.map(p => p[key]).filter(v => v !== null));
    assert.ok(fresh.every(p => !old.has(p[key])));
  }
  for (const [nick, city, job, hobby] of [['榕树棋','泉州','退休公交调度员','象棋'],['雪松邮','哈尔滨','退休邮政分拣员','集邮'],['海盐陶','青岛','退休检验员','陶艺'],['星轨豆','成都','初一学生','天文']]) {
    const p = fresh.find(p => p.nickname === nick);
    assert.deepEqual([p.region,p.occupation,p.hobby], [city,job,hobby]);
  }
});
test('legacy 问题文本和关键词均来自 legacy_source 原文', async () => {
  const compact = text => text.replace(/\s/gu, '');
  for (const p of pool.personas.filter(p => p.origin === 'legacy-scenario')) {
    const source = compact(await readFile(new URL(p.legacy_source, base), 'utf8'));
    for (const q of p.questions) {
      assert.ok(source.includes(compact(q.question)), `${p.id}: 原文缺少问题：${q.question}`);
      for (const keyword of q.keywords) assert.ok(source.includes(compact(keyword)), `${p.id}: 原文缺少关键词：${keyword}`);
    }
  }
  assert.equal(pool.personas.find(p => p.nickname === '砂糖帆').questions.length, 3);
});
test('新人设的事实及用户话语逐句不跨人设重复', () => {
  for (const field of ['facts', 'user_quote']) {
    const owners = new Map();
    for (const p of pool.personas.filter(p => p.origin === 'pool-v1')) {
      const texts = field === 'facts' ? p.facts : p.timeline.map(t => t.user_quote);
      for (const text of texts) {
        for (const sentence of text.split(/[。！？]/u).map(s => s.trim()).filter(Boolean)) {
          assert.ok(!owners.has(sentence) || owners.get(sentence) === p.id,
            `${p.id}: ${field} 与 ${owners.get(sentence)} 重复：${sentence}`);
          owners.set(sentence, p.id);
        }
      }
    }
  }
});
test('新人设的短关键词均可在自身时间线中找到原文依据', () => {
  for (const p of pool.personas.filter(p => p.origin === 'pool-v1')) {
    const texts = p.timeline.flatMap(t => [t.user_quote, t.summary]);
    for (const q of p.questions) {
      for (const keyword of q.keywords) {
        const length = Array.from(keyword).length;
        assert.ok(length >= 2 && length <= 8, `${p.id}: 关键词须为 2–8 字：${keyword}`);
        assert.ok(texts.some(text => text.includes(keyword)), `${p.id}: 时间线缺少关键词：${keyword}`);
      }
    }
  }
});
test('新人设助手昵称互异，且避开旧助手及全部用户昵称', () => {
  const fresh = pool.personas.filter(p => p.origin === 'pool-v1');
  assert.equal(new Set(fresh.map(p => p.assistant_nickname)).size, fresh.length);
  const reserved = new Set([
    ...pool.personas.map(p => p.nickname),
    ...pool.personas.filter(p => p.origin === 'legacy-scenario').map(p => p.assistant_nickname),
  ]);
  for (const p of fresh) assert.ok(!reserved.has(p.assistant_nickname), `${p.id}: 助手昵称冲突`);
});
test('社区场景文档包含荞麦云全部事实和召回关键词，并与时间线一致', async () => {
  const source = await readFile(new URL('scenarios/community-public-service.md', base), 'utf8');
  const p = pool.personas.find(p => p.nickname === '荞麦云');
  for (const fact of p.facts) assert.ok(source.includes(fact), `社区场景缺少事实：${fact}`);
  for (const q of p.questions) {
    assert.ok(source.includes(q.question), `社区场景缺少问题：${q.question}`);
    for (const keyword of q.keywords) assert.ok(source.includes(keyword), `社区场景缺少关键词：${keyword}`);
  }
  for (const t of p.timeline) {
    assert.ok(source.includes(`D+${t.day} ${t.summary}。「${t.user_quote}」`), `社区场景时间线不一致：D+${t.day}`);
  }
  assert.ok(source.includes(p.assistant_nickname));
  assert.ok(source.includes(p.emotion_arc));
  assert.ok(source.includes('风石鼓') && source.includes('personas/pool.v1.json'));
});
test('按来源校验问题数量', () => {
  for (const origin of ['legacy-scenario', 'pool-v1']) {
    for (const count of [2, 3, 4, 5, 6, 7]) {
      const candidate = structuredClone(pool);
      const p = candidate.personas.find(p => p.origin === origin);
      p.questions = Array.from({ length: count }, () => p.questions[0]);
      if (origin === 'legacy-scenario' ? count >= 3 && count <= 6 : count === 4) {
        assert.equal(validatePool(candidate), true);
      } else {
        assert.throws(() => validatePool(candidate), /questions 无效/);
      }
    }
  }
});
test('规范化、指纹一致唯一及错误字段校验', () => {
  assert.equal(normalizeFacts([' Ａ B ', 'b\n c']), 'AB\nbc');
  assert.equal(normalizeFacts(['\u{10000}','\uE000']), '\uE000\n\u{10000}');
  assert.equal(new Set(pool.personas.map(p => p.fingerprint)).size, 21);
  for (const p of pool.personas) assert.equal(p.fingerprint, factFingerprint(p.facts));
  for (const field of ['version','family','timeline','questions']) {
    const bad = structuredClone(pool); delete bad.personas[0][field]; assert.throws(() => validatePool(bad));
  }
  const bad = structuredClone(pool); bad.personas[0].fingerprint = 'bad'; assert.throws(() => validatePool(bad));
});
test('连续抽取不放回、部分返回、用尽提示、数量限制', () => {
  let state = empty(); const all = [];
  for (let i = 0; i < 5; i++) {
    const result = draw({ state, count: 5 }); state = result.state; all.push(...result.personas);
    if (i === 4) { assert.equal(result.personas.length, 1); assert.match(result.message, /剩余 1 套可用.*请求 5 套/); }
  }
  assert.equal(all.length, 21); assert.equal(new Set(all.map(p => p.id)).size, 21);
  assert.equal(new Set(all.map(p => p.fingerprint)).size, 21);
  const result = draw({ state }); assert.equal(result.personas.length, 0); assert.equal(result.exhausted, true);
  assert.match(result.message, /不承诺无限不重复/);
  assert.throws(() => draw({ count: 6 }));
});
test('场景过滤和 state 与同次抽取内的指纹去重', () => {
  const p = pool.personas[0]; const state = empty();
  state.draws.push({ id: 'another-id', fingerprint: p.fingerprint, scenario: p.scenario, drawn_at: new Date().toISOString() });
  assert.equal(draw({ state, scenario: p.scenario }).personas.length, 0);
  assert.equal(draw({ pool: { ...pool, personas: [p, { ...p, id: 'duplicate' }] }, count: 2 }).personas.length, 1);
  const filtered = draw({ scenario: 'community-public-service', count: 5 });
  assert.equal(filtered.personas.length, 2); assert.ok(filtered.personas.every(p => p.scenario === 'community-public-service'));
});
test('八个场景文件及 SKILL 表格', async () => {
  const skill = await readFile(new URL('SKILL.md', base), 'utf8');
  for (const scene of ['medical-followup','ecommerce-aftersales','companion','k12-tutoring','finance-advisor','eldercare','hotel-concierge','community-public-service']) {
    await access(new URL(`scenarios/${scene}.md`, base)); assert.ok(skill.includes(`| ${scene} |`));
  }
});
test('SKILL 说明串行抽取及退出码契约', async () => {
  const skill = await readFile(new URL('SKILL.md', base), 'utf8');
  assert.match(skill, /串行/);
  assert.match(skill, /退出码：0 = 抽到全部或部分人设/);
  assert.match(skill, /2 = 完全没有可用人设/);
  assert.match(skill, /1 = 参数或读取错误/);
  assert.match(skill, /不要只凭退出码判断人数是否足够/);
});
test('CLI dry-run、部分满足退出码、写记录、用尽退出码、列表与确认重置', async () => {
  const dir = await mkdtemp(join(fileURLToPath(new URL('../../../', import.meta.url)), '.mb-demo-test-')); const state = join(dir, 'nested', 'state.json');
  const script = fileURLToPath(new URL('scripts/draw.mjs', base));
  const run = (...args) => {
    const result = spawnSync(process.execPath, [script, '--state', state, ...args], { cwd: dir, encoding: 'utf8' });
    assert.equal(result.error, undefined); return { status: result.status, json: JSON.parse(result.stdout) };
  };
  try {
    assert.equal(run('--dry-run').status, 0); await assert.rejects(access(state), { code: 'ENOENT' });
    const partial = run('--scenario','community-public-service','--count','5');
    assert.equal(partial.status, 0);
    assert.equal(partial.json.personas.length, 2);
    assert.equal(partial.json.exhausted, true);
    assert.match(partial.json.message, /剩余 2 套可用.*请求 5 套/);
    const before = await readFile(state, 'utf8'); assert.equal(JSON.parse(before).draws.length, 2);
    const exhausted = run('--scenario','community-public-service'); assert.equal(exhausted.status, 2); assert.match(exhausted.json.message, /不承诺无限不重复/);
    assert.equal(run('--list').json.personas.length, 21);
    assert.equal(run('--reset').status, 1);
    assert.equal(run('--reset','--confirm','--dry-run').status, 0); assert.equal(await readFile(state, 'utf8'), before);
    assert.equal(run('--reset','--confirm').status, 0); assert.equal(JSON.parse(await readFile(state, 'utf8')).draws.length, 0);
    const denied = spawnSync(process.execPath, [script,'--state',fileURLToPath(new URL('bad-state.json', base)),'--dry-run'], { encoding: 'utf8' });
    assert.equal(denied.status, 1); assert.match(JSON.parse(denied.stdout).error, /插件安装目录/);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
