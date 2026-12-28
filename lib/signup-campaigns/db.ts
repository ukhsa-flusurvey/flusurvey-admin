import "server-only";

import { MongoClient, type Db } from "mongodb";

// The admin's MongoDB connection: MONGODB_URI (or its older name CAMPAIGNS_MONGO_URI), with the
// campaign database CAMPAIGNS_DB_NAME and, for signup counts, the participant users database
// PARTICIPANT_USERS_DB_NAME (default `<INSTANCE_ID>_users`, as the CASE backend names it).
// One client per server process, kept on globalThis so next dev's reloads don't open new ones.

export class CampaignsDbNotConfiguredError extends Error {
  constructor() {
    super("Set MONGODB_URI and CAMPAIGNS_DB_NAME to use signup campaigns");
    this.name = "CampaignsDbNotConfiguredError";
  }
}

const globalForCampaigns = globalThis as unknown as {
  signupCampaignsClient?: { uri: string; client: Promise<MongoClient> };
};

const mongoUri = () => process.env.MONGODB_URI || process.env.CAMPAIGNS_MONGO_URI;

export const isCampaignsDbConfigured = () => !!mongoUri() && !!process.env.CAMPAIGNS_DB_NAME;

/** The participant users database, or undefined without a MongoDB URI or instance ID. */
export function participantUsersDbName(): string | undefined {
  if (!mongoUri()) return undefined;
  if (process.env.PARTICIPANT_USERS_DB_NAME) return process.env.PARTICIPANT_USERS_DB_NAME;
  return process.env.INSTANCE_ID ? `${process.env.INSTANCE_ID}_users` : undefined;
}

async function getClient(uri: string): Promise<MongoClient> {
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
  return cached.client;
}

export async function getCampaignsDb(): Promise<Db> {
  const uri = mongoUri();
  const name = process.env.CAMPAIGNS_DB_NAME;
  if (!uri || !name) throw new CampaignsDbNotConfiguredError();
  return (await getClient(uri)).db(name);
}

/** The participant users database; check `participantUsersDbName()` first. */
export async function getParticipantUsersDb(): Promise<Db> {
  const uri = mongoUri();
  const name = participantUsersDbName();
  if (!uri || !name)
    throw new Error("Set MONGODB_URI and INSTANCE_ID (or PARTICIPANT_USERS_DB_NAME)");
  return (await getClient(uri)).db(name);
}
