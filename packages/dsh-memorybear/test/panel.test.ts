/**
 * Right-sidebar memory panel rendering without a browser: the built client
 * bundle runs against a stub React with hook state and a mocked Host payload.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import type { MemoryBearClientContext } from '../src/client/types.js';

interface ElementNode {
    type: unknown;
    props: Record<string, any>;
    children: unknown[];
}

function flatten(value: unknown): unknown[] {
    return Array.isArray(value) ? value.flatMap(flatten) : [value];
}

interface Hook {
    state?: unknown;
    deps?: unknown[];
    cleanup?: () => void;
}

let hooks: Hook[] = [];
let cursor = 0;
let dirty = false;
let pendingEffects: Array<() => void> = [];
let payload: unknown;

function createElement(type: unknown, props?: Record<string, any> | null, ...children: unknown[]): unknown {
    const merged: Record<string, any> = { ...(props ?? {}) };
    if (children.length > 0) merged.children = children.length <= 1 ? children[0] : children;
    if (typeof type === 'function') return (type as (props: Record<string, unknown>) => unknown)(merged);
    return { type, props: merged, children: flatten(merged.children) } satisfies ElementNode;
}

function useState<T>(initial: T | (() => T)): [T, (next: T | ((prev: T) => T)) => void] {
    const index = cursor++;
    let hook = hooks[index];
    if (!hook) {
        hook = { state: typeof initial === 'function' ? (initial as () => T)() : initial };
        hooks[index] = hook;
    }
    const set = (next: T | ((prev: T) => T)): void => {
        const value = typeof next === 'function' ? (next as (prev: T) => T)(hook!.state as T) : next;
        if (Object.is(value, hook!.state)) return;
        hook!.state = value;
        dirty = true;
    };
    return [hook.state as T, set];
}

function useEffect(fn: () => void | (() => void), deps?: unknown[]): void {
    const index = cursor++;
    let hook = hooks[index];
    if (!hook) {
        hook = {};
        hooks[index] = hook;
    }
    const prev = hook.deps;
    const changed = prev === undefined || deps === undefined || deps.length !== prev.length || deps.some((value, i) => !Object.is(value, prev[i]));
    if (!changed) return;
    hook.deps = deps;
    pendingEffects.push(() => {
        hook!.cleanup?.();
        const cleanup = fn();
        hook!.cleanup = typeof cleanup === 'function' ? cleanup : undefined;
    });
}

const React = {
    createElement,
    Fragment: 'Fragment',
    useState,
    useEffect,
    useSyncExternalStore: (_subscribe: unknown, get: () => unknown) => get(),
};
const jsxRuntime = {
    jsx: (type: unknown, props: Record<string, any>, key?: unknown) => createElement(type, key === undefined ? props : { ...props, key }),
    jsxs: (type: unknown, props: Record<string, any>, key?: unknown) => createElement(type, key === undefined ? props : { ...props, key }),
    Fragment: 'Fragment',
};

let factory: ((requireModule: (id: string) => unknown) => unknown) | undefined;
const sandbox = {
    window: { __ModuleLoader__: { load: ({ factory: loaded }: { factory: typeof factory }) => { factory = loaded; } } },
    document: undefined,
    console,
    AbortController,
    fetch: async () => ({ status: 200, ok: true, json: async () => payload }),
};
vm.runInNewContext(readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8'), sandbox);
assert.ok(factory, 'client bundle called the module loader');
const mod = factory((id: string) => {
    if (id === 'react') return React;
    if (id === 'react/jsx-runtime') return jsxRuntime;
    throw new Error(`unexpected require ${id}`);
}) as { apply(ctx: MemoryBearClientContext): void };

let Panel: ((props: { t: (key: string) => string }) => unknown) | undefined;
const scope = {
    getSnapshot: () => ({ status: 'ready', writable: true, value: {}, base: {}, user: {}, revision: 1, mode: 'host' }),
    subscribe: () => () => {},
    async mutate() {},
};
const ctx = {
    effect: (effect: () => void | (() => void)) => effect(),
    locale: { register: () => () => {}, bind: () => (key: string) => key },
    inject: (deps: string[], callback: (context: unknown) => void) => {
        assert.equal(JSON.stringify(deps), '["sidebarRightTabs"]');
        callback({
            ...ctx,
            sidebarRightTabs: { register: () => () => {} },
            slots: {
                inject: (name: string, fn: () => void) => { assert.equal(name, 'sidebar.right.pane.tab'); fn(); },
                register: (options: { key: string }, component: unknown) => {
                    assert.equal(options.key, '@redbearai/dsh-memorybear/panel');
                    Panel = component as typeof Panel;
                    return () => {};
                },
            },
        });
    },
    remote: {
        $on: () => () => {},
        credentials: {
            describe: async (refs: string[]) => ({ ok: true, value: { [refs[0]!]: { ref: refs[0]!, configured: true, writable: false, source: 'env' } } }),
            set: async () => ({ ok: true }),
        },
    },
    configForms: { get: () => scope },
    slots: {
        inject: (_name: string, callback: () => void) => { callback(); return () => {}; },
        register: () => () => {},
    },
} as unknown as MemoryBearClientContext;
mod.apply(ctx);
assert.ok(Panel, 'memory panel body registered');

const t = (key: string) => key;
let tree: unknown;

function renderPanel(): void {
    cursor = 0;
    dirty = false;
    assert.ok(Panel);
    tree = Panel({ t });
    const effects = pendingEffects;
    pendingEffects = [];
    for (const run of effects) run();
}

async function loadPanel(next: unknown): Promise<unknown> {
    payload = next;
    hooks = [];
    cursor = 0;
    dirty = false;
    pendingEffects = [];
    renderPanel();
    for (let i = 0; i < 12; i++) {
        await new Promise((resolve) => setTimeout(resolve, 0));
        if (dirty) renderPanel();
    }
    return tree;
}

function find(node: unknown, predicate: (node: ElementNode) => boolean, out: ElementNode[] = []): ElementNode[] {
    if (node === null || node === undefined || typeof node !== 'object') return out;
    if (Array.isArray(node)) {
        for (const child of node) find(child, predicate, out);
        return out;
    }
    const element = node as ElementNode;
    if (predicate(element)) out.push(element);
    for (const child of element.children ?? []) find(child, predicate, out);
    return out;
}

function text(node: unknown): string {
    if (node === null || node === undefined || node === false) return '';
    if (typeof node !== 'object') return String(node);
    return ((node as ElementNode).children ?? []).map(text).join(' ');
}

function panelPayload(profile: unknown): unknown {
    return {
        configured: true,
        profile: { ok: true, data: profile },
        overview: { ok: true, data: {} },
        timeline: { ok: true, data: { items: [] } },
        memory: { ok: true, data: { tags: [], total: 0, active: 0, limit: null } },
        communities: { ok: true, data: [] },
    };
}

function profileSection(current: unknown): ElementNode {
    const sections = find(current, (node) => node.type === 'section' && text(node).includes('panelProfile'));
    assert.equal(sections.length, 1, 'one profile section');
    return sections[0]!;
}

test('a description-only profile renders its description instead of a blank section', async () => {
    const loaded = await loadPanel(panelPayload({
        summary: '',
        fields: [],
        description: '[2026-10-16] 喜欢柯基的设计师；周末去海边',
    }));
    const section = profileSection(loaded);
    assert.match(text(section), /喜欢柯基的设计师/);
    assert.match(text(section), /周末去海边/);
    assert.equal(find(section, (node) => node.type === 'details').length, 0, 'description is shown without a fold');
});

test('profile fields keep the first field open and fold the rest with the description', async () => {
    const loaded = await loadPanel(panelPayload({
        summary: '设计师',
        fields: [
            { key: 'core_facts', label: 'Core facts', items: ['喜欢柯基'] },
            { key: 'goals', label: 'Goals', items: ['学会冲浪'] },
        ],
        description: '周末去海边',
    }));
    const section = profileSection(loaded);
    assert.match(text(section), /喜欢柯基/);
    const fold = find(section, (node) => node.type === 'details')[0];
    assert.ok(fold, 'the remaining field and description are folded');
    assert.match(text(fold), /学会冲浪/);
    assert.match(text(fold), /周末去海边/);
});

test('an empty profile shows the empty hint', async () => {
    const loaded = await loadPanel(panelPayload({ summary: '', fields: [], description: '' }));
    assert.match(text(profileSection(loaded)), /panelEmpty/);
});
