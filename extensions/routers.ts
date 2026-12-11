import { signupCampaignsRouter } from "@/app/(default)/tools/signup-campaigns/router";

/*
 * Platform-owned, like registry.ts: case-admin keeps this object empty, and each platform copy
 * adds the tRPC routers of its modules here, keyed by module ID. Syncing a copy always keeps the
 * copy's version of this file (see AGENTS.md). Keep the routers themselves in new files.
 */
export const moduleRouters = {
  "signup-campaigns": signupCampaignsRouter,
};
