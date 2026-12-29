/**
 * Write actions for the memory panel:
 * `POST /api/memoryskills/actions` proxies whitelisted mutations to Portal.
 *
 * @module dsh-memoryskills/features/actions
 */
import { ACTIONS_PATH, NAME } from '../constants.js';
import type { ConfigSnapshot } from '../config.js';
import { API_PATHS } from '../services/api.js';
import { PortalHttpError, type PortalClient } from '../services/portal-client.js';
import { errorText, type PluginContext } from '@redbearai/dsh-memory-core';

export interface ActionDeps {
    ctx: PluginContext;
    getConfig(): ConfigSnapshot;
    client: PortalClient;
    resolveKey(cfg: ConfigSnapshot): Promise<string | undefined>;
}

const UUID_PATTERN = /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;
const NODE_PATTERN = /^[a-zA-Z0-9:_-]+$/;

interface ActionRequest {
    action?: unknown;
    entry_id?: unknown;
    batch_id?: unknown;
    ai_interaction_rule?: unknown;
    applicable_scope?: unknown;
    node_id?: unknown;
}

function text(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Register the write-actions route while `connection` is present. */
export function installActions({ ctx, getConfig, client, resolveKey }: ActionDeps): void {
    ctx.inject(['connection'], (connectionCtx) => {
        connectionCtx.effect(() => connectionCtx.connection.fetch.register({
            path: ACTIONS_PATH,
            methods: ['POST'],
            requestBody: 'buffered',
            fetch: async (request: Request): Promise<Response> => {
                const cfg = getConfig();
                const json = (status: number, body: Record<string, unknown>): Response => new Response(JSON.stringify(body), {
                    status,
                    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
                });
                if (!cfg.panel) return json(404, { ok: false, error: 'panel disabled' });
                if (!String(cfg.portalURL ?? '').trim()) return json(400, { ok: false, error: 'portalURL is not configured' });
                const key = await resolveKey(cfg);
                if (!key) return json(400, { ok: false, error: 'apiKeyEnv is not configured' });

                const body = await request.json().catch(() => undefined) as ActionRequest | undefined;
                if (!body || typeof body !== 'object') return json(400, { ok: false, error: 'request body must be a JSON object' });
                const action = text(body.action);
                if (!action) return json(400, { ok: false, error: 'missing action' });

                let method: 'POST' | 'PATCH' | 'DELETE';
                let path: string;
                let payload: unknown;
                switch (action) {
                    case 'personality-confirm': {
                        const entryId = text(body.entry_id);
                        const rule = text(body.ai_interaction_rule);
                        const scope = text(body.applicable_scope);
                        if (!entryId || !UUID_PATTERN.test(entryId)) return json(400, { ok: false, error: 'invalid entry_id' });
                        if (!rule || !scope) return json(400, { ok: false, error: 'ai_interaction_rule and applicable_scope are required' });
                        method = 'POST';
                        path = `${API_PATHS.personality}/pending/entries/${entryId}/confirm`;
                        payload = { ai_interaction_rule: rule, applicable_scope: scope };
                        break;
                    }
                    case 'personality-reject': {
                        const entryId = text(body.entry_id);
                        const batchId = text(body.batch_id);
                        if (!entryId || !UUID_PATTERN.test(entryId)) return json(400, { ok: false, error: 'invalid entry_id' });
                        if (!batchId) return json(400, { ok: false, error: 'batch_id is required' });
                        method = 'POST';
                        path = `${API_PATHS.personality}/pending/entries/${entryId}/reject`;
                        payload = { batch_id: batchId };
                        break;
                    }
                    case 'personality-update': {
                        const entryId = text(body.entry_id);
                        if (!entryId || !UUID_PATTERN.test(entryId)) return json(400, { ok: false, error: 'invalid entry_id' });
                        const rule = text(body.ai_interaction_rule);
                        const scope = text(body.applicable_scope);
                        if (!rule && !scope) return json(400, { ok: false, error: 'at least one personality field is required' });
                        method = 'POST';
                        path = `${API_PATHS.personality}/entries/${entryId}`;
                        payload = {
                            ...(rule ? { ai_interaction_rule: rule } : {}),
                            ...(scope ? { applicable_scope: scope } : {}),
                        };
                        break;
                    }
                    case 'personality-delete': {
                        const entryId = text(body.entry_id);
                        if (!entryId || !UUID_PATTERN.test(entryId)) return json(400, { ok: false, error: 'invalid entry_id' });
                        method = 'DELETE';
                        path = `${API_PATHS.personality}/entries/${entryId}`;
                        payload = undefined;
                        break;
                    }
                    case 'personality-restore': {
                        const entryId = text(body.entry_id);
                        if (!entryId || !UUID_PATTERN.test(entryId)) return json(400, { ok: false, error: 'invalid entry_id' });
                        method = 'POST';
                        path = `${API_PATHS.personality}/entries/${entryId}/restore`;
                        payload = undefined;
                        break;
                    }
                    case 'permanent-unmark': {
                        const nodeId = text(body.node_id);
                        if (!nodeId || !NODE_PATTERN.test(nodeId)) return json(400, { ok: false, error: 'invalid node_id' });
                        method = 'PATCH';
                        path = `${API_PATHS.permanentMemories}/${nodeId}`;
                        payload = undefined;
                        break;
                    }
                    default:
                        return json(400, { ok: false, error: `unknown action: ${action}` });
                }

                try {
                    const data = await client.mutateData(
                        cfg,
                        key,
                        method,
                        path,
                        payload,
                        { headers: { 'X-Language-Type': cfg.language }, timeoutMs: cfg.panelTimeoutMs },
                    );
                    return json(200, { ok: true, data });
                } catch (error) {
                    const status = error instanceof PortalHttpError && error.status >= 400 && error.status < 600 ? error.status : 502;
                    ctx.logger.warn(`[${NAME}] action ${action} failed: ${errorText(error)}`);
                    return json(status, { ok: false, error: errorText(error) });
                }
            },
        }), `${NAME}: actions route`);
    });
}
