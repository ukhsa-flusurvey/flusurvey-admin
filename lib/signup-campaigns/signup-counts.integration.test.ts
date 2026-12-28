import { ObjectId } from "mongodb";
import superjson from "superjson";
import { describe, expect, it } from "vitest";
import { countSignupsByCampaign, NotAUsersDbError } from "./signup-counts";
import { setupTestMongo } from "./test/mongo";

// The test database stands in for the participant users database.
const db = setupTestMongo();

const attribute = (type: string, attributes: Record<string, unknown>) => ({
  userId: new ObjectId(),
  type,
  attributes,
  createdAt: new Date(),
});

describe("countSignupsByCampaign", () => {
  const withUsers = () => db().createCollection("users");

  it("counts signup attributes per lowercased campaign key", async () => {
    await withUsers();
    await db()
      .collection("userAttributes")
      .insertMany([
        attribute("signup", { utm_campaign: "conf-2026", utm_source: "poster" }),
        attribute("signup", { utm_campaign: "conf-2026" }),
        attribute("signup", { utm_campaign: "Conf-2026" }),
        attribute("signup", { utm_campaign: "enhk26" }),
        attribute("signup", { utm_source: "newsletter" }),
        attribute("signup", { utm_campaign: 7 }),
        attribute("signup", { utm_campaign: ["conf-2026"] }),
        attribute("other", { utm_campaign: "conf-2026" }),
      ]);
    expect(await countSignupsByCampaign(db())).toEqual(
      new Map([
        ["conf-2026", 3],
        ["enhk26", 1],
      ]),
    );
  });

  it("counts nothing when nobody signed up through a campaign", async () => {
    await withUsers();
    expect(await countSignupsByCampaign(db())).toEqual(new Map());
    await db().collection("userAttributes").insertOne(attribute("other", {}));
    expect(await countSignupsByCampaign(db())).toEqual(new Map());
  });

  it("counts keys that the tRPC serializer refuses as object properties", async () => {
    await withUsers();
    await db()
      .collection("userAttributes")
      .insertMany([
        attribute("signup", { utm_campaign: "constructor" }),
        attribute("signup", { utm_campaign: "prototype" }),
      ]);
    const counts = await countSignupsByCampaign(db());
    expect(superjson.parse(superjson.stringify(counts))).toEqual(
      new Map([
        ["constructor", 1],
        ["prototype", 1],
      ]),
    );
  });

  it("refuses a database without participant accounts, as the wrong one", async () => {
    await db()
      .collection("userAttributes")
      .insertOne(attribute("signup", { utm_campaign: "x" }));
    await expect(countSignupsByCampaign(db())).rejects.toBeInstanceOf(NotAUsersDbError);
  });
});
