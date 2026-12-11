"use client";

import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/lib/trpc/client";

/** The module's database status and the webapp URL for signup links. */
export function useCampaignsStatus() {
  const trpc = useTRPC();
  const status = useQuery(trpc.ext["signup-campaigns"].status.queryOptions());
  return {
    status: status.data,
    ready: status.data?.state === "ready",
    webappUrl: status.data?.webappUrl ?? "https://flusurvey.net",
  };
}
