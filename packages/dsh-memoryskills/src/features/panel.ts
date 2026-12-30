/**
 * Read-only memory panel and write-quota data:
 * `GET /api/memoryskills/insights` on dsh's shared API channel.
 *
 * Optional `connection` (web/desktop hosts only; headless has none). The API
 * key stays on the Host and never reaches the browser.
 *
 * @module dsh-memoryskills/features/panel
 */
import { INSIGHTS_PATH, NAME } from '../constants.js';
import type { ConfigSnapshot } from '../config.js';
import { API_PATHS, pendingPersonalityEntryPath, personalityEntryPath } from '../services/api.js';
import type { PortalClient } from '../services/portal-client.js';
import { errorText, type PluginContext } from '@redbearai/dsh-memory-core';

export interface PanelDeps {
    ctx: PluginContext;
    getConfig(): ConfigSnapshot;
    client: PortalClient;
    resolveKey(cfg: ConfigSnapshot): Promise<string | undefined>;
}

type Part<T> = { ok: true; data: T } | { ok: false; error: string };
const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

async function part<T>(promise: Promise<T>): Promise<Part<T>> {
    try {
        return { ok: true, data: await promise };
    } catch (error) {
        return { ok: false, error: errorText(error) };
    }
}

function intParam(params: URLSearchParams, name: string, fallback: number, max = 100): number {
    const value = Number(params.get(name));
    return Number.isInteger(value) && value >= 1 && value <= max ? value : fallback;
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
    return value !== null && (allowed as readonly string[]).includes(value) ? value as T : fallback;
}

function isTimeZone(value: string): boolean {
    if (!value || value.length > 64) return false;
    try {
        new Intl.DateTimeFormat('en', { timeZone: value });
        return true;
    } catch {
        return false;
    }
}

/** Register the read-only panel / quota route while `connection` is present. */
export function installPanel({ ctx, getConfig, client, resolveKey }: PanelDeps): void {
    ctx.inject(['connection'], (connectionCtx) => {
        connectionCtx.effect(() => connectionCtx.connection.fetch.register({
            path: INSIGHTS_PATH,
            methods: ['GET'],
            requestBody: 'buffered',
            fetch: async (request: Request): Promise<Response> => {
                const cfg = getConfig();
                const params = new URL(request.url).searchParams;
                const section = params.get('section') ?? 'overview';
                const json = (status: number, body: Record<string, unknown>): Response => new Response(JSON.stringify(body), {
                    status,
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
                });
                if (section !== 'quota' && !cfg.panel) return json(404, { error: 'panel disabled' });
                if (!String(cfg.portalURL ?? '').trim()) return json(200, { configured: false, missing: ['portalURL'] });
                const key = await resolveKey(cfg);
                if (!key) return json(200, { configured: false, missing: ['apiKeyEnv'] });

                const lang = oneOf(params.get('lang'), ['zh', 'en'] as const, oneOf(cfg.language, ['zh', 'en'] as const, 'zh'));
                const langHeader = { 'X-Language-Type': lang };
                const timeoutMs = cfg.panelTimeoutMs;
                const get = <T = unknown>(path: string, options?: Parameters<PortalClient['getData']>[3]): Promise<T> =>
                    client.getData<T>(cfg, key, path, options);

                try {
                    switch (section) {
                        case 'quota': {
                            const quota = await get(API_PATHS.quota, { timeoutMs });
                            return json(200, { configured: true, section, quota });
                        }
                        case 'overview': {
                            const [profile, summary, insight, interests] = await Promise.all([
                                part(get(API_PATHS.profile, { headers: langHeader, timeoutMs })),
                                part(get(API_PATHS.userSummary, { headers: langHeader, timeoutMs })),
                                part(get(API_PATHS.memoryInsight, { timeoutMs })),
                                part(get(API_PATHS.interestDistribution, { query: { limit: 5 }, headers: langHeader, timeoutMs })),
                            ]);
                            return json(200, { configured: true, section, profile, summary, insight, interests });
                        }
                        case 'short': {
                            const scope = oneOf(params.get('scope'), ['current', 'ended'] as const, 'current');
                            const dateType = oneOf(params.get('date_type'), ['all', 'dated', 'undated'] as const, 'all');
                            const page = intParam(params, 'page', 1, Number.MAX_SAFE_INTEGER);
                            const pagesize = intParam(params, 'pagesize', 20, 100);
                            const [shortTerm, memos] = await Promise.all([
                                part(get(API_PATHS.shortTerm, { headers: langHeader, timeoutMs })),
                                part(get(API_PATHS.memos, {
                                    query: { scope, date_type: dateType, page, pagesize },
                                    headers: langHeader,
                                    timeoutMs,
                                })),
                            ]);
                            return json(200, { configured: true, section, scope, dateType, shortTerm, memos });
                        }
                        case 'work': {
                            const page = intParam(params, 'page', 1, Number.MAX_SAFE_INTEGER);
                            const pagesize = intParam(params, 'pagesize', 20, 100);
                            const [sources, conversations] = await Promise.all([
                                part(get(API_PATHS.workSources, { headers: langHeader, timeoutMs })),
                                part(get(API_PATHS.workConversations, { query: { page, pagesize }, headers: langHeader, timeoutMs })),
                            ]);
                            return json(200, { configured: true, section, sources, conversations });
                        }
                        case 'work-messages': {
                            const conversationId = params.get('conversation_id');
                            if (!conversationId) return json(400, { error: 'missing conversation_id' });
                            const query: Record<string, string | number | boolean | undefined> = {
                                conversation_id: conversationId,
                                conversation_page: params.has('conversation_page') ? intParam(params, 'conversation_page', 1, Number.MAX_SAFE_INTEGER) : undefined,
                                conversation_pagesize: params.has('conversation_pagesize') ? intParam(params, 'conversation_pagesize', 20, 100) : undefined,
                                keyword: params.get('keyword') ?? undefined,
                                start_date: params.get('start_date') ?? undefined,
                                end_date: params.get('end_date') ?? undefined,
                            };
                            if (params.has('page') || params.has('pagesize')) {
                                query.page = intParam(params, 'page', 1, Number.MAX_SAFE_INTEGER);
                                query.pagesize = intParam(params, 'pagesize', 20, 100);
                            }
                            const messages = await get(API_PATHS.workMessages, { query, headers: langHeader, timeoutMs });
                            return json(200, { configured: true, section, messages });
                        }
                        case 'work-detail': {
                            const conversationId = params.get('conversation_id');
                            if (!conversationId) return json(400, { error: 'missing conversation_id' });
                            const detail = await get(API_PATHS.workDetail, {
                                query: {
                                    conversation_id: conversationId,
                                    conversation_page: params.has('conversation_page') ? intParam(params, 'conversation_page', 1, Number.MAX_SAFE_INTEGER) : undefined,
                                    conversation_pagesize: params.has('conversation_pagesize') ? intParam(params, 'conversation_pagesize', 20, 100) : undefined,
                                },
                                headers: langHeader,
                                timeoutMs: Math.max(timeoutMs, 120_000),
                            });
                            return json(200, { configured: true, section, detail });
                        }
                        case 'personality': {
                            const [personality, pending] = await Promise.all([
                                part(get(API_PATHS.personality, { headers: langHeader, timeoutMs })),
                                part(get(API_PATHS.pendingPersonality, { headers: langHeader, timeoutMs })),
                            ]);
                            return json(200, { configured: true, section, personality, pending });
                        }
                        case 'personality-entry': {
                            const entryId = params.get('entry_id') ?? '';
                            if (!UUID_PATTERN.test(entryId)) return json(400, { error: 'invalid entry_id' });
                            const entry = await part(get(personalityEntryPath(entryId), { headers: langHeader, timeoutMs }));
                            return json(200, { configured: true, section, entry });
                        }
                        case 'personality-pending-entry': {
                            const entryId = params.get('entry_id') ?? '';
                            const batchId = params.get('batch_id') ?? '';
                            if (!UUID_PATTERN.test(entryId)) return json(400, { error: 'invalid entry_id' });
                            if (!batchId || batchId.length > 128) return json(400, { error: 'invalid batch_id' });
                            const entry = await part(get(pendingPersonalityEntryPath(entryId), {
                                query: { batch_id: batchId },
                                headers: langHeader,
                                timeoutMs,
                            }));
                            return json(200, { configured: true, section, entry });
                        }
                        case 'permanent': {
                            const page = intParam(params, 'page', 1, Number.MAX_SAFE_INTEGER);
                            const pagesize = intParam(params, 'pagesize', 20, 100);
                            const permanent = await get(API_PATHS.permanentMemories, {
                                query: { page, pagesize },
                                headers: langHeader,
                                timeoutMs,
                            });
                            return json(200, { configured: true, section, permanent });
                        }
                        case 'activity': {
                            const tzParam = params.get('tz') ?? '';
                            const timeZone = isTimeZone(tzParam) ? tzParam : 'UTC';
                            const page = intParam(params, 'page', 1, Number.MAX_SAFE_INTEGER);
                            const pagesize = intParam(params, 'pagesize', 20, 100);
                            const activity = await get(API_PATHS.activityAll, {
                                query: {
                                    page,
                                    pagesize,
                                    include_engines: params.get('include_engines') !== 'false',
                                },
                                headers: { ...langHeader, 'X-Timezone': timeZone },
                                timeoutMs,
                            });
                            return json(200, { configured: true, section, activity });
                        }
                        default:
                            return json(400, { error: `unknown section: ${section}` });
                    }
                } catch (error) {
                    ctx.logger.warn(`[${NAME}] panel ${section} failed: ${errorText(error)}`);
                    return json(502, { error: errorText(error) });
                }
            },
        }), `${NAME}: insights route`);
    });
}
