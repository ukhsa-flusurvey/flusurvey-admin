import type { AdminModule } from "./types";

/*
 * Platform-owned: case-admin keeps this list empty, and each platform copy fills in its own
 * modules here. Syncing a copy always keeps the copy's version of this file (see AGENTS.md).
 * Keep everything else a module needs in new files of its own, so nothing else conflicts.
 *
 * Example:
 *
 *   import SignupCampaignsIcon from '@/components/tool-icons/SignupCampaignsIcon';
 *
 *   export const modules: AdminModule[] = [
 *       {
 *           id: 'signup-campaigns',
 *           title: 'Signup campaigns',
 *           description: 'Manage event flags and welcome boxes for the signup page.',
 *           href: '/tools/signup-campaigns',
 *           icon: SignupCampaignsIcon,
 *           requires: { appName: 'flusurvey-admin', role: 'signup-campaign-editor' },
 *       },
 *   ];
 */
export const modules: AdminModule[] = [];
