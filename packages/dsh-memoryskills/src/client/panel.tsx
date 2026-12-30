/**
 * Right-sidebar 记忆 tab: read-only profile, short-term memory, working
 * memory, personality rules, permanent memories and memory activity.
 *
 * @module dsh-memoryskills/client/panel
 */
import { useEffect, useState, type ReactNode } from 'react';
import { fill, type Translate } from '@redbearai/dsh-memory-core/client';
import { ACTIONS_PATH, INSIGHTS_PATH, NS, PANEL_ID, PKG } from './constants.js';
import type { MemorySkillsPanelContext } from './types.js';

declare const __MEMORYSKILLS_ICON__: string;

type Part<T> = { ok: true; data: T } | { ok: false; error: string };

interface PanelBase {
    configured?: boolean;
    missing?: string[];
}

interface SectionState<T> {
    loading: boolean;
    data?: T & PanelBase;
    error?: string;
    disabled?: boolean;
}

interface Profile {
    other_name?: string;
    meta_data?: Record<string, unknown>;
    updated_at?: number;
}

interface Summary {
    user_summary?: string;
    personality?: string;
    core_values?: string;
    one_sentence?: string;
    tags?: string[];
}

interface Insight {
    memory_insight?: string;
    key_findings?: string[];
    behavior_pattern?: string;
    growth_trajectory?: string;
}

interface ShortTermData {
    short_term?: Array<{ message?: string; answer?: string | null; retrieval?: unknown }>;
    entity?: number;
    retrieval_number?: number;
    long_term_number?: number;
}

interface MemoPage {
    items?: Array<Record<string, unknown>>;
    counts?: Record<string, unknown>;
}

interface WorkConversation {
    id?: string;
    title?: string;
    type?: string;
    created_at?: number;
    updated_at?: number;
}

interface WorkConversationPage {
    items?: WorkConversation[];
    page?: { page?: number; pagesize?: number; total?: number; hasnext?: boolean };
}

interface WorkDetail {
    theme?: string;
    summary?: string;
    question?: string[];
    takeaways?: string[];
    info_score?: number;
}

interface PermanentList {
    quota?: { total_memory_limit?: number; permanent_limit?: number; used?: number; remaining?: number };
    items?: Array<{ id?: string; properties?: { statement?: string; is_permanent?: boolean; value_score?: number; created_at?: number } }>;
}

interface ActivityItem {
    id?: string;
    memory_type?: string;
    engine_type?: string;
    name?: string;
    content?: string;
    query?: string;
    search_mode?: string;
    occurred_at?: number;
}

interface ActivityPage {
    items?: ActivityItem[];
}

type PanelTab = 'overview' | 'short' | 'work' | 'personality' | 'permanent' | 'activity';

const TABS: PanelTab[] = ['overview', 'short', 'work', 'personality', 'permanent', 'activity'];
const OLD_PROFILE_FIELDS = ['alias', 'relations', 'goals', 'core_facts', 'interests', 'traits', 'beliefs_or_stances', 'anchors'] as const;
const NEW_PROFILE_FIELDS = ['name', 'age', 'from', 'residence', 'education', 'occupation', 'family', 'religion_or_politics', 'health', 'person', 'group', 'object', 'pet'] as const;
const PERSONALITY_DIMENSIONS = ['expression', 'judgment', 'collaboration', 'emotion_response', 'relationship_boundary', 'commitment_habit'] as const;
const WORK_MESSAGES_PAGE_SIZE = 20;

function isObject(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function display(value: unknown): string {
    if (value === null || value === undefined) return '';
    if (Array.isArray(value)) return value.map((item) => String(item)).filter(Boolean).join(', ');
    if (typeof value === 'object') return JSON.stringify(value);
    return String(value);
}

function hasValue(value: unknown): boolean {
    return Array.isArray(value) ? value.length > 0 : Boolean(value);
}

function formatDate(value: unknown): string {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) {
        const date = new Date(number < 10_000_000_000 ? number * 1000 : number);
        return date.toLocaleString();
    }
    return value === null || value === undefined ? '' : String(value);
}

function formatBytes(value: unknown): string {
    const number = Number(value);
    if (!Number.isFinite(number) || number <= 0) return '';
    if (number < 1024) return `${Math.round(number)} B`;
    if (number < 1024 * 1024) return `${(number / 1024).toFixed(number < 10 * 1024 ? 1 : 0)} KB`;
    return `${(number / (1024 * 1024)).toFixed(1)} MB`;
}

interface MessageAttachment {
    name: string;
    kind: string;
    meta: string;
    url?: string;
    preview?: 'image' | 'audio' | 'video';
}

function messageAttachments(item: Record<string, unknown>, t: Translate): MessageAttachment[] {
    const meta = isObject(item.meta_data) ? item.meta_data : {};
    const raw: unknown[] = [];
    for (const source of [item.files, item.attachments, meta.files, meta.attachments]) {
        if (Array.isArray(source)) raw.push(...source);
    }
    const out: MessageAttachment[] = [];
    const seen = new Set<string>();
    for (const entry of raw) {
        if (!isObject(entry)) continue;
        const name = display(entry.name ?? entry.file_name ?? entry.filename ?? entry.upload_file_id) || t('attach_file');
        const rawType = display(entry.type ?? entry.file_type ?? entry.mime_type ?? '').toLowerCase();
        const mimeType = display(entry.file_type ?? entry.mime_type ?? '').toLowerCase();
        const typeBase = mimeType.split('/')[0] || rawType || 'file';
        const key = `attach_${typeBase}`;
        const label = t(key);
        const kind = label && label !== key ? label : (rawType || t('attach_file'));
        const fileType = display(entry.file_type ?? entry.mime_type);
        const size = formatBytes(entry.size);
        const urlValue = typeof entry.url === 'string' ? entry.url.trim() : '';
        const url = /^https?:\/\//i.test(urlValue) ? urlValue : undefined;
        const preview = typeBase === 'image' || typeBase === 'audio' || typeBase === 'video'
            ? typeBase
            : undefined;
        const dedupeKey = `${display(entry.url)}|${display(entry.upload_file_id)}|${name}`;
        if (seen.has(dedupeKey)) continue;
        seen.add(dedupeKey);
        out.push({ name, kind, meta: [fileType, size].filter(Boolean).join(' · '), url, preview });
    }
    const audioUrl = typeof meta.audio_url === 'string' ? meta.audio_url : (typeof item.audio_url === 'string' ? item.audio_url : '');
    const safeAudioUrl = /^https?:\/\//i.test(audioUrl.trim()) ? audioUrl.trim() : undefined;
    if (safeAudioUrl && !seen.has(safeAudioUrl)) {
        out.push({ name: t('attach_audio'), kind: t('attach_audio'), meta: '', url: safeAudioUrl, preview: 'audio' });
    }
    return out;
}

function MessageAttachmentView({ attachment, t }: { attachment: MessageAttachment; t: Translate }): ReactNode {
    const [previewFailed, setPreviewFailed] = useState(false);
    const url = attachment.url;
    const showImage = url && attachment.preview === 'image' && !previewFailed;
    const showAudio = url && attachment.preview === 'audio' && !previewFailed;
    const showVideo = url && attachment.preview === 'video' && !previewFailed;
    return (
        <div className="ms-attach-wrap">
            {showImage ? (
                <a className="ms-attach-preview" href={url} target="_blank" rel="noopener noreferrer" title={attachment.name}>
                    <img className="ms-attach-image" src={url} alt={attachment.name} loading="lazy" decoding="async" onError={() => setPreviewFailed(true)} />
                </a>
            ) : null}
            {showAudio ? (
                <audio className="ms-attach-audio" controls preload="metadata" src={url} onError={() => setPreviewFailed(true)} />
            ) : null}
            {showVideo ? (
                <video className="ms-attach-video" controls preload="metadata" src={url} onError={() => setPreviewFailed(true)} />
            ) : null}
            <div className="ms-attach">
                <span className="ms-attach-kind">{attachment.kind}</span>
                <span className="ms-attach-body">
                    <span className="ms-attach-name" title={attachment.name}>{attachment.name}</span>
                    {attachment.meta ? <span className="ms-attach-meta">{attachment.meta}</span> : null}
                </span>
                {url ? <a className="ms-attach-open" href={url} target="_blank" rel="noopener noreferrer">{t('panelDownloadAttachment')}</a> : null}
            </div>
        </div>
    );
}

function useSection<T>(section: string, params: Record<string, string | number | undefined>, nonce: number): SectionState<T> {
    const [state, setState] = useState<SectionState<T>>({ loading: true });
    const queryKey = JSON.stringify({ section, params });
    useEffect(() => {
        const controller = new AbortController();
        setState((current) => ({ ...current, loading: true, error: undefined }));
        const sp = new URLSearchParams({ section });
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
        if (tz) sp.set('tz', tz);
        for (const [key, value] of Object.entries(params)) {
            if (value !== undefined) sp.set(key, String(value));
        }
        const load = async (): Promise<void> => {
            try {
                const res = await fetch(`${INSIGHTS_PATH}?${sp.toString()}`, { credentials: 'same-origin', signal: controller.signal });
                if (res.status === 404) {
                    setState({ loading: false, disabled: true });
                    return;
                }
                const body = await res.json().catch(() => undefined) as (T & PanelBase & { error?: string }) | undefined;
                if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
                setState({ loading: false, data: body });
            } catch (error) {
                if (!controller.signal.aborted) {
                    setState({ loading: false, error: String(error instanceof Error ? error.message : error) });
                }
            }
        };
        void load();
        return () => controller.abort();
    }, [queryKey, nonce]);
    return state;
}

async function postAction(action: string, payload: Record<string, unknown> = {}): Promise<unknown> {
    const response = await fetch(ACTIONS_PATH, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
    });
    const body = await response.json().catch(() => undefined) as { ok?: boolean; error?: string } | undefined;
    if (!response.ok || body?.ok === false) throw new Error(body?.error ?? `HTTP ${response.status}`);
    return body;
}

function Section({ title, children }: { title: string; t: Translate; children: ReactNode }): ReactNode {
    return (
        <section className="ms-panel-sec">
            <h4 className="ms-panel-sec-title">{title}</h4>
            {children}
        </section>
    );
}

function PartView<T>({ part, t, children }: { part?: Part<T>; t: Translate; children: (data: T) => ReactNode }): ReactNode {
    if (!part) return null;
    if (!part.ok) return <p className="ms-error">{fill(t('panelPartFailed'), { reason: part.error })}</p>;
    return <>{children(part.data)}</>;
}

function Gate<T>({ state, t, children }: { state: SectionState<T>; t: Translate; children: (data: T & PanelBase) => ReactNode }): ReactNode {
    if (state.loading) return <p className="ms-hint ms-loading">{t('panelLoading')}</p>;
    if (state.disabled) return <p className="ms-hint ms-empty">{t('panelDisabled')}</p>;
    if (state.error) return <p className="ms-error">{fill(t('panelFailed'), { reason: state.error })}</p>;
    if (!state.data) return null;
    if (state.data.configured === false) {
        return <p className="ms-hint ms-empty">{fill(t('panelUnconfigured'), { missing: (state.data.missing ?? []).join(', ') || 'unknown' })}</p>;
    }
    return <>{children(state.data)}</>;
}

function Empty({ text }: { text: string }): ReactNode {
    return <p className="ms-hint ms-empty">{text}</p>;
}

function ProfileView({ profile, t }: { profile: Profile | null | undefined; t: Translate }): ReactNode {
    if (!profile) return <Empty text={t('panelEmpty')} />;
    const meta = isObject(profile.meta_data) ? profile.meta_data : {};
    const fields = OLD_PROFILE_FIELDS.some((key) => hasValue(meta[key])) ? OLD_PROFILE_FIELDS : NEW_PROFILE_FIELDS;
    const items = fields.filter((key) => hasValue(meta[key]));
    const scenes = isObject(meta.domain_specific_info) ? meta.domain_specific_info : {};
    const sceneEntries = Object.entries(scenes).filter(([, value]) => isObject(value));
    if (!profile.other_name && items.length === 0 && sceneEntries.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            {profile.other_name ? <div className="ms-kv"><span className="ms-sub">{t('pf_other_name')}</span><span>{profile.other_name}</span></div> : null}
            {items.map((key) => {
                const text = t(`pf_${key}`);
                return (
                    <div className="ms-kv" key={key}>
                        <span className="ms-sub">{text === `pf_${key}` ? key : text}</span>
                        <span>{display(meta[key])}</span>
                    </div>
                );
            })}
            {sceneEntries.map(([sceneId, rawFields]) => {
                const sceneFields = isObject(rawFields) ? rawFields : {};
                return (
                    <div className="ms-card" key={sceneId}>
                        <b>{sceneId}</b>
                        {Object.entries(sceneFields).map(([fieldKey, rawField]) => {
                            const field = isObject(rawField) ? rawField : {};
                            return (
                                <div className="ms-kv" key={fieldKey}>
                                    <span className="ms-sub">{typeof field.field_label === 'string' ? field.field_label : fieldKey}</span>
                                    <span>{display(field.values)}</span>
                                </div>
                            );
                        })}
                    </div>
                );
            })}
            {profile.updated_at ? <p className="ms-hint">{`${t('panelUpdatedAt')}: ${formatDate(profile.updated_at)}`}</p> : null}
        </div>
    );
}

function SummaryView({ summary, t }: { summary: Summary | null | undefined; t: Translate }): ReactNode {
    if (!summary) return <Empty text={t('panelEmpty')} />;
    const rows: Array<[string, unknown]> = [
        [t('panelUserSummary'), summary.user_summary],
        [t('panelPersonality'), summary.personality],
        [t('panelCoreValues'), summary.core_values],
        [t('panelOneSentence'), summary.one_sentence],
    ];
    const visible = rows.filter(([, value]) => hasValue(value));
    if (visible.length === 0 && !summary.tags?.length) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            {summary.tags?.length ? <div className="ms-chips">{summary.tags.map((tag) => <span className="ms-chip" key={tag}>{tag}</span>)}</div> : null}
            {visible.map(([label, value]) => (
                <div className="ms-kv" key={label}><span className="ms-sub">{label}</span><span>{display(value)}</span></div>
            ))}
        </div>
    );
}

function InsightView({ insight, t }: { insight: Insight | null | undefined; t: Translate }): ReactNode {
    if (!insight) return <Empty text={t('panelEmpty')} />;
    const rows: Array<[string, unknown]> = [
        [t('panelMemoryInsight'), insight.memory_insight],
        [t('panelKeyFindings'), insight.key_findings],
        [t('panelBehaviorPattern'), insight.behavior_pattern],
        [t('panelGrowthTrajectory'), insight.growth_trajectory],
    ];
    const visible = rows.filter(([, value]) => hasValue(value));
    if (visible.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            {visible.map(([label, value]) => (
                <div className="ms-kv" key={label}><span className="ms-sub">{label}</span><span>{display(value)}</span></div>
            ))}
        </div>
    );
}

function InterestsView({ interests, t }: { interests: unknown; t: Translate }): ReactNode {
    const items = Array.isArray(interests) ? interests.filter(isObject) : [];
    if (items.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            {items.map((item, index) => {
                const name = String(item.category_name ?? item.name ?? index + 1);
                const percent = Number(item.percentage) || 0;
                return (
                    <div className="ms-bar-row" key={`${name}-${index}`}>
                        <span className="ms-bar-label">{name}</span>
                        <span className="ms-bar-track"><span className="ms-bar-fill" style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} /></span>
                        <span className="ms-sub">{percent}%</span>
                    </div>
                );
            })}
        </div>
    );
}

function OverviewTab({ t, nonce }: { t: Translate; nonce: number }): ReactNode {
    const state = useSection<{
        profile?: Part<Profile | null>;
        summary?: Part<Summary | null>;
        insight?: Part<Insight | null>;
        interests?: Part<unknown>;
    }>('overview', {}, nonce);
    return (
        <Gate state={state} t={t}>
            {(data) => (
                <>
                    <Section title={t('panelProfile')} t={t}><PartView part={data.profile} t={t}>{(profile) => <ProfileView profile={profile} t={t} />}</PartView></Section>
                    <Section title={t('panelAboutMe')} t={t}><PartView part={data.summary} t={t}>{(summary) => <SummaryView summary={summary} t={t} />}</PartView></Section>
                    <Section title={t('panelMemoryInsight')} t={t}><PartView part={data.insight} t={t}>{(insight) => <InsightView insight={insight} t={t} />}</PartView></Section>
                    <Section title={t('panelInterests')} t={t}><PartView part={data.interests} t={t}>{(interests) => <InterestsView interests={interests} t={t} />}</PartView></Section>
                </>
            )}
        </Gate>
    );
}

function ShortTab({ t, nonce }: { t: Translate; nonce: number }): ReactNode {
    const [scope, setScope] = useState<'current' | 'ended'>('current');
    const [dateType, setDateType] = useState<'all' | 'dated' | 'undated'>('all');
    const state = useSection<{ shortTerm?: Part<ShortTermData>; memos?: Part<MemoPage> }>(
        'short', { scope, date_type: dateType }, nonce,
    );
    return (
        <>
            <div className="ms-panel-controls">
                <div className="ms-seg" role="group">
                    {(['current', 'ended'] as const).map((value) => (
                        <button key={value} type="button" className="ms-filter" data-active={scope === value} onClick={() => setScope(value)}>{t(`memoScope_${value}`)}</button>
                    ))}
                </div>
                <div className="ms-seg" role="group">
                    {(['all', 'dated', 'undated'] as const).map((value) => (
                        <button key={value} type="button" className="ms-filter" data-active={dateType === value} onClick={() => setDateType(value)}>{t(`memoDate_${value}`)}</button>
                    ))}
                </div>
            </div>
            <Gate state={state} t={t}>
                {(data) => (
                    <>
                        <Section title={t('panelShortTerm')} t={t}>
                            <PartView part={data.shortTerm} t={t}>{(short) => <ShortTermView data={short} t={t} />}</PartView>
                        </Section>
                        <Section title={t('panelMemos')} t={t}>
                            <PartView part={data.memos} t={t}>{(memos) => <MemosView data={memos} t={t} />}</PartView>
                        </Section>
                    </>
                )}
            </Gate>
        </>
    );
}

function ShortTermView({ data, t }: { data: ShortTermData | null | undefined; t: Translate }): ReactNode {
    const items = data?.short_term ?? [];
    if (items.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            <div className="ms-tiles">
                <div className="ms-tile"><span className="ms-sub">{t('panelRetrievals')}</span><b>{data?.retrieval_number ?? 0}</b></div>
                <div className="ms-tile"><span className="ms-sub">{t('panelEntities')}</span><b>{data?.entity ?? 0}</b></div>
                <div className="ms-tile"><span className="ms-sub">{t('panelLongTermCandidates')}</span><b>{data?.long_term_number ?? 0}</b></div>
            </div>
            {items.map((item, index) => (
                <div className="ms-card" key={index}>
                    <b>{item.message || t('panelEmpty')}</b>
                    {item.answer ? <span className="ms-body">{item.answer}</span> : null}
                </div>
            ))}
        </div>
    );
}

function MemosView({ data, t }: { data: MemoPage | null | undefined; t: Translate }): ReactNode {
    const items = data?.items ?? [];
    if (items.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            {items.map((memo, index) => {
                const status = typeof memo.status === 'string' ? memo.status : '';
                const dates = [memo.start_date, memo.end_date].filter((value) => value !== null && value !== undefined).map(formatDate).join(' ~ ');
                const meta = [dates, memo.is_time_unspecified ? t('panelTimeUnspecified') : ''].filter(Boolean).join(' · ');
                return (
                    <div className="ms-card" key={String(memo.id ?? index)}>
                        <div className="ms-row-between">
                            <span className="ms-card-title">{String(memo.statement ?? '')}</span>
                            {status ? <span className="ms-pill">{status}</span> : null}
                        </div>
                        {meta ? <span className="ms-meta">{meta}</span> : null}
                    </div>
                );
            })}
        </div>
    );
}

function WorkTab({ t, nonce }: { t: Translate; nonce: number }): ReactNode {
    const state = useSection<{ sources?: Part<Array<Record<string, unknown>>>; conversations?: Part<WorkConversationPage> }>('work', {}, nonce);
    const [selected, setSelected] = useState('');
    const conversations = state.data?.conversations?.ok ? (state.data.conversations.data.items ?? []) : [];
    useEffect(() => {
        if (!selected && conversations[0]?.id) setSelected(conversations[0].id);
    }, [selected, conversations]);
    return (
        <Gate state={state} t={t}>
            {(data) => (
                <>
                    <Section title={t('panelWorkSources')} t={t}>
                        <PartView part={data.sources} t={t}>{(sources) => <WorkSourcesView sources={sources} t={t} />}</PartView>
                    </Section>
                    <Section title={t('panelWorkConversations')} t={t}>
                        <PartView part={data.conversations} t={t}>{(page) => {
                            const items = page.items ?? [];
                            if (items.length === 0) return <Empty text={t('panelEmpty')} />;
                            return (
                                <div className="ms-stack">
                                    <div className="ms-select-wrap">
                                        <select className="ms-select" value={selected} onChange={(event) => setSelected(event.target.value)}>
                                            {items.map((item) => (
                                                <option key={item.id} value={item.id}>{item.title || t('panelUntitled')}</option>
                                            ))}
                                        </select>
                                    </div>
                                    {selected ? <WorkConversationView key={selected} id={selected} t={t} nonce={nonce} /> : null}
                                </div>
                            );
                        }}</PartView>
                    </Section>
                </>
            )}
        </Gate>
    );
}

function WorkSourcesView({ sources, t }: { sources: Array<Record<string, unknown>> | null | undefined; t: Translate }): ReactNode {
    const list = Array.isArray(sources) ? sources : [];
    if (list.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-chips">
            {list.map((source, index) => (
                <span className="ms-chip" key={String(source.source ?? index)}>
                    {`${String(source.source ?? '')} · ${String(source.message_count ?? 0)}`}
                </span>
            ))}
        </div>
    );
}

function WorkConversationView({ id, t, nonce }: { id: string; t: Translate; nonce: number }): ReactNode {
    const [page, setPage] = useState(1);
    const messagesState = useSection<{ messages?: unknown }>('work-messages', {
        conversation_id: id,
        page,
        pagesize: WORK_MESSAGES_PAGE_SIZE,
    }, nonce);
    const detailState = useSection<{ detail?: WorkDetail | null }>('work-detail', { conversation_id: id }, nonce);
    return (
        <div className="ms-stack">
            <div className="ms-card">
                <b>{t('panelWorkMessages')}</b>
                <Gate state={messagesState} t={t}>
                    {(data) => {
                        const raw = data.messages;
                        const messages = Array.isArray(raw) ? raw : (isObject(raw) && Array.isArray(raw.items) ? raw.items : []);
                        const meta = isObject(raw) && isObject(raw.page) ? raw.page : undefined;
                        const total = typeof meta?.total === 'number' ? meta.total : undefined;
                        const pages = total !== undefined ? Math.max(1, Math.ceil(total / WORK_MESSAGES_PAGE_SIZE)) : undefined;
                        const hasNext = typeof meta?.hasnext === 'boolean'
                            ? meta.hasnext
                            : total !== undefined
                                ? page * WORK_MESSAGES_PAGE_SIZE < total
                                : messages.length >= WORK_MESSAGES_PAGE_SIZE;
                        if (messages.length === 0 && page === 1) return <Empty text={t('panelEmpty')} />;
                        return (
                            <div className="ms-stack">
                                {messages.length === 0 ? <Empty text={t('panelEmpty')} /> : (
                                    <div className="ms-messages">
                                        {messages.map((message, index) => {
                                            const item = isObject(message) ? message : {};
                                            const role = String(item.role ?? '');
                                            const attachments = messageAttachments(item, t);
                                            return (
                                                <div className="ms-message" key={index} data-role={role}>
                                                    <span className="ms-msg-role">{role}</span>
                                                    {String(item.content ?? '') ? <span>{display(item.content)}</span> : null}
                                                    {attachments.length > 0 ? (
                                                        <div className="ms-attach-list" role="group" aria-label={t('panelAttachments')}>
                                                            {attachments.map((attachment, attachmentIndex) => (
                                                                <MessageAttachmentView
                                                                    key={`${attachment.name}-${attachmentIndex}`}
                                                                    attachment={attachment}
                                                                    t={t}
                                                                />
                                                            ))}
                                                        </div>
                                                    ) : null}
                                                </div>
                                            );
                                        })}
                                    </div>
                                )}
                                <div className="ms-pager">
                                    <div className="ms-pager-info">
                                        <span className="ms-sub">
                                            {pages
                                                ? fill(t('panelPageOf'), { page, pages })
                                                : fill(t('panelPage'), { page })}
                                        </span>
                                        {total !== undefined ? <span className="ms-sub">{fill(t('panelMessageTotal'), { n: total })}</span> : null}
                                    </div>
                                    <div className="ms-pager-actions">
                                        <button type="button" className="ms-pager-btn" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>{t('panelPrevPage')}</button>
                                        <button type="button" className="ms-pager-btn" disabled={!hasNext} onClick={() => setPage((value) => value + 1)}>{t('panelNextPage')}</button>
                                    </div>
                                </div>
                            </div>
                        );
                    }}
                </Gate>
            </div>
            <div className="ms-card">
                <b>{t('panelWorkDetail')}</b>
                <Gate state={detailState} t={t}>
                    {(data) => <WorkDetailView detail={data.detail} t={t} />}
                </Gate>
            </div>
        </div>
    );
}

function WorkDetailView({ detail, t }: { detail: WorkDetail | null | undefined; t: Translate }): ReactNode {
    if (!detail) return <Empty text={t('panelEmpty')} />;
    const rows: Array<[string, unknown]> = [
        [t('panelWorkTheme'), detail.theme],
        [t('panelWorkSummary'), detail.summary],
        [t('panelWorkQuestions'), detail.question],
        [t('panelWorkTakeaways'), detail.takeaways],
        [t('panelWorkScore'), detail.info_score],
    ];
    const visible = rows.filter(([, value]) => hasValue(value));
    if (visible.length === 0) return <Empty text={t('panelEmpty')} />;
    return (
        <div className="ms-stack">
            {visible.map(([label, value]) => (
                <div className="ms-kv" key={label}><span className="ms-sub">{label}</span><span>{display(value)}</span></div>
            ))}
        </div>
    );
}

function entriesOf(data: unknown): Array<Record<string, unknown>> {
    if (Array.isArray(data)) return data.filter(isObject);
    if (!isObject(data)) return [];
    const sharedBatch = typeof data.batch_id === 'string' ? data.batch_id : undefined;
    for (const key of ['entries', 'items', 'pending', 'rules']) {
        if (Array.isArray(data[key])) {
            return (data[key] as unknown[]).filter(isObject).map((entry) => (
                sharedBatch && entry.batch_id === undefined ? { ...entry, batch_id: sharedBatch } : entry
            ));
        }
    }
    return [];
}

interface PersonalityWord {
    id: string;
    word: string;
    dimension: string;
}

function personalityWords(data: unknown): PersonalityWord[] {
    if (!isObject(data) || !Array.isArray(data.words)) return [];
    const out: PersonalityWord[] = [];
    for (const item of data.words) {
        if (!isObject(item)) continue;
        const id = typeof item.id === 'string' ? item.id : typeof item.entry_id === 'string' ? item.entry_id : '';
        if (!id) continue;
        out.push({
            id,
            word: typeof item.word === 'string' ? item.word : '',
            dimension: typeof item.dimension === 'string' ? item.dimension : '',
        });
    }
    return out;
}

function dimensionLabel(t: Translate, dimension: string): string {
    if (!dimension) return '';
    const key = `pd_${dimension}`;
    const label = t(key);
    return label && label !== key ? label : dimension.replace(/_/g, ' ');
}

function PersonalityDimensions({ dimensions, t }: { dimensions: Record<string, unknown>; t: Translate }): ReactNode {
    return (
        <div className="ms-dim-grid">
            {PERSONALITY_DIMENSIONS.map((key) => (
                <div className="ms-dim" key={key}>
                    <span className="ms-sub">{dimensionLabel(t, key)}</span>
                    <b>{Number(dimensions[key]) || 0}</b>
                </div>
            ))}
        </div>
    );
}

function normalizedPersonalityEntry(detail: Record<string, unknown>, entryId: string, batchId?: string): Record<string, unknown> {
    const id = typeof detail.id === 'string' && detail.id
        ? detail.id
        : typeof detail.entry_id === 'string' && detail.entry_id
            ? detail.entry_id
            : entryId;
    return {
        ...detail,
        id,
        ...(batchId ? { batch_id: typeof detail.batch_id === 'string' && detail.batch_id ? detail.batch_id : batchId } : {}),
    };
}

function PersonalityEntry({
    entry, mode, t, onChanged,
}: {
    entry: Record<string, unknown>;
    mode: 'active' | 'pending';
    t: Translate;
    onChanged: () => void;
}): ReactNode {
    const id = typeof entry.id === 'string' ? entry.id : '';
    const [rule, setRule] = useState(display(entry.ai_interaction_rule));
    const [scope, setScope] = useState(display(entry.applicable_scope));
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | undefined>();
    const call = async (action: string, payload: Record<string, unknown>): Promise<void> => {
        if (busy) return;
        setBusy(true);
        setError(undefined);
        try {
            await postAction(action, payload);
            onChanged();
        } catch (cause) {
            setError(String(cause instanceof Error ? cause.message : cause));
        } finally {
            setBusy(false);
        }
    };
    const deleted = entry.status === 'deleted' || entry.deleted === true;
    const pending = mode === 'pending';
    const dimension = display(entry.dimension);
    return (
        <div className="ms-card" data-deleted={deleted ? 'true' : undefined}>
            <b>{[dimension ? dimensionLabel(t, dimension) : '', entry.word].filter(Boolean).join(' · ') || String(entry.name ?? t('panelUntitled'))}</b>
            {entry.formation_basis ? (
                <div className="ms-kv">
                    <span className="ms-sub">{t('panelFormationBasis')}</span>
                    <span>{display(entry.formation_basis)}</span>
                </div>
            ) : null}
            <label className="ms-kv">
                <span className="ms-sub">{t('panelRule')}</span>
                <input className="ms-input" value={rule} disabled={busy} onChange={(event) => setRule(event.target.value)} />
            </label>
            <label className="ms-kv">
                <span className="ms-sub">{t('panelScope')}</span>
                <input className="ms-input" value={scope} disabled={busy} onChange={(event) => setScope(event.target.value)} />
            </label>
            {pending ? (
                <div className="ms-actions-row">
                    <button type="button" className="ms-button" disabled={busy || !id || !rule.trim() || !scope.trim()} onClick={() => void call('personality-confirm', {
                        entry_id: id, ai_interaction_rule: rule.trim(), applicable_scope: scope.trim(),
                    })}>{t('panelConfirm')}</button>
                    <button type="button" className="ms-reset ms-danger" disabled={busy || !id || typeof entry.batch_id !== 'string' || !entry.batch_id} onClick={() => void call('personality-reject', {
                        entry_id: id, batch_id: String(entry.batch_id),
                    })}>{t('panelReject')}</button>
                </div>
            ) : (
                <div className="ms-actions-row">
                    {deleted ? (
                        <button type="button" className="ms-button" disabled={busy || !id} onClick={() => void call('personality-restore', { entry_id: id })}>{t('panelRestore')}</button>
                    ) : (
                        <>
                            <button type="button" className="ms-button" disabled={busy || !id || (!rule.trim() && !scope.trim())} onClick={() => void call('personality-update', {
                                entry_id: id,
                                ...(rule.trim() ? { ai_interaction_rule: rule.trim() } : {}),
                                ...(scope.trim() ? { applicable_scope: scope.trim() } : {}),
                            })}>{t('panelSave')}</button>
                            <button type="button" className="ms-reset ms-danger" disabled={busy || !id} onClick={() => void call('personality-delete', { entry_id: id })}>{t('panelDelete')}</button>
                        </>
                    )}
                </div>
            )}
            {error ? <p className="ms-error">{fill(t('panelActionFailed'), { reason: error })}</p> : null}
        </div>
    );
}

function PersonalityEntryLoader({
    entryId, batchId, word, dimension, mode, t, nonce, onChanged,
}: {
    entryId: string;
    batchId?: string;
    word: string;
    dimension: string;
    mode: 'active' | 'pending';
    t: Translate;
    nonce: number;
    onChanged: () => void;
}): ReactNode {
    const section = mode === 'pending' ? 'personality-pending-entry' : 'personality-entry';
    const params = mode === 'pending' ? { entry_id: entryId, batch_id: batchId ?? '' } : { entry_id: entryId };
    const state = useSection<{ entry?: Part<Record<string, unknown>> }>(section, params, nonce);
    const heading = [dimension ? dimensionLabel(t, dimension) : '', word].filter(Boolean).join(' · ') || t('panelUntitled');
    if (state.loading) {
        return <div className="ms-card"><b>{heading}</b><p className="ms-hint ms-loading">{t('panelLoading')}</p></div>;
    }
    if (state.disabled) {
        return <div className="ms-card"><b>{heading}</b><p className="ms-hint ms-empty">{t('panelDisabled')}</p></div>;
    }
    if (state.error) {
        return <div className="ms-card"><b>{heading}</b><p className="ms-error">{fill(t('panelPartFailed'), { reason: state.error })}</p></div>;
    }
    if (state.data?.configured === false) {
        return (
            <div className="ms-card">
                <b>{heading}</b>
                <p className="ms-hint ms-empty">{fill(t('panelUnconfigured'), { missing: (state.data.missing ?? []).join(', ') || 'unknown' })}</p>
            </div>
        );
    }
    const part = state.data?.entry;
    if (!part || !part.ok) {
        return (
            <div className="ms-card">
                <b>{heading}</b>
                <p className="ms-error">{fill(t('panelPartFailed'), { reason: part?.error ?? t('panelEmpty') })}</p>
            </div>
        );
    }
    return (
        <PersonalityEntry
            key={`${entryId}-${nonce}`}
            entry={normalizedPersonalityEntry(part.data, entryId, mode === 'pending' ? batchId : undefined)}
            mode={mode}
            t={t}
            onChanged={onChanged}
        />
    );
}

function PersonalityActiveView({ data, t, nonce, onChanged }: {
    data: unknown;
    t: Translate;
    nonce: number;
    onChanged: () => void;
}): ReactNode {
    const entries = entriesOf(data);
    if (entries.length > 0) {
        return (
            <div className="ms-stack">
                {entries.map((entry, index) => (
                    <PersonalityEntry key={String(entry.id ?? index)} entry={entry} mode="active" t={t} onChanged={onChanged} />
                ))}
            </div>
        );
    }
    if (!isObject(data)) return <Empty text={t('panelEmpty')} />;
    const dimensions = isObject(data.dimensions) ? data.dimensions : undefined;
    const words = personalityWords(data);
    if (!dimensions && words.length === 0) return <Empty text={t('panelEmpty')} />;
    if (words.length === 0) return <Empty text={t('panelPersonalityNoActive')} />;
    const total = dimensions ? PERSONALITY_DIMENSIONS.reduce((sum, key) => sum + (Number(dimensions[key]) || 0), 0) : 0;
    return (
        <div className="ms-stack">
            {dimensions && total > 0 ? (
                <>
                    <span className="ms-sub">{t('panelPersonalityDims')}</span>
                    <PersonalityDimensions dimensions={dimensions} t={t} />
                </>
            ) : null}
            <span className="ms-sub">{t('panelPersonalityActive')}</span>
            {words.map((word) => (
                <PersonalityEntryLoader
                    key={word.id}
                    entryId={word.id}
                    word={word.word}
                    dimension={word.dimension}
                    mode="active"
                    t={t}
                    nonce={nonce}
                    onChanged={onChanged}
                />
            ))}
        </div>
    );
}

function PersonalityPendingView({ data, t, nonce, onChanged }: {
    data: unknown;
    t: Translate;
    nonce: number;
    onChanged: () => void;
}): ReactNode {
    const entries = entriesOf(data);
    if (entries.length > 0) {
        return (
            <div className="ms-stack">
                {entries.map((entry, index) => (
                    <PersonalityEntry key={String(entry.id ?? index)} entry={entry} mode="pending" t={t} onChanged={onChanged} />
                ))}
            </div>
        );
    }
    const words = personalityWords(data);
    const batchId = isObject(data) && typeof data.batch_id === 'string' ? data.batch_id : '';
    if (words.length === 0 || !batchId) return <Empty text={t('panelPersonalityNoPending')} />;
    return (
        <div className="ms-stack">
            {words.map((word) => (
                <PersonalityEntryLoader
                    key={word.id}
                    entryId={word.id}
                    batchId={batchId}
                    word={word.word}
                    dimension={word.dimension}
                    mode="pending"
                    t={t}
                    nonce={nonce}
                    onChanged={onChanged}
                />
            ))}
        </div>
    );
}

function PersonalityTab({ t, nonce, onChanged }: { t: Translate; nonce: number; onChanged: () => void }): ReactNode {
    const state = useSection<{ personality?: Part<unknown>; pending?: Part<unknown> }>('personality', {}, nonce);
    return (
        <Gate state={state} t={t}>
            {(data) => (
                <>
                    <Section title={t('panelPersonalityRules')} t={t}><PartView part={data.personality} t={t}>{(value) => <PersonalityActiveView data={value} t={t} nonce={nonce} onChanged={onChanged} />}</PartView></Section>
                    <Section title={t('panelPersonalityPending')} t={t}><PartView part={data.pending} t={t}>{(value) => <PersonalityPendingView data={value} t={t} nonce={nonce} onChanged={onChanged} />}</PartView></Section>
                </>
            )}
        </Gate>
    );
}

function PermanentTab({ t, nonce, onChanged }: { t: Translate; nonce: number; onChanged: () => void }): ReactNode {
    const state = useSection<{ permanent?: PermanentList }>('permanent', {}, nonce);
    const [busyId, setBusyId] = useState<string | undefined>();
    const [error, setError] = useState<string | undefined>();
    const unmark = async (id: string | undefined): Promise<void> => {
        if (!id || busyId) return;
        if (typeof window !== 'undefined' && typeof window.confirm === 'function' && !window.confirm(t('panelConfirmUnmark'))) return;
        setBusyId(id);
        setError(undefined);
        try {
            await postAction('permanent-unmark', { node_id: id });
            onChanged();
        } catch (cause) {
            setError(String(cause instanceof Error ? cause.message : cause));
        } finally {
            setBusyId(undefined);
        }
    };
    return (
        <Gate state={state} t={t}>
            {(data) => {
                const permanent = data.permanent ?? {};
                const quota = permanent.quota ?? {};
                const items = permanent.items ?? [];
                return (
                    <>
                        {error ? <p className="ms-error">{fill(t('panelActionFailed'), { reason: error })}</p> : null}
                        <Section title={t('panelPermanentQuota')} t={t}>
                            <div className="ms-tiles">
                                <div className="ms-tile"><span className="ms-sub">{t('panelPermanentUsed')}</span><b>{quota.used ?? 0}</b></div>
                                <div className="ms-tile"><span className="ms-sub">{t('panelPermanentRemaining')}</span><b>{quota.remaining ?? 0}</b></div>
                                <div className="ms-tile"><span className="ms-sub">{t('panelPermanentLimit')}</span><b>{quota.permanent_limit ?? 0}</b></div>
                            </div>
                        </Section>
                        <Section title={t('panelPermanentList')} t={t}>
                            {items.length === 0 ? <Empty text={t('panelEmpty')} /> : (
                                <div className="ms-stack">
                                    {items.map((item, index) => {
                                        const properties = item.properties ?? {};
                                        return (
                                            <div className="ms-card" key={item.id ?? index}>
                                                <span>{properties.statement ?? ''}</span>
                                                <span className="ms-sub">{`${t('panelValueScore')}: ${properties.value_score ?? '-'}${properties.created_at ? ` · ${formatDate(properties.created_at)}` : ''}`}</span>
                                                <button type="button" className="ms-reset ms-danger" disabled={busyId === item.id || !item.id} onClick={() => void unmark(item.id)}>
                                                    {t('panelUnmark')}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </Section>
                    </>
                );
            }}
        </Gate>
    );
}

function ActivityTab({ t, nonce }: { t: Translate; nonce: number }): ReactNode {
    const state = useSection<{ activity?: ActivityPage }>('activity', { pagesize: 20 }, nonce);
    return (
        <Gate state={state} t={t}>
            {(data) => {
                const items = data.activity?.items ?? [];
                if (items.length === 0) return <Empty text={t('panelEmpty')} />;
                return (
                    <div className="ms-stack">
                        {items.map((item, index) => (
                            <div className="ms-card ms-activity" key={item.id ?? index}>
                                <b>{[item.name, item.search_mode].filter(Boolean).join(' · ') || item.query || item.engine_type || item.memory_type || t('panelUntitled')}</b>
                                {item.content ? <span className="ms-body">{item.content}</span> : null}
                                {item.occurred_at ? <span className="ms-sub">{formatDate(item.occurred_at)}</span> : null}
                            </div>
                        ))}
                    </div>
                );
            }}
        </Gate>
    );
}

/** Sidebar 记忆 tab body. */
export function MemoryPanel({ t }: { t: Translate }): ReactNode {
    const [tab, setTab] = useState<PanelTab>('overview');
    const [nonce, setNonce] = useState(0);
    const refresh = (): void => setNonce((value) => value + 1);
    return (
        <div className="ms-panel">
            <div className="ms-panel-head">
                <div className="ms-panel-brand">
                    <img className="ms-panel-logo" src={__MEMORYSKILLS_ICON__} alt="" aria-hidden="true" />
                    <h3 className="ms-panel-title">{t('panelTitle')}</h3>
                </div>
                <button type="button" className="ms-refresh" onClick={refresh}>{t('panelRefresh')}</button>
            </div>
            <div className="ms-panel-tabs" role="tablist">
                {TABS.map((name) => (
                    <button key={name} type="button" role="tab" className="ms-filter" data-active={tab === name} onClick={() => setTab(name)}>
                        {t(`tab_${name}`)}
                    </button>
                ))}
            </div>
            {tab === 'overview' ? <OverviewTab t={t} nonce={nonce} /> : null}
            {tab === 'short' ? <ShortTab t={t} nonce={nonce} /> : null}
            {tab === 'work' ? <WorkTab t={t} nonce={nonce} /> : null}
            {tab === 'personality' ? <PersonalityTab t={t} nonce={nonce} onChanged={refresh} /> : null}
            {tab === 'permanent' ? <PermanentTab t={t} nonce={nonce} onChanged={refresh} /> : null}
            {tab === 'activity' ? <ActivityTab t={t} nonce={nonce} /> : null}
        </div>
    );
}

/** Register the 记忆 tab in the right sidebar (guide entry + body). */
export function applyPanel(ctx: MemorySkillsPanelContext): void {
    const t = ctx.locale.bind(NS);
    ctx.effect(() => ctx.sidebarRightTabs.register({
        id: PANEL_ID,
        kind: 'memoryskills',
        priority: 'extension',
        title: () => t('panelTitle'),
        guide: [{ id: 'open', order: 61, title: () => t('panelTitle'), description: () => t('panelGuide') }],
    }), `${PKG}: panel type`);
    ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({
        name: 'sidebar.right.pane.tab',
        key: PANEL_ID,
        locale: NS,
    }, MemoryPanel)), `${PKG}: panel body`);
}
