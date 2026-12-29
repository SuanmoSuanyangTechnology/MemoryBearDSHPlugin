/**
 * Parsing and rendering of the MemoryBear `meta` profile.
 *
 * @module dsh-memorybear/services/profile
 */

/** Profile fields of a `meta` ExtractedEntity, with their rendered labels. */
export const PROFILE_FIELDS = [
    ['core_facts', 'Core facts'],
    ['traits', 'Traits'],
    ['interests', 'Interests'],
    ['goals', 'Goals'],
    ['beliefs_or_stances', 'Beliefs / stances'],
    ['relations', 'Relations'],
    ['event_timeline', 'Event timeline'],
    ['anchors', 'Anchors'],
] as const;

export type ProfileFieldKey = (typeof PROFILE_FIELDS)[number][0];

/** Structured profile shown by the memory panel. */
export interface ProfileEntity {
    summary: string;
    fields: Array<{ key: string; label: string; items: string[] }>;
    description: string;
}

/** A `meta` read/sync payload. */
export interface ReadSyncData {
    answer?: unknown;
    intermediate_outputs?: Array<{ data?: unknown }>;
    [key: string]: unknown;
}

/** One `meta` answer split into text, known fields and other tag sections. */
export interface ParsedProfileSections {
    /** Text outside every tag, whitespace collapsed. */
    rest: string;
    /** Known PROFILE_FIELDS sections, keyed by their underscore field name. */
    sections: Record<string, string[]>;
    /** Sections whose tag is not a PROFILE_FIELDS key, in first-seen order. */
    extras: Array<{ key: string; items: string[] }>;
}

/** Normalise an inline tag name: the server writes `core-facts`, we key `core_facts`. */
function tagKey(tag: string): string {
    return tag.trim().toLowerCase().replace(/-/g, '_');
}

/** Human label for a section that has no entry in PROFILE_FIELDS. */
function sectionLabel(key: string): string {
    const known = PROFILE_FIELDS.find(([field]) => field === key)?.[1];
    if (known) return known;
    const text = key.replace(/_/g, ' ').trim();
    return text ? text.charAt(0).toUpperCase() + text.slice(1) : key;
}

/** Render one profile field value (string or object) as a single line. */
function profileItem(item: unknown): string {
    return typeof item === 'string' ? item : JSON.stringify(item);
}

/** `['a', 'b']`, `a；b` or `a, b` -> ['a', 'b']. */
function listItems(body: string): string[] {
    const value = String(body).trim();
    const inner = /^\[[\s\S]*\]$/.test(value) ? value.slice(1, -1) : value;
    const parts = /^\[/.test(value) ? inner.split(/['"]\s*,\s*['"]/) : inner.split(/[；;\n]/);
    return parts.map((part) => part.replace(/^['"\s]+|['"\s]+$/g, '')).filter(Boolean);
}

/** `[start|end] desc|title|category|code；...` -> ['start 标题', ...] (date range collapsed when equal). */
function timelineItems(body: string): string[] {
    return String(body).split(/；|;\s*(?=\[)/).map((entry) => {
        const match = entry.trim().match(/^\[([^|\]]*)\|?([^\]]*)\]\s*([\s\S]*)$/);
        if (!match) return entry.trim();
        const [, start = '', end = '', tail = ''] = match;
        const [desc = '', title = ''] = tail.split('|');
        const when = !end || end === start ? start : `${start} ~ ${end}`;
        return `${when} ${(title || desc || '').trim()}`.trim();
    }).filter(Boolean);
}

/**
 * Split the `meta` answer text into its `<field>...</field>` sections.
 *
 * The server renders profile fields inline with hyphenated or underscored tag
 * names, e.g. `<core-facts>['a', 'b']</core-facts>` and
 * `<event_timeline>[2026-01-23|2026-01-23] desc|title|category|code；...</event_timeline>`.
 * Known PROFILE_FIELDS sections become item lists, unknown tag sections go to
 * `extras`, and whatever text is left outside the tags is returned as `rest`.
 * No XML tags survive in any returned text.
 */
export function parseProfileSections(text: string): ParsedProfileSections {
    const sections: Record<string, string[]> = {};
    const extras: Array<{ key: string; items: string[] }> = [];
    const known = new Set<string>(PROFILE_FIELDS.map(([key]) => key));
    const source = String(text ?? '').replace(/<\/?user-info>/gi, '');
    const rest = source.replace(/<([a-zA-Z][\w-]*)>([\s\S]*?)<\/\1>/g, (_whole, rawTag: string, body: string) => {
        const key = tagKey(rawTag);
        if (!key) return '';
        const items = key === 'event_timeline' ? timelineItems(body) : listItems(body);
        if (known.has(key)) {
            sections[key] = items;
        } else {
            const existing = extras.find((entry) => entry.key === key);
            if (existing) {
                for (const item of items) if (!existing.items.includes(item)) existing.items.push(item);
            } else {
                extras.push({ key, items });
            }
        }
        return ' ';
    }).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return { rest, sections, extras };
}

function intermediateEntities(data: ReadSyncData): Array<Record<string, unknown>> {
    const out: Array<Record<string, unknown>> = [];
    for (const output of Array.isArray(data?.intermediate_outputs) ? data.intermediate_outputs : []) {
        const entity = output?.data;
        if (entity !== null && typeof entity === 'object' && !Array.isArray(entity)) out.push(entity as Record<string, unknown>);
    }
    return out;
}

/**
 * Structured `meta` profile for the memory panel: the summary line plus the
 * PROFILE_FIELDS lists of the first entity that carries any.
 */
export function profileEntity(data: ReadSyncData): ProfileEntity | undefined {
    const answer = typeof data?.answer === 'string' ? data.answer : '';
    const { rest, sections } = parseProfileSections(answer);
    const values = new Map<string, string[]>();
    const add = (key: string, items: string[]): void => {
        if (items.length === 0) return;
        const list = values.get(key) ?? [];
        for (const item of items) if (!list.includes(item)) list.push(item);
        values.set(key, list);
    };
    let description = '';
    for (const entity of intermediateEntities(data)) {
        for (const [key] of PROFILE_FIELDS) {
            const raw = entity[key];
            add(key, Array.isArray(raw) ? raw.filter(Boolean).map(profileItem) : []);
        }
        if (!description && typeof entity.description === 'string') description = entity.description.trim();
    }
    // Values only present as `<key>...</key>` sections of the answer text.
    for (const [key] of PROFILE_FIELDS) add(key, sections[key] ?? []);
    const fields = PROFILE_FIELDS
        .filter(([key]) => (values.get(key)?.length ?? 0) > 0)
        .map(([key, label]) => ({ key, label, items: values.get(key)! }));
    return rest || fields.length > 0 || description ? { summary: rest, fields, description } : undefined;
}

/**
 * Turn a `meta` read/sync payload into the text injected at session start.
 *
 * The server's `answer` is a `<user-info>` block of inline XML sections and
 * `intermediate_outputs[].data` carries the same structured fields plus the
 * `description`. Both are read, values are de-duplicated (intermediate first,
 * then answer-only items), and no inline XML tag is passed to the model.
 */
export function renderProfile(data: ReadSyncData): string {
    const profile = profileEntity(data) ?? { summary: '', fields: [], description: '' };
    const answer = typeof data?.answer === 'string' ? data.answer : '';
    const { extras } = parseProfileSections(answer);
    const lines: string[] = [];
    if (profile.summary) lines.push(profile.summary);
    const shown = new Set<string>();
    for (const field of profile.fields) {
        for (const item of field.items) shown.add(item);
        lines.push(`${field.label}:\n${field.items.map((item) => `- ${item}`).join('\n')}`);
    }
    // Inline sections that aren't PROFILE_FIELDS (e.g. aliases-name) still
    // carry profile data; render them cleanly unless every value is already shown.
    for (const extra of extras) {
        const items = extra.items.filter((item) => !shown.has(item));
        if (items.length === 0) continue;
        for (const item of items) shown.add(item);
        lines.push(`${sectionLabel(extra.key)}:\n${items.map((item) => `- ${item}`).join('\n')}`);
    }
    if (profile.description) {
        lines.push(`Description:\n${profile.description.split('；').map((line) => `- ${line.trim()}`).filter((line) => line !== '-').join('\n')}`);
    }
    return lines.join('\n\n');
}
