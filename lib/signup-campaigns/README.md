# Signup campaigns

The admin's signup campaigns: event flags (`utm_campaign` at signup) with an optional welcome box, which researchers manage here and the flusurvey webapp reads from MongoDB. Flusurvey only for now.

The webapp doesn't share this code. It gets its own small read side (CAMP-11): a read-only schema, the query for live campaigns and its own copy of the welcome box. The MongoDB documents described under [Data](#data) are the contract between the two apps, so a change to them needs a matching change in the webapp.

- `schemas.ts`: zod schemas and types for campaigns, revisions, images and the export file.
- `model.ts`: campaign state (draft, scheduled, active, expired, archived).
- `queries.ts` (server only): collection names, `getCampaignImage`, and `getLiveCampaigns`, the query the webapp runs for live campaigns, kept here for the integration tests.
- `campaign-changes.ts`: the rules for changing a campaign, without a database: the next revision for create, update, archive and restore, the revision check, and the revision record.
- `admin-queries.ts` (server only): the writes for those changes, each with its revision; listing campaigns and revisions.
- `images.ts` (server only): checks an upload (PNG, JPEG or WebP by its first bytes, at most 5 MB), re-encodes it with `sharp` (upright, at most 1200 px, no metadata) and refuses results over 300 KB. The image ID is the sha256 of the stored bytes.
- `indexes.ts` (server only): `ensureSignupCampaignIndexes(db)` and `missingSignupCampaignIndexes(db)`. The unique indexes keep keys unique and revisions in order, so the module refuses writes until they exist, and an admin creates them from the module's "Database setup" box.
- `db.ts` (server only): `getCampaignsDb()`, the connection from `CAMPAIGNS_MONGO_URI` and `CAMPAIGNS_DB_NAME`, one client per server process.
- `trpc-helpers.ts`: which tRPC error answers which campaign error, and who makes a change (the management user ID from the token's `sub`, with the session's email).
- `form.ts`: the admin's forms for a new campaign and for a campaign's details.
- `display.ts`: UK time for entering and showing dates, the state in words, the signup link, a key suggested from the name, and the fields a revision changed.
- `components/signup-campaigns/welcome-box.tsx`: `<CampaignWelcomeBox>`, the admin preview of the box on the signup page. Markdown without raw HTML, a fixed set of elements, headings as h3/h4, `https:` links only, `lang` on the box, the image only with alt text. It lives under `components/` because Tailwind scans `components/` but not `lib/`.

The server-only functions take a MongoDB `Db`, so the caller passes its connection.

## The module

The "Signup campaigns" admin module (`extensions/registry.ts`, ID `signup-campaigns`) is for users with the app role `flusurvey-admin` / `signup-campaign-editor`, and admins. Its pages are in `app/(default)/tools/signup-campaigns/`, its tRPC router (`trpc.ext['signup-campaigns']`) in `router.ts` there: `status` (database state and the webapp URL for signup links), `list`, `get`, `revisions` (with the fields each changed), `create` (a draft with name, key and notes), `update` (name, notes and dates), `setStatus` (activate, or back to draft), `archive`, `restore`, and `createIndexes` for admins only. Every procedure checks the role; every change writes a revision. The welcome box isn't edited yet (CAMP-9): a new campaign has none, and every change keeps the content it has.

The admin enters and shows campaign times in UK time (`display.ts`), whatever time zone the editor's browser is in.

Environment variables of the admin app:

| Variable                      |                                                                                                        |
| ----------------------------- | ------------------------------------------------------------------------------------------------------ |
| `CAMPAIGNS_MONGO_URI`         | The MongoDB with the campaign database (the webapp reads the same one)                                 |
| `CAMPAIGNS_DB_NAME`           | Its database name                                                                                      |
| `SIGNUP_CAMPAIGNS_WEBAPP_URL` | Optional: the webapp's base URL for signup links (and QR codes later); default `https://flusurvey.net` |

Without the first two, the module shows that it isn't configured and the rest of the admin works as before.

## Data

- `campaigns`: one document per key.
  - `key`: lowercase letters, digits and single hyphens, 2–40 characters. It never changes and is never reused (archiving keeps the document).
  - `label`, `internalNotes`: for researchers only.
  - `status`: `draft` or `active`. `archivedAt` and `archivedBy` are set while the campaign is archived.
  - `validFrom`, `validUntil` (optional dates): the campaign is live from `validFrom` and until just before `validUntil`.
  - `content`: one entry per app locale, `{ lang, headline, bodyMarkdown, imageId?, imageAlt?, imageFit? }`. `imageAlt` is always set when `imageId` is. `imageFit` is `cover` (the image fills its frame and may be cropped, for photos) or `contain` (shown whole on a light tint, for logos); unset means `cover`. The box shows the image as a banner on top on phones and as a column on the right on wider screens.
  - `revision` goes up by one with every change; `createdAt`/`createdBy`, `updatedAt`/`updatedBy`, with `{ id, email }` for who.
- `campaign_revisions`: append-only; the campaign as it was after each change, with `changeType` (create, update, archive, restore, import), `changedBy` and `changedAt`.
- `campaign_images`: `_id` is the sha256 of the bytes, `data` the bytes as BinData, `mimeType` their type.

A campaign is **live** when `status` is `active`, `archivedAt` is not set and now is inside its validity. Only live campaigns set the flag at signup and show their box (`getLiveCampaigns` and `getCampaignState`).

A save names the revision the editor loaded; if the campaign has moved on, it fails with `CampaignError` code `conflict` and nothing is written. The campaign is replaced first and the revision appended after, without a transaction (the local stack's MongoDB has no replica set, and transactions have been unreliable on the Azure Cosmos DB deployments before): if the process dies in between, the campaign is right and that one revision snapshot is missing. Restoring an archived campaign brings it back as a draft, so it goes live only when someone activates it again.

## Tests

- `pnpm test`: unit tests of the logic, with no database.
- `pnpm test:integration`: the `*.integration.test.ts` files, which check the MongoDB queries. It needs `MONGODB_TEST_URI` pointing at a running MongoDB, such as a local stack's (`mongodb://127.0.0.1:<port base + 40>`). Each test file uses its own database there and drops it at the end.
