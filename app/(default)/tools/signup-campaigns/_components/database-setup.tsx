"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DatabaseIcon } from "lucide-react";
import { toast } from "sonner";
import LoadingButton from "@/components/loading-button";
import { useTRPC } from "@/lib/trpc/client";
import { useCampaignsStatus } from "./use-campaigns-status";

/** What's missing before campaigns can be changed; nothing once the database is ready. */
export default function DatabaseSetup() {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const { status } = useCampaignsStatus();
  const createIndexes = useMutation(
    trpc.ext["signup-campaigns"].createIndexes.mutationOptions({
      onSuccess: async () => {
        toast.success("Database set up: campaigns can be created now");
        await queryClient.invalidateQueries({ queryKey: trpc.ext["signup-campaigns"].pathKey() });
      },
      onError: (err) => toast.error(err.message),
    }),
  );

  if (!status || status.state === "ready") return null;

  const content = {
    "not-configured": {
      title: "The campaign database isn't configured",
      body: (
        <>
          Set <code className="rounded bg-amber-100 px-1">CAMPAIGNS_MONGO_URI</code> and{" "}
          <code className="rounded bg-amber-100 px-1">CAMPAIGNS_DB_NAME</code> for the admin app,
          then reload this page.
        </>
      ),
    },
    unreachable: {
      title: "The campaign database can't be reached",
      body: <>Campaigns can&apos;t be loaded or changed right now. Try again in a few minutes.</>,
    },
    "missing-indexes": {
      title: "One step before the first campaign",
      body: status.canSetUp ? (
        <>
          The campaign database needs its indexes, which keep campaign keys unique. Creating them is
          safe and takes a moment.
        </>
      ) : (
        <>
          The campaign database still needs to be set up. Ask an admin to open this page and set it
          up; then you can create campaigns.
        </>
      ),
    },
  }[status.state];

  return (
    <section
      role="status"
      className="flex flex-col gap-4 rounded-xl border border-amber-200 bg-amber-50 p-5 text-amber-950 shadow-sm sm:flex-row sm:items-center"
    >
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-700">
        <DatabaseIcon className="size-5" />
      </div>
      <div className="grow space-y-1">
        <h2 className="font-semibold">{content.title}</h2>
        <p className="text-sm text-amber-900">{content.body}</p>
      </div>
      {status.state === "missing-indexes" && status.canSetUp && (
        <LoadingButton
          className="shrink-0"
          isLoading={createIndexes.isPending}
          onClick={() => createIndexes.mutate()}
        >
          Set up database
        </LoadingButton>
      )}
    </section>
  );
}
