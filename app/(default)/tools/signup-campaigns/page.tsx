import { requireModuleAccess } from "@/lib/modules";
import { HydrateClient, prefetch, trpc } from "@/lib/trpc/server";
import { SIGNUP_CAMPAIGNS_MODULE_ID } from "./router";
import CampaignList from "./_components/campaign-list";
import DatabaseSetup from "./_components/database-setup";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireModuleAccess(SIGNUP_CAMPAIGNS_MODULE_ID);
  await prefetch(trpc.ext["signup-campaigns"].status.queryOptions());
  return (
    <HydrateClient>
      <DatabaseSetup />
      <CampaignList />
    </HydrateClient>
  );
}
