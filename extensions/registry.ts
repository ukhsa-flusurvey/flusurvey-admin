import SignupCampaignsIcon from "@/components/tool-icons/SignupCampaignsIcon";
import type { AdminModule } from "./types";

/*
 * Platform-owned: case-admin keeps this list empty, and each platform copy fills in its own
 * modules here. Syncing a copy always keeps the copy's version of this file (see AGENTS.md).
 * Keep everything else a module needs in new files of its own, so nothing else conflicts.
 */
export const modules: AdminModule[] = [
  {
    id: "signup-campaigns",
    title: "Signup campaigns",
    description: "Event flags and welcome boxes for the webapp's signup page.",
    href: "/tools/signup-campaigns",
    icon: SignupCampaignsIcon,
    requires: { appName: "flusurvey-admin", role: "signup-campaign-editor" },
  },
];
