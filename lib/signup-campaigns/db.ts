import "server-only";

import { MongoClient, type Db } from "mongodb";

// The admin's connection to the campaign database: CAMPAIGNS_MONGO_URI and CAMPAIGNS_DB_NAME.
// One client per server process, kept on globalThis so next dev's reloads don't open new ones.

export class CampaignsDbNotConfiguredError extends Error {
  constructor() {
    super("Set CAMPAIGNS_MONGO_URI and CAMPAIGNS_DB_NAME to use signup campaigns");
    this.name = "CampaignsDbNotConfiguredError";
  }
}

const globalForCampaigns = globalThis as unknown as {
  signupCampaignsClient?: { uri: string; client: Promise<MongoClient> };
};

export const isCampaignsDbConfigured = () =>
  !!process.env.CAMPAIGNS_MONGO_URI && !!process.env.CAMPAIGNS_DB_NAME;

export async function getCampaignsDb(): Promise<Db> {
  const uri = process.env.CAMPAIGNS_MONGO_URI;
  const name = process.env.CAMPAIGNS_DB_NAME;
  if (!uri || !name) throw new CampaignsDbNotConfiguredError();

  let cached = globalForCampaigns.signupCampaignsClient;
  if (!cached || cached.uri !== uri) {
    const client = MongoClient.connect(uri, { serverSelectionTimeoutMS: 5_000 });
    cached = { uri, client };
    globalForCampaigns.signupCampaignsClient = cached;
    // A failed connection isn't kept, so the next request tries again.
    client.catch(() => {
      if (globalForCampaigns.signupCampaignsClient === cached) {
        globalForCampaigns.signupCampaignsClient = undefined;
      }
    });
  }
  return (await cached.client).db(name);
}
