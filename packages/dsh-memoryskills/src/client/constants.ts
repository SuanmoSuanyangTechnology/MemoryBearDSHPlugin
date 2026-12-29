/**
 * Constants of the browser half.
 *
 * @module dsh-memoryskills/client/constants
 */
/** Package name: the key of this bundle's `plugins.bundle.config` entry. */
export const PKG = '@redbearai/dsh-memoryskills';

/** Config form namespace = the Host profile entry id (cordis.patch.yml). */
export const SETTINGS_NS = 'memoryskills-memory';

/** Locale dictionary namespace. */
export const NS = 'memoryskills';

/** Credential reference used when the entry names none (`Config.apiKeyEnv` default). */
export const DEFAULT_KEY_REF = 'MEMORYSKILLS_API_KEY';

/** Portal used when the field is empty (`DEFAULT_PORTAL` in the Host half). */
export const DEFAULT_PORTAL = 'https://memoryskills.redbearai.com';

/** Stylesheet id, also the dedupe key. */
export const STYLE_ID = `${PKG}/config.css`;

/** Right-sidebar tab type id; also the slot key its body registers under. */
export const PANEL_ID = `${PKG}/panel`;

/** Host route exposing the read-only memory panel and write-quota views. */
export { INSIGHTS_PATH } from '../constants.js';

/** Host route for MemorySkills write actions from the panel. */
export { ACTIONS_PATH } from '../constants.js';
