import type { Db } from "mongodb";

// Signups per campaign: the CASE backend stores the webapp's signup flag as a user attribute
// (`userAttributes`, `type: "signup"`, `attributes.utm_campaign`) in the participant users
// database. Only counts leave this file.

export const USER_ATTRIBUTES_COLLECTION = "userAttributes";
/** Participant accounts; its absence means the database isn't a participant users database. */
const USERS_COLLECTION = "users";

/** How long the server reuses counts before it counts again. */
export const SIGNUP_COUNTS_CACHE_MS = 5 * 60_000;

/** A Map, because superjson refuses objects with keys like `constructor`, which is a valid key. */
export type SignupCounts = { counts: Map<string, number>; countedAt: Date };

/**
 * Signups per campaign key, lowercased (the webapp stores keys lowercased; older signups may
 * not be). Throws `NotAUsersDbError` when the database has no `users`, which means it's the
 * wrong database rather than one without signups (`userAttributes` only appears with the first
 * attribute).
 */
export async function countSignupsByCampaign(usersDb: Db): Promise<SignupCounts["counts"]> {
  const exists = await usersDb
    .listCollections({ name: USERS_COLLECTION }, { nameOnly: true })
    .hasNext();
  if (!exists) throw new NotAUsersDbError(usersDb.databaseName);

  const rows = await usersDb
    .collection(USER_ATTRIBUTES_COLLECTION)
    .aggregate<{ _id: string; count: number }>([
      {
        $match: {
          type: "signup",
          // `$type: "string"` alone also matches an array of strings, which `$toLower` refuses.
          "attributes.utm_campaign": { $type: "string", $not: { $type: "array" } },
        },
      },
      { $group: { _id: { $toLower: "$attributes.utm_campaign" }, count: { $sum: 1 } } },
    ])
    .toArray();
  return new Map(rows.map((r) => [r._id, r.count]));
}

export class NotAUsersDbError extends Error {
  constructor(dbName: string) {
    super(`The database ${dbName} has no participant accounts (no ${USERS_COLLECTION} collection)`);
    this.name = "NotAUsersDbError";
  }
}

/**
 * Keeps the last counts for `ttlMs` and lets concurrent callers share one count. A failed count
 * isn't kept, so the next call tries again.
 */
export function cachedCounts(
  count: () => Promise<SignupCounts["counts"]>,
  ttlMs: number,
  clock: () => Date = () => new Date(),
) {
  let last: SignupCounts | undefined;
  let running: Promise<SignupCounts> | undefined;
  return async (): Promise<SignupCounts> => {
    if (last && clock().getTime() - last.countedAt.getTime() < ttlMs) return last;
    running ??= count()
      .then((counts) => (last = { counts, countedAt: clock() }))
      .finally(() => (running = undefined));
    return running;
  };
}
