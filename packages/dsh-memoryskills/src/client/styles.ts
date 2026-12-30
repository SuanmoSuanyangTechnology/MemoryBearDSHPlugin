/**
 * Inline stylesheet of the configuration page and memory panel. dsh client
 * plugins ship their own CSS this way; the id makes injection idempotent across
 * HMR reloads.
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
    '.ms-panel{display:flex;flex-direction:column;gap:12px;padding:16px 16px 24px;height:100%;overflow:auto;box-sizing:border-box;color:var(--dsw-alias-label-primary);font-size:13px;line-height:1.5;scrollbar-width:thin;scrollbar-color:var(--dsw-alias-border-l2) transparent}',
    '.ms-panel::-webkit-scrollbar{width:8px}',
    '.ms-panel::-webkit-scrollbar-thumb{background:var(--dsw-alias-border-l2);border:2px solid transparent;border-radius:999px;background-clip:content-box}',
    '.ms-panel::-webkit-scrollbar-track{background:transparent}',
    '.ms-panel-head{display:flex;align-items:center;justify-content:space-between;gap:10px}',
    '.ms-panel-brand{display:flex;align-items:center;gap:8px;min-width:0}',
    '.ms-panel-logo{display:block;width:20px;height:20px;flex:none;border-radius:5px;object-fit:cover}',
    '.ms-panel-title{margin:0;font-size:15px;font-weight:600;line-height:1.35}',
    '.ms-refresh{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}',
    '.ms-refresh:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}',
    '.ms-refresh:active{background:var(--dsw-alias-bg-layer-3)}',
    '.ms-panel-tabs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:4px;padding:3px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}',
    '.ms-panel-tabs .ms-filter{height:28px;padding:0 6px;border-radius:7px;font-size:12px;font-weight:500;overflow:hidden;text-overflow:ellipsis}',
    '.ms-filter{font:inherit;font-size:12px;height:26px;padding:0 9px;border:1px solid transparent;border-radius:7px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer;white-space:nowrap}',
    '.ms-filter:hover{color:var(--dsw-alias-label-primary);background:var(--dsw-alias-bg-layer-3)}',
    '.ms-filter[data-active=true]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);border-color:var(--dsw-alias-border-l2)}',
    '.ms-panel-controls{display:flex;flex-wrap:wrap;gap:6px}',
    '.ms-seg{display:inline-flex;gap:2px;max-width:100%;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}',
    '.ms-seg .ms-filter{height:24px;padding:0 8px;border-radius:6px;font-size:11.5px}',
    '.ms-panel-sec{display:flex;flex-direction:column;gap:8px;padding:11px 12px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1)}',
    '.ms-panel-sec-title{margin:0;font-size:12px;font-weight:600;line-height:1.4;color:var(--dsw-alias-label-secondary)}',
    '.ms-stack{display:flex;flex-direction:column;gap:8px;min-width:0}',
    '.ms-card{display:flex;flex-direction:column;gap:5px;padding:10px 11px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2);min-width:0;overflow-wrap:anywhere}',
    '.ms-card>b{font-size:12.5px;font-weight:600;line-height:1.45;color:var(--dsw-alias-label-primary)}',
    '.ms-row-between{display:flex;align-items:flex-start;justify-content:space-between;gap:8px;min-width:0}',
    '.ms-card-title{font-size:12.5px;font-weight:500;line-height:1.55;min-width:0;color:var(--dsw-alias-label-primary)}',
    '.ms-pill{flex:none;padding:1px 7px;border:1px solid var(--dsw-alias-border-l2);border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);font-size:10.5px;font-weight:500;line-height:1.5;white-space:nowrap}',
    '.ms-meta{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary)}',
    '.ms-kv{display:flex;flex-direction:column;gap:2px;min-width:0;padding:7px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2)}',
    '.ms-kv>span:last-child{font-size:12.5px;line-height:1.55;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}',
    '.ms-card .ms-kv{padding:0;border:0;border-radius:0;background:transparent}',
    '.ms-sub{font-size:11px;line-height:1.4;color:var(--dsw-alias-label-tertiary)}',
    '.ms-body{font-size:12.5px;line-height:1.6;color:var(--dsw-alias-label-secondary);white-space:pre-wrap;overflow-wrap:anywhere}',
    '.ms-chips{display:flex;flex-wrap:wrap;gap:6px}',
    '.ms-chip{padding:2px 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.45}',
    '.ms-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}',
    '.ms-tile{display:flex;flex-direction:column;gap:2px;min-width:0;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:9px;background:var(--dsw-alias-bg-layer-2)}',
    '.ms-tile .ms-sub{line-height:1.3;color:var(--dsw-alias-label-tertiary)}',
    '.ms-tile b{font-size:19px;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums}',
    '.ms-dim-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:6px}',
    '.ms-dim{display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;padding:6px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-2)}',
    '.ms-dim .ms-sub{font-size:11.5px;line-height:1.35;overflow-wrap:anywhere;color:var(--dsw-alias-label-secondary)}',
    '.ms-dim b{font-size:13px;font-weight:600;line-height:1.2;font-variant-numeric:tabular-nums;color:var(--dsw-alias-label-primary)}',
    '.ms-bar-row{display:flex;align-items:center;gap:8px;padding:2px 0}',
    '.ms-bar-label{width:76px;flex:none;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--dsw-alias-label-secondary)}',
    '.ms-bar-track{flex:1;height:6px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);overflow:hidden}',
    '.ms-bar-fill{display:block;height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);opacity:.75}',
    '.ms-bar-row .ms-sub{min-width:38px;text-align:right;font-variant-numeric:tabular-nums}',
    '.ms-messages{display:flex;flex-direction:column;gap:6px}',
    '.ms-message{display:flex;flex-direction:column;gap:2px;min-width:0;padding:8px 9px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-3);overflow-wrap:anywhere}',
    '.ms-message[data-role="user"]{background:var(--dsw-alias-bg-layer-2)}',
    '.ms-msg-role{font-size:10px;font-weight:600;letter-spacing:.03em;color:var(--dsw-alias-label-tertiary)}',
    '.ms-pre{margin:0;padding:9px 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-size:11px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere;max-height:260px;overflow:auto;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}',
    '.ms-actions-row{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:2px}',
    '.ms-button{height:28px;padding:0 12px;border:0;border-radius:7px;background:var(--dsw-alias-button-primary-fill,var(--dsw-alias-brand-primary));color:var(--dsw-alias-label-primary-foreground,var(--dsw-alias-bg-base,#fff));font:inherit;font-size:12px;font-weight:500;cursor:pointer}',
    '.ms-button:hover:not(:disabled){opacity:.88}',
    '.ms-button:disabled{opacity:.45;cursor:default}',
    '.ms-reset{font:inherit;font-size:12px;padding:4px 6px;border:0;border-radius:6px;background:0 0;color:var(--dsw-alias-label-secondary);cursor:pointer}',
    '.ms-reset:hover:not(:disabled){background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary)}',
    '.ms-reset:disabled{opacity:.45;cursor:default}',
    '.ms-reset.ms-danger:hover:not(:disabled){background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);color:var(--dsw-alias-state-error-primary)}',
    '.ms-panel .ms-input{width:100%;box-sizing:border-box;height:32px;padding:0 9px;border:1px solid var(--dsw-alias-border-l3);border-radius:7px;background:var(--dsw-alias-bg-layer-3);font:inherit;font-size:12px}',
    '.ms-panel .ms-input:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}',
    '.ms-panel select.ms-input{appearance:none;padding-right:28px;cursor:pointer;background-image:linear-gradient(45deg,transparent 50%,var(--dsw-alias-label-tertiary) 50%),linear-gradient(135deg,var(--dsw-alias-label-tertiary) 50%,transparent 50%);background-position:calc(100% - 15px) 14px,calc(100% - 10px) 14px;background-size:5px 5px,5px 5px;background-repeat:no-repeat}',
    '.ms-panel .ms-empty{margin:0;padding:4px 0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}',
    '.ms-panel .ms-loading{display:flex;align-items:center;gap:8px;padding:6px 2px;color:var(--dsw-alias-label-tertiary)}',
    '.ms-panel .ms-loading::before{content:"";width:12px;height:12px;flex:none;border-radius:50%;border:2px solid var(--dsw-alias-border-l3);border-top-color:var(--dsw-alias-label-secondary);animation:ms-spin .8s linear infinite}',
    '@keyframes ms-spin{to{transform:rotate(360deg)}}',
    '@media (prefers-reduced-motion:reduce){.ms-panel .ms-loading::before{animation:none}}',
    '.ms-panel .ms-error{padding:8px 10px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 30%,transparent);border-radius:8px;background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,transparent);line-height:1.55}',
    '.ms-activity{position:relative;padding-left:12px}',
    '.ms-activity::before{content:"";position:absolute;left:0;top:10px;bottom:10px;width:2px;border-radius:999px;background:var(--dsw-alias-border-l2)}',
    '.ms-card[data-deleted="true"]{opacity:.65}',
].join('');

/** Inject the stylesheet once per document. */
export function installStyles(): void {
    if (typeof document === 'undefined') return;
    const existing = document.querySelector(`style[data-plugin-css=${JSON.stringify(STYLE_ID)}]`);
    if (existing !== null) {
        if (existing.textContent !== CSS) existing.textContent = CSS;
        return;
    }
    const tag = document.createElement('style');
    tag.dataset.plugin = PKG;
    tag.dataset.pluginCss = STYLE_ID;
    tag.textContent = CSS;
    document.head.appendChild(tag);
}
