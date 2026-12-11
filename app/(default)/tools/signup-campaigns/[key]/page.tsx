import { requireModuleAccess } from "@/lib/modules";
import { HydrateClient, prefetch, trpc } from "@/lib/trpc/server";
import { SIGNUP_CAMPAIGNS_MODULE_ID } from "../router";
import CampaignDetail from "../_components/campaign-detail";
import DatabaseSetup from "../_components/database-setup";

export const dynamic = "force-dynamic";

export default async function Page(props: { params: Promise<{ key: string }> }) {
  await requireModuleAccess(SIGNUP_CAMPAIGNS_MODULE_ID);
  const { key } = await props.params;
  await prefetch(trpc.ext["signup-campaigns"].status.queryOptions());
  return (
    <HydrateClient>
      <DatabaseSetup />
      <CampaignDetail campaignKey={decodeURIComponent(key)} />
    </HydrateClient>
  );
}
