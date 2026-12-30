/**
 * MemorySkills Portal client: one MCP streamable-HTTP session for
 * `read_memory` / `write_memory`, plus REST text write, file upload and the
 * read-only panel endpoints.
 *
 * @module dsh-memoryskills/services/portal-client
 */
import type { ConfigSnapshot } from '../config.js';
import {
    API_PATHS,
    buildApiUrl,
    getRequest,
    initializePayload,
    initializedPayload,
    mcpRequest,
    mutateRequest,
    normalizeBaseUrl,
    readMemoryPayload,
    writeMemoryPayload,
    writeRequest,
    type McpFile,
    type PortalRequest,
} from './api.js';

/** HTTP error that keeps the status, so callers can tell auth/quota/rate errors apart. */
export class PortalHttpError extends Error {
    readonly status: number;

    constructor(status: number, message: string) {
        super(`HTTP ${status}: ${message}`);
        this.name = 'PortalHttpError';
        this.status = status;
    }
}

interface JsonRpcError {
    message?: string;
}

export interface JsonRpcReply {
    id?: number;
    result?: {
        content?: Array<{ type?: string; text?: string }>;
        structuredContent?: unknown;
        isError?: boolean;
    };
    error?: JsonRpcError;
}

/** Parse one MCP streamable-HTTP response body: plain JSON, or SSE with JSON-RPC messages. */
export function parseRpcBody(contentType: string, body: string, id: number): JsonRpcReply {
    if (!contentType.includes('text/event-stream')) return JSON.parse(body) as JsonRpcReply;
    for (const event of body.split(/\r?\n\r?\n/)) {
        const data = event
            .split(/\r?\n/)
            .filter((line) => line.startsWith('data:'))
            .map((line) => line.slice(5).trim())
            .join('\n');
        if (!data) continue;
        const message = JSON.parse(data) as JsonRpcReply;
        if (message.id === id) return message;
    }
    throw new Error('MCP response carried no reply for this request');
}

export interface ReadMemoryOptions {
    searchSwitch?: string;
    timeoutMs?: number;
}

export interface PortalGetOptions {
    query?: Record<string, string | number | boolean | undefined>;
    headers?: Record<string, string>;
    timeoutMs?: number;
    signal?: AbortSignal;
}

/** Portal client used by recall, write, panel and quota features. */
export interface PortalClient {
    /** Call `read_memory` and return its `answer` text ('' when nothing matched). */
    readMemory(message: string, signal?: AbortSignal, options?: ReadMemoryOptions): Promise<string>;
    /** Write one text message; when files are present, use MCP `write_memory(files)`. */
    writeMemory(cfg: ConfigSnapshot, key: string, message: string, files?: readonly McpFile[]): Promise<unknown>;
    /** Upload one file through `/api/v1/memory/files/upload` and return its `file_id`. */
    uploadFile(cfg: ConfigSnapshot, key: string, data: Uint8Array, name: string, mediaType?: string): Promise<string>;
    /** GET a read-only Portal endpoint and unwrap its response `data`. */
    getData<T = unknown>(cfg: ConfigSnapshot, key: string, path: string, options?: PortalGetOptions): Promise<T>;
    /** POST/PATCH/DELETE a Portal endpoint and unwrap its response `data`. */
    mutateData<T = unknown>(
        cfg: ConfigSnapshot,
        key: string,
        method: 'POST' | 'PATCH' | 'DELETE',
        path: string,
        body?: unknown,
        options?: Omit<PortalGetOptions, 'query'>,
    ): Promise<T>;
    /** Forget cached MCP sessions (config change). */
    reset(): void;
}

/** `url|key` -> pending MCP session id. */
type SessionCache = Map<string, Promise<string | undefined>>;

function parseJson(text: string): any {
    try {
        return JSON.parse(text) as unknown;
    } catch {
        return undefined;
    }
}

function responseError(body: any, text: string): string {
    const value = body?.msg ?? body?.error;
    return typeof value === 'string' && value ? value : text.slice(0, 200);
}

/**
 * Create the Portal client.
 *
 * @param getConfig - current config snapshot.
 * @param resolveKey - credential resolver for the `sk-mem-` key.
 */
export function createPortalClient(
    getConfig: () => ConfigSnapshot,
    resolveKey: (cfg: ConfigSnapshot) => Promise<string | undefined>,
): PortalClient {
    const sessions: SessionCache = new Map();
    let nextId = 1;

    /** Send one request built by `api.ts`. */
    async function send(base: string, key: string, request: PortalRequest, timeoutMs: number, signal?: AbortSignal): Promise<Response> {
        const headers: Record<string, string> = {
            Authorization: `Bearer ${key}`,
            ...request.headers,
        };
        let body: BodyInit | undefined;
        if (request.json !== undefined) {
            headers['Content-Type'] = 'application/json';
            body = JSON.stringify(request.json);
        }
        const timeout = AbortSignal.timeout(timeoutMs);
        return fetch(buildApiUrl(base, request.path, request.query), {
            method: request.method,
            headers,
            body,
            signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        });
    }

    async function initialize(base: string, key: string, timeoutMs: number, signal?: AbortSignal): Promise<string | undefined> {
        const id = nextId++;
        const res = await send(base, key, mcpRequest(initializePayload(id)), timeoutMs, signal);
        const body = await res.text();
        if (!res.ok) throw new PortalHttpError(res.status, body.slice(0, 200));
        const reply = parseRpcBody(res.headers.get('content-type') ?? '', body, id);
        if (reply.error) throw new Error(`MCP initialize failed: ${reply.error.message}`);
        const sessionId = res.headers.get('mcp-session-id') ?? undefined;
        const ack = await send(base, key, mcpRequest(initializedPayload(), sessionId), timeoutMs, signal);
        await ack.arrayBuffer();
        return sessionId;
    }

    interface ToolResult {
        value: unknown;
        text: string;
    }

    async function callTool(
        cfg: ConfigSnapshot,
        key: string,
        tool: string,
        args: Record<string, unknown>,
        timeoutMs: number,
        signal?: AbortSignal,
    ): Promise<ToolResult> {
        const base = normalizeBaseUrl(cfg.portalURL);
        const cacheKey = `${base}|${key}`;
        for (let attempt = 0; attempt < 2; attempt += 1) {
            let pendingSession = sessions.get(cacheKey);
            if (!pendingSession) {
                pendingSession = initialize(base, key, timeoutMs, signal);
                sessions.set(cacheKey, pendingSession);
                pendingSession.catch(() => sessions.delete(cacheKey));
            }
            const sessionId = await pendingSession;
            const id = nextId++;
            const payload = tool === 'read_memory'
                ? readMemoryPayload(id, String(args.message ?? ''), String(args.search_switch ?? 'express'))
                : tool === 'write_memory'
                    ? writeMemoryPayload(id, String(args.message ?? ''), args.files as readonly McpFile[] | undefined)
                    : {
                        jsonrpc: '2.0' as const,
                        id,
                        method: 'tools/call',
                        params: { name: tool, arguments: args },
                    };
            const request = mcpRequest(payload, sessionId);
            const res = await send(base, key, request, timeoutMs, signal);
            const body = await res.text();
            if ((res.status === 404 || res.status === 400) && sessionId && attempt === 0) {
                sessions.delete(cacheKey); // stale MCP session: open a new one once
                continue;
            }
            if (!res.ok) throw new PortalHttpError(res.status, body.slice(0, 200));
            const reply = parseRpcBody(res.headers.get('content-type') ?? '', body, id);
            if (reply.error) throw new Error(`${tool} failed: ${reply.error.message}`);
            const result = reply.result ?? {};
            const text = (result.content ?? [])
                .filter((block) => block.type === 'text')
                .map((block) => block.text ?? '')
                .join('\n');
            if (result.isError) throw new Error(`${tool} failed: ${text.slice(0, 200)}`);
            if (result.structuredContent !== undefined) return { value: result.structuredContent, text };
            const parsed = parseJson(text);
            return { value: parsed === undefined ? text : parsed, text };
        }
        throw new Error(`${tool} failed: MCP session could not be re-established`);
    }

    async function readMemory(message: string, signal?: AbortSignal, options: ReadMemoryOptions = {}): Promise<string> {
        const cfg = getConfig();
        const key = await resolveKey(cfg);
        if (!key) throw new Error(`no API key under ${cfg.apiKeyEnv}`);
        const timeoutMs = options.timeoutMs ?? cfg.recallTimeoutMs;
        const { value, text } = await callTool(
            cfg,
            key,
            'read_memory',
            { message, search_switch: options.searchSwitch ?? cfg.searchSwitch },
            timeoutMs,
            signal,
        );
        if (value && typeof value === 'object' && 'answer' in value) {
            const answer = (value as { answer?: unknown }).answer;
            if (typeof answer === 'string') return answer.trim();
        }
        if (typeof value === 'string') return value.trim();
        const parsed = parseJson(text) as { answer?: unknown } | undefined;
        if (typeof parsed?.answer === 'string') return parsed.answer.trim();
        return text.trim();
    }

    async function uploadFile(cfg: ConfigSnapshot, key: string, data: Uint8Array, name: string, mediaType?: string): Promise<string> {
        const base = normalizeBaseUrl(cfg.portalURL);
        const form = new FormData();
        const blob = new Blob([data as unknown as BlobPart], mediaType ? { type: mediaType } : undefined);
        form.append('file', blob, name);
        const timeout = AbortSignal.timeout(cfg.writeTimeoutMs);
        const res = await fetch(buildApiUrl(base, API_PATHS.upload), {
            method: 'POST',
            headers: { Authorization: `Bearer ${key}` },
            body: form,
            signal: timeout,
        });
        const text = await res.text();
        const body = parseJson(text);
        if (!res.ok) throw new PortalHttpError(res.status, responseError(body, text));
        const fileId = body?.data?.file_id ?? body?.data?.fileId;
        if (typeof fileId !== 'string' || !fileId) throw new Error('upload response carried no file_id');
        return fileId;
    }

    async function writeMemory(cfg: ConfigSnapshot, key: string, message: string, files?: readonly McpFile[]): Promise<unknown> {
        if (files !== undefined && files.length > 0) {
            await callTool(cfg, key, 'write_memory', { message, files }, cfg.writeTimeoutMs);
            return { status: 'accepted' };
        }
        const res = await send(normalizeBaseUrl(cfg.portalURL), key, writeRequest(message), cfg.writeTimeoutMs);
        const text = await res.text();
        const body = parseJson(text);
        if (!res.ok) throw new PortalHttpError(res.status, responseError(body, text));
        return body?.data;
    }

    async function getData<T = unknown>(
        cfg: ConfigSnapshot,
        key: string,
        path: string,
        options: PortalGetOptions = {},
    ): Promise<T> {
        const timeoutMs = options.timeoutMs ?? cfg.panelTimeoutMs ?? 20_000;
        const res = await send(
            normalizeBaseUrl(cfg.portalURL),
            key,
            getRequest(path, options.query, options.headers),
            timeoutMs,
            options.signal,
        );
        const text = await res.text();
        const body = parseJson(text);
        if (!res.ok) throw new PortalHttpError(res.status, responseError(body, text));
        if (body !== null && typeof body === 'object' && 'data' in body) return (body as { data: T }).data;
        return body as T;
    }

    async function mutateData<T = unknown>(
        cfg: ConfigSnapshot,
        key: string,
        method: 'POST' | 'PATCH' | 'DELETE',
        path: string,
        body?: unknown,
        options: Omit<PortalGetOptions, 'query'> = {},
    ): Promise<T> {
        const timeoutMs = options.timeoutMs ?? cfg.panelTimeoutMs ?? 20_000;
        const res = await send(
            normalizeBaseUrl(cfg.portalURL),
            key,
            mutateRequest(method, path, body, options.headers),
            timeoutMs,
        );
        const text = await res.text();
        const payload = parseJson(text);
        if (!res.ok) throw new PortalHttpError(res.status, responseError(payload, text));
        if (payload !== null && typeof payload === 'object' && 'data' in payload) return (payload as { data: T }).data;
        return payload as T;
    }

    return {
        readMemory,
        writeMemory,
        uploadFile,
        getData,
        mutateData,
        reset: () => sessions.clear(),
    };
}
