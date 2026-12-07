import 'server-only';

import { auth } from '@/auth';
import { fetchPermissionsForToken, type CurrentUserPermissions } from '@/utils/server/fetch-permissions';

/** Why the current user's permissions couldn't be loaded. */
export type PermissionsFailure = 'logged-out' | 'invalid-session' | 'unavailable';

type PermissionsResult =
    | { ok: true; permissions: CurrentUserPermissions }
    | { ok: false; reason: PermissionsFailure };

const loadPermissions = async (accessToken: string | null): Promise<PermissionsResult> => {
    if (!accessToken) {
        return { ok: false, reason: 'logged-out' };
    }
    try {
        const permissions = await fetchPermissionsForToken(accessToken);
        if (permissions.error) {
            console.error(permissions.error);
            const rejected = permissions.status === 401 || permissions.status === 403;
            return { ok: false, reason: rejected ? 'invalid-session' : 'unavailable' };
        }
        return { ok: true, permissions };
    } catch (err) {
        console.error('Failed to fetch permissions:', err);
        return { ok: false, reason: 'unavailable' };
    }
}

/**
 * The context of one tRPC request (or one server-component render, see `server.tsx`).
 * Permissions come from the management API on first use, at most once per request.
 */
export async function createContext() {
    const session = await auth();
    const accessToken = session?.CASEaccessToken ?? null;
    let permissions: Promise<PermissionsResult> | undefined;

    return {
        session,
        accessToken,
        getPermissions: () => (permissions ??= loadPermissions(accessToken)),
    };
}

export type Context = Awaited<ReturnType<typeof createContext>>;
