/**
 * Conversation write-back: `session/event` collection, attachment upload and
 * the `writeMode` batching (per turn / every N turns / on idle).
 *
 * @module dsh-memoryskills/features/write
 */
import { MAX_FILES_PER_WRITE, NAME } from '../constants.js';
import type { ConfigSnapshot } from '../config.js';
import {
    attachmentPlaceholder,
    errorText,
    isHumanMessage,
    isSubagentSession,
    messageAttachments,
    messageText,
    type AttachmentBlock,
    type Message,
    type PluginContext,
    type Session,
    type SessionEvent,
} from '@redbearai/dsh-memory-core';
import { attachmentKind, attachmentName } from '../services/attachments.js';
import type { McpFile } from '../services/api.js';
import { renderTranscripts, type CompletedTurn } from '../services/transcript.js';
import type { PortalClient } from '../services/portal-client.js';

export interface WriteDeps {
    ctx: PluginContext;
    getConfig(): ConfigSnapshot;
    client: PortalClient;
    resolveKey(cfg: ConfigSnapshot): Promise<string | undefined>;
}

/** Controller returned to the plugin entry for settings changes and disposal. */
export interface WriteController {
    flushAll(reason: string): void;
    onSettingsChange(): void;
}

interface TurnUserMessage {
    content: string;
    attachments: AttachmentBlock[];
}

interface TurnState {
    user: TurnUserMessage[];
    assistant: string;
    startedAt: number;
}

interface PendingBatch {
    turns: CompletedTurn[];
    timer?: ReturnType<typeof setTimeout>;
}

/** Events this feature reads from the durable session log. */
interface TurnEventData {
    reason?: { kind?: string };
    message?: Message;
}

function eventData(event: SessionEvent): TurnEventData {
    return (event.data ?? {}) as TurnEventData;
}

/** Register the write listener and the disposal flush. */
export function installWrite({ ctx, getConfig, client, resolveKey }: WriteDeps): WriteController {
    /** sessionId -> turn in progress. */
    const turns = new Map<string, TurnState>();
    /** sessionId -> completed turns not yet written. */
    const pending = new Map<string, PendingBatch>();
    /** `portalURL|attachmentId` -> uploaded file_id, so reused attachments upload once. */
    const uploaded = new Map<string, string>();
    /** Writes go out one at a time so the per-key rate limit is not hit by a burst. */
    let writeChain: Promise<void> = Promise.resolve();

    function sessionKey(session: Session): string {
        return String(session.id);
    }

    /** Upload attachments for one write batch, skipping files that cannot be sent. */
    async function resolveFiles(blocks: readonly AttachmentBlock[], cfg: ConfigSnapshot, key: string): Promise<McpFile[]> {
        const store = ctx.get('attachments');
        if (!store) {
            ctx.logger.warn(`[${NAME}] ${blocks.length} attachment(s) not written: no attachments service in this profile`);
            return [];
        }
        const maxBytes = cfg.maxAttachmentMB * 1024 * 1024;
        const files: McpFile[] = [];
        for (const block of blocks) {
            if (files.length >= MAX_FILES_PER_WRITE) {
                ctx.logger.warn(`[${NAME}] attachments beyond ${MAX_FILES_PER_WRITE} skipped`);
                break;
            }
            const ref = block.attachment;
            const kind = attachmentKind(block);
            const fileName = attachmentName(block);
            try {
                if (!kind) throw new Error('type not supported by MemorySkills');
                if (ref.bytes > maxBytes) throw new Error(`${ref.bytes} bytes exceeds maxAttachmentMB=${cfg.maxAttachmentMB}`);
                const cacheKey = `${cfg.portalURL}|${ref.attachmentId}`;
                let fileId = uploaded.get(cacheKey);
                if (!fileId) {
                    let data: Uint8Array;
                    if (block.type === 'image') {
                        data = (await store.readImage(ref)).data;
                    } else {
                        const chunks: Uint8Array[] = [];
                        for await (const chunk of store.readFileStream(ref)) chunks.push(chunk);
                        data = Buffer.concat(chunks);
                    }
                    fileId = await client.uploadFile(cfg, key, data, fileName, block.type === 'image' ? ref.mediaType : undefined);
                    uploaded.set(cacheKey, fileId);
                    if (uploaded.size > 500) {
                        const oldest = uploaded.keys().next().value;
                        if (oldest !== undefined) uploaded.delete(oldest);
                    }
                }
                files.push({
                    type: kind,
                    transfer_method: 'local_file',
                    upload_file_id: fileId,
                    name: fileName,
                    size: ref.bytes,
                    ...(typeof ref.mediaType === 'string' ? { file_type: ref.mediaType } : {}),
                });
            } catch (error) {
                ctx.logger.warn(`[${NAME}] attachment ${fileName} not written: ${errorText(error)}`);
            }
        }
        return files;
    }

    function flush(id: string, reason: string): void {
        const batch = pending.get(id);
        if (!batch) return;
        clearTimeout(batch.timer);
        pending.delete(id);
        if (batch.turns.length === 0) return;
        const cfg = getConfig();
        const messages = renderTranscripts(batch.turns, cfg);
        const attachments = batch.turns.flatMap((turn) => turn.attachments ?? []);
        writeChain = writeChain.then(async () => {
            const key = await resolveKey(cfg);
            if (!key) throw new Error(`no API key under ${cfg.apiKeyEnv}`);
            const files = attachments.length > 0 ? await resolveFiles(attachments, cfg, key) : [];
            for (const [index, message] of messages.entries()) {
                const messageFiles = index === 0 && files.length > 0 ? files : undefined;
                await client.writeMemory(cfg, key, message, messageFiles);
                ctx.logger.info(`[${NAME}] write ${index + 1}/${messages.length} (${reason}, ${batch.turns.length} turn(s)) queued for session ${id}`);
            }
        }).catch((error: unknown) => {
            const status = error instanceof Error && 'status' in error ? Number((error as { status?: unknown }).status) : undefined;
            const hint = status === 429 ? ' (rate limited; not retried)'
                : status === 402 ? ' (write quota used up)'
                    : status === 401 ? ' (key invalid or disabled)' : '';
            ctx.logger.warn(`[${NAME}] write (${reason}) failed for session ${id}${hint}: ${errorText(error)}`);
        });
    }

    function flushAll(reason: string): void {
        for (const id of [...pending.keys()]) flush(id, reason);
    }

    function armIdle(id: string, cfg: ConfigSnapshot): void {
        const batch = pending.get(id);
        if (!batch) return;
        clearTimeout(batch.timer);
        batch.timer = setTimeout(() => flush(id, 'idle'), cfg.writeIdleMinutes * 60_000);
        batch.timer.unref?.();
    }

    ctx.on('session/event', (session, event) => {
        if (isSubagentSession(session)) return;
        const cfg = getConfig();
        if (!cfg.write || !cfg.portalURL.trim()) return;
        const id = sessionKey(session);
        switch (event.type) {
            case 'turn/start': {
                turns.set(id, { user: [], assistant: '', startedAt: event.time ?? Date.now() });
                const batch = pending.get(id);
                if (batch) clearTimeout(batch.timer);
                return;
            }
            case 'user/message': {
                const state = turns.get(id);
                const message = event.data as Message | undefined;
                if (state && isHumanMessage(message)) {
                    const blocks = messageAttachments(message, cfg.attachments);
                    const text = messageText(message) || (blocks.length > 0 ? attachmentPlaceholder(blocks, cfg.language) : '');
                    if (text) state.user.push({ content: text, attachments: blocks });
                }
                return;
            }
            case 'assistant/message': {
                const state = turns.get(id);
                const text = messageText(eventData(event).message);
                if (state && text) state.assistant = text; // keep the final answer
                return;
            }
            case 'turn/end': {
                const state = turns.get(id);
                turns.delete(id);
                if (state && eventData(event).reason?.kind === 'completed' && state.user.length > 0 && state.assistant) {
                    const batch = pending.get(id) ?? { turns: [] };
                    batch.turns.push({
                        at: new Date(state.startedAt).toISOString(),
                        user: state.user.map((message) => message.content),
                        assistant: state.assistant,
                        attachments: state.user.flatMap((message) => message.attachments),
                    });
                    pending.set(id, batch);
                }
                const batch = pending.get(id);
                if (!batch) return;
                if (cfg.writeMode === 'turn') flush(id, 'turn');
                else if (cfg.writeMode === 'batch' && batch.turns.length >= cfg.writeEveryTurns) flush(id, 'batch');
                else armIdle(id, cfg);
                return;
            }
            default:
        }
    });

    ctx.on('session/disposed', (session) => {
        const id = sessionKey(session);
        turns.delete(id);
        flush(id, 'session-disposed');
    });
    ctx.effect(() => () => {
        uploaded.clear();
        flushAll('dispose');
    }, `${NAME}: flush pending writes`);

    return {
        flushAll,
        onSettingsChange() {
            uploaded.clear();
            const cfg = getConfig();
            if (!cfg.write || cfg.writeMode === 'turn') flushAll('mode-change');
            else for (const id of pending.keys()) armIdle(id, cfg);
        },
    };
}
