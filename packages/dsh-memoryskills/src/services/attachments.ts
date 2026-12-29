/**
 * Mapping between dsh attachment blocks and MemorySkills file kinds.
 *
 * @module dsh-memoryskills/services/attachments
 */
import type { AttachmentBlock } from '@redbearai/dsh-memory-core';
import type { McpFileType } from './api.js';

/** MemorySkills file kinds indexed by the extensions its upstream accepts. */
const FILE_KINDS: ReadonlyArray<readonly [McpFileType, RegExp]> = Object.freeze([
    ['image', /\.(png|jpe?g|webp|gif)$/i],
    ['audio', /\.(wav|wave|mp3|aac|flac|ogg|aiff|au|wma|ape|m4a)$/i],
    ['video', /\.(mp4|mov|avi|flv|mpeg|mpg|webm|wmv|3gpp?|mkv)$/i],
    ['document', /\.(pdf|docx?|pptx?|xlsx?|csv|txt|md|markdown|html?|json|jsonl)$/i],
]);

/** MemorySkills file kind for a file name, or undefined when unsupported. */
export function fileKind(fileName: string): McpFileType | undefined {
    return FILE_KINDS.find(([, pattern]) => pattern.test(fileName ?? ''))?.[0];
}

/** Resolve the MemorySkills file kind for one dsh attachment block. */
export function attachmentKind(block: AttachmentBlock): McpFileType | undefined {
    if (block.type === 'image') return 'image';
    return fileKind(block.attachment.name ?? '');
}

/** Default display name for an attachment that carries no name. */
export function attachmentName(block: AttachmentBlock): string {
    const ref = block.attachment;
    if (ref.name) return ref.name;
    const idTag = String(ref.attachmentId).replace(/^[a-z0-9]+:/i, '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
    if (block.type === 'image') {
        const mediaType = typeof ref.mediaType === 'string' ? ref.mediaType : '';
        const ext = mediaType === 'image/jpeg' ? 'jpg' : mediaType === 'image/webp' ? 'webp' : mediaType === 'image/gif' ? 'gif' : 'png';
        return `image-${idTag}.${ext}`;
    }
    return `file-${idTag}`;
}
