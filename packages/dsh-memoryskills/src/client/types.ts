/**
 * MemorySkills-specific client context: the right sidebar is optional.
 *
 * @module dsh-memoryskills/client/types
 */
import type { ClientContext } from '@redbearai/dsh-memory-core/client';

export interface SidebarTabDefinition {
    id: string;
    kind: string;
    priority: string;
    title: () => unknown;
    guide: Array<{ id: string; order: number; title: () => unknown; description: () => unknown }>;
}

export interface SidebarTabsService {
    register(definition: SidebarTabDefinition): () => void;
}

/** Client context plus the optional right-sidebar service. */
export type MemorySkillsClientContext = ClientContext<{ sidebarRightTabs: SidebarTabsService }>;

/** Context inside the optional sidebar child fiber. */
export type MemorySkillsPanelContext = MemorySkillsClientContext & { sidebarRightTabs: SidebarTabsService };
