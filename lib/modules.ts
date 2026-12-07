import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { modules } from '@/extensions/registry';
import type { AdminModule, ModuleRequirement } from '@/extensions/types';
import { fetchPermissionsForToken } from '@/utils/server/fetch-permissions';
import type { ManagementUserAppRole } from './data/userManagementAPI';

type Access = 'logged-out' | 'denied' | 'allowed';

export const getModule = (moduleId: string): AdminModule => {
    const mod = modules.find((m) => m.id === moduleId);
    if (!mod) {
        throw new Error(`Unknown admin module "${moduleId}": add it to extensions/registry.ts`);
    }
    return mod;
}

/** The module whose pages contain `pathname`, if any; the most specific `href` wins. */
export const findModuleForPath = (pathname: string): AdminModule | undefined => {
    let match: AdminModule | undefined;
    let matchLength = -1;
    for (const m of modules) {
        const href = m.href.replace(/\/+$/, '');
        if ((pathname === href || pathname.startsWith(href + '/')) && href.length > matchLength) {
            match = m;
            matchLength = href.length;
        }
    }
    return match;
}

export const meetsRequirement = (
    user: { isAdmin: boolean; appRoles?: Array<ManagementUserAppRole> | null },
    requires: ModuleRequirement,
): boolean => {
    if (requires === 'public' || user.isAdmin) {
        return true;
    }
    if (requires === 'admin') {
        return false;
    }
    return (user.appRoles ?? []).some((r) => r.appName === requires.appName && r.role === requires.role);
}

/** The permissions of the holder of `accessToken`, or null when they can't be loaded. */
const fetchUser = async (accessToken: string) => {
    let user;
    try {
        user = await fetchPermissionsForToken(accessToken);
    } catch (err) {
        // Management API unreachable: modules that need permissions stay hidden and closed.
        console.error('Failed to fetch permissions:', err);
        return null;
    }
    if (user.error) {
        console.error(user.error);
        return null;
    }
    return user;
}

/** Whether the holder of `accessToken` may use `mod`. Also used by `proxy.ts`. */
export const checkModuleAccess = async (mod: AdminModule, accessToken?: string): Promise<Access> => {
    if (mod.requires === 'public') {
        return 'allowed';
    }
    if (!accessToken) {
        return 'logged-out';
    }
    const user = await fetchUser(accessToken);
    return user && meetsRequirement(user, mod.requires) ? 'allowed' : 'denied';
}

/** The installed modules the current user may use; only the public ones when logged out. */
export const getAccessibleModules = async (): Promise<Array<AdminModule>> => {
    const publicModules = modules.filter((m) => m.requires === 'public');
    if (publicModules.length === modules.length) {
        return publicModules;
    }
    const session = await auth();
    const user = session?.CASEaccessToken ? await fetchUser(session.CASEaccessToken) : null;
    return user ? modules.filter((m) => meetsRequirement(user, m.requires)) : publicModules;
}

/** For endpoints and server actions: whether the current user may use the module. Answer with 403 when not. */
export const hasModuleAccess = async (moduleId: string): Promise<boolean> => {
    const mod = getModule(moduleId);
    if (mod.requires === 'public') {
        return true;
    }
    const session = await auth();
    return (await checkModuleAccess(mod, session?.CASEaccessToken)) === 'allowed';
}

/**
 * For module pages: for modules that need a login, redirects to the login page when logged out,
 * and to `/auth/module-access-required` when the user doesn't meet the module's requirement.
 * `proxy.ts` checks requests under the module's `href` early; this is the check each page relies on.
 * It doesn't cover endpoints or server actions: check those with `hasModuleAccess`.
 */
export const requireModuleAccess = async (moduleId: string): Promise<AdminModule> => {
    const mod = getModule(moduleId);
    if (mod.requires === 'public') {
        return mod;
    }
    const session = await auth();
    const access = await checkModuleAccess(mod, session?.CASEaccessToken);
    if (access === 'logged-out') {
        redirect(`/auth/login?callback=${encodeURIComponent(mod.href)}`);
    }
    if (access === 'denied') {
        redirect('/auth/module-access-required');
    }
    return mod;
}
