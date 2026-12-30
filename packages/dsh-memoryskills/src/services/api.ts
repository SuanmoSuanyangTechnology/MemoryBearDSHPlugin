/**
 * Single source of truth for MemorySkills Portal routes and request payloads.
 *
 * MCP (`read_memory` / `write_memory`), REST write/upload and the read-only
 * panel endpoints are all described here; `portal-client.ts` only performs
 * transport and protocol parsing.
 *
 * @module dsh-memoryskills/services/api
 */
import { CLIENT_VERSION, NAME } from '../constants.js';
import type { QueryParams } from '@redbearai/dsh-memory-core';

export { buildApiUrl, normalizeBaseUrl } from '@redbearai/dsh-memory-core';
export type { QueryParams, QueryValue } from '@redbearai/dsh-memory-core';

/** Portal paths. The MCP trailing slash is required (else 307). */
export const API_PATHS = {
    mcp: '/v1/mcp/memory/',
    write: '/api/v1/memory/write',
    upload: '/api/v1/memory/files/upload',
    quota: '/api/write-quota',
    profile: '/api/v1/end_user/info',
    shortTerm: '/api/v1/memory/short/short_term',
    memos: '/api/v1/memory/short/memos',
    workConversations: '/api/v1/memory/work/conversations',
    workMessages: '/api/v1/memory/work/messages',
    workDetail: '/api/v1/memory/work/detail',
    workSources: '/api/v1/memory/work/sources',
    workSourceMessages: '/api/v1/memory/work/source_messages',
    personality: '/api/v1/memory/ai-personality',
    pendingPersonality: '/api/v1/memory/ai-personality/pending',
    permanentMemories: '/api/v1/memory/value-ranking/permanent-memories',
    userSummary: '/api/v1/memory/analytics/user_summary',
    interestDistribution: '/api/v1/memory/analytics/interest_distribution',
    memoryInsight: '/api/v1/memory/analytics/memory_insight',
    activityAll: '/api/v1/memory-display/all',
} as const;

export type ApiPathName = keyof typeof API_PATHS;

export type McpFileType = 'image' | 'document' | 'audio' | 'video';

/** One file entry passed to MCP `write_memory`, prepared by a prior upload. */
export interface McpFile {
    type: McpFileType;
    transfer_method: 'local_file';
    upload_file_id: string;
    file_type?: string;
    name?: string;
    size?: number;
}

/** One HTTP request before transport concerns (auth, timeout). */
export interface PortalRequest {
    readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    readonly path: string;
    readonly query?: QueryParams;
    readonly json?: unknown;
    readonly headers?: Record<string, string>;
}

export interface JsonRpcRequest {
    jsonrpc: '2.0';
    id: number;
    method: string;
    params?: unknown;
}

export interface JsonRpcNotification {
    jsonrpc: '2.0';
    method: string;
    params?: unknown;
}

/** MCP `initialize` request payload. */
export function initializePayload(id: number): JsonRpcRequest {
    return {
        jsonrpc: '2.0',
        id,
        method: 'initialize',
        params: {
            protocolVersion: '2025-03-26',
            capabilities: {},
            clientInfo: { name: NAME, version: CLIENT_VERSION },
        },
    };
}

/** MCP `notifications/initialized` payload. */
export function initializedPayload(): JsonRpcNotification {
    return { jsonrpc: '2.0', method: 'notifications/initialized' };
}

/** MCP `tools/call` payload for `read_memory`. */
export function readMemoryPayload(id: number, message: string, searchSwitch: string): JsonRpcRequest {
    return {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: { name: 'read_memory', arguments: { message, search_switch: searchSwitch } },
    };
}

/** MCP `tools/call` payload for `write_memory`, optionally with uploaded files. */
export function writeMemoryPayload(id: number, message: string, files?: readonly McpFile[]): JsonRpcRequest {
    return {
        jsonrpc: '2.0',
        id,
        method: 'tools/call',
        params: {
            name: 'write_memory',
            arguments: {
                message,
                ...(files && files.length > 0 ? { files } : {}),
            },
        },
    };
}

/** POST to the MCP endpoint, optionally resuming a session. */
export function mcpRequest(payload: JsonRpcRequest | JsonRpcNotification, sessionId?: string): PortalRequest {
    return {
        method: 'POST',
        path: API_PATHS.mcp,
        json: payload,
        headers: {
            Accept: 'application/json, text/event-stream',
            ...(sessionId === undefined ? {} : { 'Mcp-Session-Id': sessionId }),
        },
    };
}

/** POST `/api/v1/memory/write` with one text message. */
export function writeRequest(message: string): PortalRequest {
    return { method: 'POST', path: API_PATHS.write, json: { message } };
}

/** GET a Portal endpoint with an optional query and extra headers. */
export function getRequest(path: string, query?: QueryParams, headers?: Record<string, string>): PortalRequest {
    return { method: 'GET', path, query, headers };
}

/** GET path for one active AI personality entry. */
export function personalityEntryPath(entryId: string): string {
    return `${API_PATHS.personality}/entries/${encodeURIComponent(entryId)}`;
}

/** GET path for one pending AI personality entry (needs a `batch_id` query). */
export function pendingPersonalityEntryPath(entryId: string): string {
    return `${API_PATHS.pendingPersonality}/entries/${encodeURIComponent(entryId)}`;
}

/** Send a JSON mutation request to a Portal endpoint. */
export function mutateRequest(
    method: 'POST' | 'PATCH' | 'DELETE',
    path: string,
    json?: unknown,
    headers?: Record<string, string>,
): PortalRequest {
    return { method, path, json, headers };
}
