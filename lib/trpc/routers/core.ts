import { authedProcedure, requirePermissions, router } from '../init';

/** Procedures of case-admin itself. */
export const coreRouter = router({
    /** The logged-in user, with their admin flag and app roles. */
    me: authedProcedure.query(async ({ ctx }) => {
        const permissions = await requirePermissions(ctx);
        return {
            name: ctx.session?.user?.name ?? null,
            email: ctx.session?.user?.email ?? null,
            isAdmin: permissions.isAdmin,
            appRoles: (permissions.appRoles ?? []).map(({ appName, role }) => ({ appName, role })),
        };
    }),
});
