/**
 * Memory tools: `memory_search`, `memory_short_term` and `memory_work`,
 * kept in sync with volatile settings.
 *
 * @module dsh-memoryskills/features/tools
 */
import { NAME, TOOL_SEARCH_SWITCHES, type SearchSwitch } from '../constants.js';
import type { ConfigSnapshot } from '../config.js';
import { clip, defineTool, type Disposable, type PluginContext, type ToolRegistration, type ToolsService } from '@redbearai/dsh-memory-core';
import { API_PATHS } from '../services/api.js';
import type { PortalClient } from '../services/portal-client.js';

export interface ToolsDeps {
    ctx: PluginContext;
    getConfig(): ConfigSnapshot;
    client: PortalClient;
    resolveKey(cfg: ConfigSnapshot): Promise<string | undefined>;
}

/** Controller returned to the plugin entry. */
export interface ToolsController {
    /** Re-register the tools when their settings changed. */
    sync(): void;
    /** Whether `memory_search` is currently registered. */
    isSearchRegistered(): boolean;
}

/** Tool arguments the model may pass. */
interface MemorySearchArgs extends Record<string, unknown> {
    query: string;
    search_switch?: string;
}

const MODE_HELP: Record<SearchSwitch, string> = {
    express: 'express: fast keyword lookup for a single named fact.',
    quick: 'quick: keyword + vector hybrid, for paraphrased or fuzzy questions.',
    normal: 'normal: decomposes the question and summarizes, for questions spanning several facts (slow).',
    deep: 'deep: normal plus cross-checking, for multi-hop or conflicting memories (slowest).',
};

const TEXT_OUTPUT = {
    schema: {
        type: 'object',
        additionalProperties: false,
        properties: { text: { type: 'string' } },
        required: ['text'],
    },
    render: (_args: unknown, value: { text: string }) => [{ type: 'text', text: value.text || '(no memory data)' }],
};

function asRecord(value: unknown): Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function listOf(value: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(value)) return value.map(asRecord).filter((item) => Object.keys(item).length > 0);
    const record = asRecord(value);
    return Array.isArray(record.items) ? record.items.map(asRecord).filter((item) => Object.keys(item).length > 0) : [];
}

function clampLimit(value: unknown, fallback: number): number {
    const number = Number(value);
    return Number.isInteger(number) ? Math.min(20, Math.max(1, number)) : fallback;
}

function oneOf<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
    return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? value as T : fallback;
}

function formatDate(value: unknown): string {
    if (value === null || value === undefined || value === '') return '';
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) {
        return new Date(number < 10_000_000_000 ? number * 1000 : number).toISOString().slice(0, 10);
    }
    return String(value);
}

function formatShortTerm(shortData: unknown, memoData: unknown, limit: number): string {
    const short = asRecord(shortData);
    const memos = asRecord(memoData);
    const shortItems = listOf({ items: short.short_term });
    const memoItems = listOf(memoData);
    const lines: string[] = [];
    if (shortItems.length > 0) {
        lines.push(`Short-term memory (retrievals=${short.retrieval_number ?? 0}, entities=${short.entity ?? 0}, long-term candidates=${short.long_term_number ?? 0}):`);
        for (const item of shortItems.slice(0, limit)) {
            lines.push(`- ${String(item.message ?? '')}`);
            if (item.answer) lines.push(`  answer: ${clip(String(item.answer), 400)}`);
        }
    }
    if (memoItems.length > 0) {
        lines.push(`Memos (${Array.isArray(memos.items) ? memos.items.length : memoItems.length}):`);
        for (const memo of memoItems.slice(0, limit)) {
            const dates = [formatDate(memo.start_date), formatDate(memo.end_date)].filter(Boolean).join(' ~ ');
            lines.push(`- [${String(memo.status ?? '')}] ${String(memo.statement ?? '')}${dates ? ` (${dates})` : ''}`);
        }
    }
    return lines.join('\n') || '(no short-term memory or memos)';
}

function formatWorkOverview(sources: unknown, conversations: unknown, limit: number): string {
    const sourceRows = listOf(sources);
    const conversationRows = listOf(conversations);
    const lines: string[] = [];
    if (sourceRows.length > 0) {
        lines.push(`Sources: ${sourceRows.map((row) => `${String(row.source ?? '')}=${String(row.message_count ?? 0)}`).join(', ')}`);
    }
    if (conversationRows.length > 0) {
        lines.push('Recent working-memory conversations:');
        for (const row of conversationRows.slice(0, limit)) {
            lines.push(`- ${String(row.id ?? '')} ${String(row.title ?? '')}${row.type ? ` [${String(row.type)}]` : ''}`);
        }
    }
    return lines.join('\n') || '(no working-memory conversations)';
}

function formatWorkDetail(messages: unknown, detail: unknown, limit: number): string {
    const rows = listOf(messages);
    const info = asRecord(detail);
    const lines: string[] = [];
    if (rows.length > 0) {
        lines.push('Messages:');
        for (const row of rows.slice(0, limit)) {
            const meta = asRecord(row.meta_data);
            const attachments = (Array.isArray(row.files) ? row.files : Array.isArray(meta.files) ? meta.files : [])
                .map(asRecord)
                .map((file) => String(file.name ?? file.file_name ?? file.filename ?? file.upload_file_id ?? ''))
                .filter(Boolean);
            lines.push(`- ${String(row.role ?? '')}: ${clip(String(row.content ?? ''), 400)}${attachments.length ? ` [attachments: ${attachments.join(', ')}]` : ''}`);
        }
    }
    const summary = ['theme', 'summary', 'question', 'takeaways', 'info_score']
        .filter((key) => info[key] !== undefined && info[key] !== null && info[key] !== '')
        .map((key) => `${key}: ${Array.isArray(info[key]) ? (info[key] as unknown[]).join('; ') : String(info[key])}`);
    if (summary.length > 0) {
        lines.push('Conversation insight:', ...summary.map((line) => `- ${line}`));
    }
    return lines.join('\n') || '(no working-memory messages or insight)';
}

/** Register and re-register MemorySkills tools as settings change. */
export function installTools({ ctx, getConfig, client, resolveKey }: ToolsDeps): ToolsController {
    let toolOff: Disposable | undefined;
    let toolKey: string | undefined;
    let toolsCtx: (PluginContext & { tools: ToolsService }) | undefined;
    let searchRegistered = false;

    function registerShortTerm(tools: ToolsService): Disposable {
        const tool: ToolRegistration = {
            name: 'memory_short_term',
            description: 'Read the user\'s MemorySkills short-term memory, long-term candidates and time-bound memos. '
                + 'Use when the task depends on recent context, current plans, reminders or short-lived goals. Read-only.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    scope: { type: 'string', enum: ['current', 'ended'], description: 'Memo scope; defaults to current.' },
                    date_type: { type: 'string', enum: ['all', 'dated', 'undated'], description: 'Memo date filter; defaults to all.' },
                    limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum items to print; defaults to 5.' },
                },
            },
            output: TEXT_OUTPUT,
            isConcurrencySafe: () => true,
            async execute(args, exec) {
                const now = getConfig();
                const key = await resolveKey(now);
                if (!key) throw new Error(`no API key under ${now.apiKeyEnv}`);
                const limit = clampLimit(args.limit, 5);
                const scope = oneOf(args.scope, ['current', 'ended'] as const, 'current');
                const dateType = oneOf(args.date_type, ['all', 'dated', 'undated'] as const, 'all');
                const headers = { 'X-Language-Type': now.language };
                const [shortResult, memoResult] = await Promise.allSettled([
                    client.getData(now, key, API_PATHS.shortTerm, { headers, timeoutMs: now.toolTimeoutMs, signal: exec.signal }),
                    client.getData(now, key, API_PATHS.memos, {
                        query: { scope, date_type: dateType, page: 1, pagesize: limit },
                        headers,
                        timeoutMs: now.toolTimeoutMs,
                        signal: exec.signal,
                    }),
                ]);
                if (shortResult.status === 'rejected' && memoResult.status === 'rejected') {
                    throw shortResult.reason;
                }
                return {
                    text: formatShortTerm(
                        shortResult.status === 'fulfilled' ? shortResult.value : undefined,
                        memoResult.status === 'fulfilled' ? memoResult.value : undefined,
                        limit,
                    ),
                };
            },
        };
        return tools.register(tool);
    }

    function registerWork(tools: ToolsService): Disposable {
        const tool: ToolRegistration = {
            name: 'memory_work',
            description: 'Read the user\'s MemorySkills working memory. '
                + 'Without conversation_id it lists sources and recent conversations; with conversation_id it prints messages and the conversation insight. '
                + 'Use when the user refers to past work, earlier conversations or what was previously decided. Read-only.',
            parameters: {
                type: 'object',
                additionalProperties: false,
                properties: {
                    conversation_id: { type: 'string', description: 'Working-memory conversation UUID to inspect.' },
                    limit: { type: 'integer', minimum: 1, maximum: 20, description: 'Maximum conversations or messages to print; defaults to 10.' },
                },
            },
            output: TEXT_OUTPUT,
            isConcurrencySafe: () => true,
            async execute(args, exec) {
                const now = getConfig();
                const key = await resolveKey(now);
                if (!key) throw new Error(`no API key under ${now.apiKeyEnv}`);
                const limit = clampLimit(args.limit, 10);
                const headers = { 'X-Language-Type': now.language };
                const conversationId = typeof args.conversation_id === 'string' ? args.conversation_id.trim() : '';
                if (!conversationId) {
                    const [sourcesResult, conversationsResult] = await Promise.allSettled([
                        client.getData(now, key, API_PATHS.workSources, { headers, timeoutMs: now.toolTimeoutMs, signal: exec.signal }),
                        client.getData(now, key, API_PATHS.workConversations, {
                            query: { page: 1, pagesize: limit },
                            headers,
                            timeoutMs: now.toolTimeoutMs,
                            signal: exec.signal,
                        }),
                    ]);
                    if (sourcesResult.status === 'rejected' && conversationsResult.status === 'rejected') {
                        throw sourcesResult.reason;
                    }
                    return {
                        text: formatWorkOverview(
                            sourcesResult.status === 'fulfilled' ? sourcesResult.value : undefined,
                            conversationsResult.status === 'fulfilled' ? conversationsResult.value : undefined,
                            limit,
                        ),
                    };
                }
                const [messagesResult, detailResult] = await Promise.allSettled([
                    client.getData(now, key, API_PATHS.workMessages, {
                        query: { conversation_id: conversationId, pagesize: limit },
                        headers,
                        timeoutMs: now.toolTimeoutMs,
                        signal: exec.signal,
                    }),
                    client.getData(now, key, API_PATHS.workDetail, {
                        query: { conversation_id: conversationId },
                        headers,
                        timeoutMs: Math.max(now.toolTimeoutMs, now.slowSearchTimeoutMs),
                        signal: exec.signal,
                    }),
                ]);
                if (messagesResult.status === 'rejected' && detailResult.status === 'rejected') {
                    throw messagesResult.reason;
                }
                return {
                    text: formatWorkDetail(
                        messagesResult.status === 'fulfilled' ? messagesResult.value : undefined,
                        detailResult.status === 'fulfilled' ? detailResult.value : undefined,
                        limit,
                    ),
                };
            },
        };
        return tools.register(tool);
    }

    function sync(): void {
        const cfg = getConfig();
        const switches = TOOL_SEARCH_SWITCHES.filter((mode) => cfg.toolSearchSwitches.includes(mode));
        if (switches.length === 0) switches.push('express');
        const fallback: SearchSwitch = switches.includes(cfg.searchSwitch as SearchSwitch)
            ? (cfg.searchSwitch as SearchSwitch)
            : (switches[0] ?? 'express');
        const key = JSON.stringify([cfg.tool, switches, fallback, cfg.recall, cfg.language]);
        if (key === toolKey) return;
        toolKey = key;
        toolOff?.();
        toolOff = undefined;
        searchRegistered = false;
        if (!cfg.tool || !toolsCtx) return;
        const offs: Disposable[] = [];
        toolOff = () => { for (const off of offs.splice(0)) off(); };

        offs.push(toolsCtx.tools.register(defineTool<MemorySearchArgs, { answer: string }>({
            name: 'memory_search',
            description: 'Search the user\'s long-term memory (MemorySkills) for facts, preferences and past events. '
                + (cfg.recall
                    ? `Relevant memory is already recalled automatically at the start of each turn (mode "${cfg.searchSwitch}"); `
                        + 'call this only for a different or more specific question, or to retry with a deeper mode.'
                    : 'Memory is NOT recalled automatically per turn (only a profile summary may be loaded at session start). '
                        + 'Call this whenever the answer depends on who the user is or what they told you before — '
                        + 'their preferences, history, people, plans, or "remember"/"last time" references. '
                        + 'Do not call it for tasks that need no personal context.'),
            parameters: {
                type: 'object',
                properties: {
                    query: { type: 'string', description: 'A specific natural-language question about the user.' },
                    search_switch: {
                        type: 'string',
                        description: `Retrieval mode; pick the cheapest that fits. ${switches.map((mode) => MODE_HELP[mode]).join(' ')} Omit to use "${fallback}".`,
                        enum: switches,
                    },
                },
                required: ['query'],
            },
            output: {
                schema: {
                    type: 'object',
                    additionalProperties: false,
                    properties: { answer: { type: 'string' } },
                    required: ['answer'],
                },
                render: (_args, value) => [{ type: 'text', text: value.answer || '(no relevant memory found)' }],
            },
            isConcurrencySafe: () => true,
            async execute(args, exec) {
                const query = String(args.query);
                const requested = args.search_switch as SearchSwitch | undefined;
                const searchSwitch: SearchSwitch = requested && switches.includes(requested) ? requested : fallback;
                const slow = searchSwitch === 'normal' || searchSwitch === 'deep';
                const now = getConfig();
                try {
                    return {
                        answer: await client.readMemory(query, exec.signal, {
                            searchSwitch,
                            timeoutMs: slow ? now.slowSearchTimeoutMs : now.toolTimeoutMs,
                        }),
                    };
                } catch (error) {
                    // A slow mode that times out or is shed by the Portal's slow-read
                    // limiter (429) degrades to `quick` instead of failing the call.
                    const status = error instanceof Error && 'status' in error ? Number((error as { status?: unknown }).status) : undefined;
                    const shed = (error instanceof Error && error.name === 'TimeoutError') || status === 429;
                    if (!slow || exec.signal?.aborted || !shed) throw error;
                    ctx.logger.warn(`[${NAME}] memory_search ${searchSwitch} ${status === 429 ? 'shed (429)' : 'timed out'}; falling back to quick`);
                    const answer = await client.readMemory(query, exec.signal, { searchSwitch: 'quick', timeoutMs: now.toolTimeoutMs });
                    return { answer: `[mode "${searchSwitch}" unavailable; results below are from "quick"]\n${answer}` };
                }
            },
        })));
        offs.push(registerShortTerm(toolsCtx.tools));
        offs.push(registerWork(toolsCtx.tools));
        searchRegistered = true;
    }

    sync();
    ctx.inject(['tools'], (tctx) => {
        toolsCtx = tctx;
        toolKey = undefined;
        sync();
        tctx.effect(() => () => {
            toolsCtx = undefined;
            toolOff = undefined;
            toolKey = undefined;
            searchRegistered = false;
        }, `${NAME}: release tools`);
    });

    return {
        sync,
        isSearchRegistered: () => searchRegistered,
    };
}
