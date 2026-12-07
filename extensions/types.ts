import type { ComponentType } from 'react';

/**
 * Who may use a module: users with an app role, admins only, or everyone ('public': no login
 * and no management API needed, like the standalone editors).
 * Admins meet every requirement, as they do for study permissions.
 */
export type ModuleRequirement =
    | { appName: string; role: string }
    | 'admin'
    | 'public';

/**
 * An admin tool that a platform copy plugs in through `extensions/registry.ts`.
 * The module's pages live in the copy under `app/(default)/tools/<module>/`.
 */
export interface AdminModule {
    /** Unique, stable ID; used by `requireModuleAccess(id)`. */
    id: string;
    title: string;
    description: string;
    /** Where the home-page card links to, usually `/tools/<module>`. */
    href: string;
    /** Rendered on the home-page card, like the components in `components/tool-icons`. */
    icon: ComponentType<{ size: 'md' | 'lg' }>;
    requires: ModuleRequirement;
}
