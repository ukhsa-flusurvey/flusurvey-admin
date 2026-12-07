import 'server-only';

import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import type { ModuleRequirement } from '@/extensions/types';
import { getModule, meetsRequirement } from '@/lib/modules';
import type { Context, PermissionsFailure } from './context';

const t = initTRPC.context<Context>().create({
    transformer: superjson,
    errorFormatter({ shape, error }) {
        // Don't send the messages of unexpected errors to the browser (tRPC adds stack traces only in development).
        if (error.code !== 'INTERNAL_SERVER_ERROR') {
            return shape;
        }
        return { ...shape, message: 'Unexpected server error' };
    },
});

export const router = t.router;
export const createCallerFactory = t.createCallerFactory;

/** Open to everyone, also logged out. Must not call the management API. */
export const publicProcedure = t.procedure;

const failureCodes: Record<PermissionsFailure, TRPCError['code']> = {
    'logged-out': 'UNAUTHORIZED',
    'invalid-session': 'UNAUTHORIZED',
    'unavailable': 'SERVICE_UNAVAILABLE',
};

/** The current user's permissions and app roles; throws a tRPC error when they can't be loaded. */
export const requirePermissions = async (ctx: Context) => {
    const result = await ctx.getPermissions();
    if (!result.ok) {
        throw new TRPCError({ code: failureCodes[result.reason] });
    }
    return result.permissions;
}

/**
 * Logged-in users. `ctx.accessToken` is the user's management API token; it isn't checked here,
 * so it may have expired: the management API then rejects it. A procedure that doesn't call the
 * management API should use `requirePermissions` or one of the procedures below.
 */
export const authedProcedure = t.procedure.use(({ ctx, next }) => {
    if (!ctx.accessToken) {
        throw new TRPCError({ code: 'UNAUTHORIZED' });
    }
    return next({ ctx: { accessToken: ctx.accessToken } });
});

/** Logged-in users who meet `requires`; `ctx.permissions` holds their permissions and app roles. */
const requirementProcedure = (requires: Exclude<ModuleRequirement, 'public'>) =>
    authedProcedure.use(async ({ ctx, next }) => {
        const permissions = await requirePermissions(ctx);
        if (!meetsRequirement(permissions, requires)) {
            throw new TRPCError({ code: 'FORBIDDEN' });
        }
        return next({ ctx: { permissions } });
    });

/** Admins only. */
export const adminProcedure = requirementProcedure('admin');

/** Users with the app role `appName` / `role`; admins too, as for study permissions. */
export const appRoleProcedure = (appName: string, role: string) => requirementProcedure({ appName, role });

/**
 * Users who may use the module `moduleId`, by its `requires` in `extensions/registry.ts`, so the
 * module's endpoints follow the same rule as its pages. The usual base for a module's procedures.
 * A public module has no login to check: build its procedures on `publicProcedure` instead.
 */
export const moduleProcedure = (moduleId: string) => {
    const { requires } = getModule(moduleId);
    if (requires === 'public') {
        throw new Error(`Admin module "${moduleId}" is public: build its procedures on publicProcedure`);
    }
    return requirementProcedure(requires);
}
