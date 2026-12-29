/**
 * Inline stylesheet of the configuration page. dsh client plugins ship their
 * own CSS this way; the id makes injection idempotent across HMR reloads.
 *
 * @module dsh-memoryskills/client/styles
 */
import { PKG, STYLE_ID } from './constants.js';

const CSS = [
    '.ms-cfg{display:flex;flex-direction:column;gap:20px;color:var(--dsw-alias-label-primary);font-size:13px}',
    '.ms-group{display:flex;flex-direction:column}',
    '.ms-group-title{font-size:16px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-primary);margin:0 0 6px}',
    '.ms-field{display:flex;flex-direction:column;gap:6px;padding:12px 0}',
    '.ms-field+.ms-field{border-top:.5px solid var(--dsw-alias-border-l2)}',
    '.ms-head{display:flex;align-items:center;gap:8px}',
    '.ms-label{flex:1;font-weight:500;line-height:1.5}',
    '.ms-reset{font:inherit;font-size:12px;background:0 0;border:0;padding:0;cursor:pointer;color:var(--dsw-alias-label-secondary)}',
    '.ms-reset:hover{color:var(--dsw-alias-label-primary)}',
    '.ms-badge{font-size:11px;padding:1px 6px;border-radius:4px;background:var(--dsw-alias-bg-layer-4);color:var(--dsw-alias-label-secondary)}',
    '.ms-input{height:34px;border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 12px;font:inherit;font-size:13px}',
    '.ms-input:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}',
    '.ms-input:disabled{color:var(--dsw-alias-label-tertiary)}',
    '.ms-input[aria-invalid=true]{border-color:var(--dsw-alias-state-error-primary)}',
    '.ms-hint{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
    '.ms-link{font-size:12px;color:var(--dsw-alias-brand-primary);text-decoration:none;align-self:flex-start}',
    '.ms-link:hover{text-decoration:underline}',
    '.ms-error{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-state-error-primary)}',
    '.ms-ok{margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary)}',
    '.ms-actions{display:flex;align-items:center;gap:12px}',
    '.ms-check{display:inline-flex;align-items:center;gap:8px;cursor:pointer}',
    '.ms-checks{display:flex;flex-wrap:wrap;gap:16px;padding:4px 0}',
    '.ms-save{height:32px;padding:0 16px;border-radius:8px;border:0;font:inherit;font-size:13px;cursor:pointer;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base,#fff))}',
    '.ms-save:disabled{opacity:.5;cursor:default}',
    '.ms-quota-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.ms-quota-card{padding:12px;border-radius:10px;background:var(--dsw-alias-bg-layer-2);display:flex;flex-direction:column;gap:4px}',
    '.ms-quota-main{display:flex;align-items:baseline;gap:8px}',
    '.ms-quota-main b{font-size:22px;line-height:1.2;color:var(--dsw-alias-label-primary)}',
    '.ms-quota-main span{font-size:12px;color:var(--dsw-alias-label-secondary)}',
    // Right-sidebar memory panel
    '.ms-panel{display:flex;flex-direction:column;gap:12px;padding:16px;height:100%;overflow:auto;box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:13px}',
    '.ms-panel-head{display:flex;align-items:center;justify-content:space-between;gap:8px}',
    '.ms-panel-title{margin:0;font-size:16px;font-weight:600}',
    '.ms-panel-tabs,.ms-panel-controls{display:flex;flex-wrap:wrap;gap:6px}',
    '.ms-filter{font:inherit;font-size:12px;height:26px;padding:0 10px;border:0;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);cursor:pointer}',
    '.ms-filter[data-active=true]{background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base,#fff))}',
    '.ms-refresh{font:inherit;font-size:12px;height:26px;padding:0 10px;border:0;border-radius:999px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary);cursor:pointer}',
    '.ms-refresh:hover{background:var(--dsw-alias-bg-layer-3)}',
    '.ms-panel-sec{display:flex;flex-direction:column;gap:8px}',
    '.ms-panel-sec-title{margin:0;font-size:12px;font-weight:600;letter-spacing:.02em;color:var(--dsw-alias-label-tertiary)}',
    '.ms-stack{display:flex;flex-direction:column;gap:10px}',
    '.ms-card{display:flex;flex-direction:column;gap:4px;padding:12px;border-radius:12px;background:var(--dsw-alias-bg-layer-2);min-width:0}',
    '.ms-kv{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.ms-sub{font-size:11px;color:var(--dsw-alias-label-tertiary)}',
    '.ms-body{font-size:12px;line-height:1.5;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}',
    '.ms-chips{display:flex;flex-wrap:wrap;gap:6px}',
    '.ms-chip{font-size:11px;padding:2px 8px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary)}',
    '.ms-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
    '.ms-tile{display:flex;flex-direction:column;gap:2px;padding:10px;border-radius:10px;background:var(--dsw-alias-bg-layer-2)}',
    '.ms-tile b{font-size:18px;line-height:1.2}',
    '.ms-bar-row{display:flex;align-items:center;gap:8px}',
    '.ms-bar-label{width:64px;flex:none;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.ms-bar-track{flex:1;height:8px;border-radius:4px;background:var(--dsw-alias-bg-layer-3);overflow:hidden}',
    '.ms-bar-fill{display:block;height:100%;border-radius:4px;background:var(--dsw-alias-brand-primary)}',
    '.ms-messages{display:flex;flex-direction:column;gap:8px}',
    '.ms-message{display:flex;flex-direction:column;gap:2px;padding:8px;border-radius:8px;background:var(--dsw-alias-bg-layer-3);min-width:0;overflow-wrap:anywhere}',
    '.ms-pre{margin:0;padding:10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);font-size:11px;line-height:1.5;white-space:pre-wrap;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}',
    '.ms-actions-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
    '.ms-button{font:inherit;font-size:12px;height:26px;padding:0 12px;border:0;border-radius:999px;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base,#fff));cursor:pointer}',
    '.ms-button:disabled{opacity:.5;cursor:default}',
    '.ms-panel .ms-input{width:100%;box-sizing:border-box;font:inherit;font-size:12px}',
    '.ms-panel .ms-reset:disabled{opacity:.5;cursor:default}',
].join('');

/** Inject the stylesheet once per document. */
export function installStyles(): void {
    if (typeof document === 'undefined') return;
    if (document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_ID)}]`) !== null) return;
    const tag = document.createElement('style');
    tag.dataset.plugin = PKG;
    tag.dataset.pluginCss = STYLE_ID;
    tag.textContent = CSS;
    document.head.appendChild(tag);
}
