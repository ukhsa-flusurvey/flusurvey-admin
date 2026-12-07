/*
 * Platform-owned, like registry.ts: case-admin keeps this object empty, and each platform copy
 * adds the tRPC routers of its modules here, keyed by module ID. Syncing a copy always keeps the
 * copy's version of this file (see AGENTS.md). Keep the routers themselves in new files.
 *
 * Each router appears on the client as `trpc.ext.<moduleId>` (`trpc.ext['signup-campaigns']` for an
 * ID with dashes), fully typed. Build its procedures on `moduleProcedure('<moduleId>')` from
 * '@/lib/trpc/init', so they follow the module's `requires` (a public module uses `publicProcedure`).
 *
 * Example:
 *
 *   import { signupCampaignsRouter } from '@/app/(default)/tools/signup-campaigns/router';
 *
 *   export const moduleRouters = {
 *       'signup-campaigns': signupCampaignsRouter,
 *   };
 */
export const moduleRouters = {};
