import { MongoClient, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach } from "vitest";
import { ensureSignupCampaignIndexes } from "../indexes";

// For integration tests (`pnpm test:integration`) only; unit tests don't touch a database.
// MONGODB_TEST_URI points at a running MongoDB, such as a local stack's (its port base + 40).
// Each test file works in its own database there, emptied before every test and dropped at the end.

export function setupTestMongo(): () => Db {
  let client: MongoClient;
  let db: Db;

  beforeAll(async () => {
    const uri = process.env.MONGODB_TEST_URI;
    if (!uri) {
      throw new Error(
        "Set MONGODB_TEST_URI to a running MongoDB, such as a local stack's: mongodb://127.0.0.1:<port base + 40>",
      );
    }
    client = await MongoClient.connect(uri, { serverSelectionTimeoutMS: 5_000 });
    db = client.db(
      `signup-campaigns-test-${process.pid}-${Math.random().toString(36).slice(2, 8)}`,
    );
  });

  beforeEach(async () => {
    await db.dropDatabase();
    await ensureSignupCampaignIndexes(db);
  });

  afterAll(async () => {
    await db?.dropDatabase();
    await client?.close();
  });

  return () => db;
}
