# Signup campaigns

The admin's storage for signup campaigns: event flags (`utm_campaign` at signup) with an optional welcome box, which researchers manage here and the flusurvey webapp reads from MongoDB. Flusurvey only for now.

The webapp doesn't share this code. It gets its own small read side (CAMP-11): a read-only schema, the query for live campaigns and its own copy of the welcome box. The MongoDB documents described under [Data](#data) are the contract between the two apps, so a change to them needs a matching change in the webapp.

- `schemas.ts`: zod schemas and types for campaigns, revisions, images and the export file.
- `model.ts`: campaign state (draft, scheduled, active, expired, archived).
- `queries.ts` (server only): collection names, `getCampaignImage`, and `getLiveCampaigns`, the query the webapp runs for live campaigns, kept here for the integration tests.
- `campaign-changes.ts`: the rules for changing a campaign, without a database: the next revision for create, update, archive and restore, the revision check, and the revision record.
- `admin-queries.ts` (server only): the writes for those changes, each with its revision; listing campaigns and revisions.
- `images.ts` (server only): checks an upload (PNG, JPEG or WebP by its first bytes, at most 5 MB), re-encodes it with `sharp` (upright, at most 1200 px, no metadata) and refuses results over 300 KB. The image ID is the sha256 of the stored bytes.
- `indexes.ts` (server only): `ensureSignupCampaignIndexes(db)`. The unique indexes keep keys unique and revisions in order, so run it before the first write in a database.
- `components/signup-campaigns/welcome-box.tsx`: `<CampaignWelcomeBox>`, the admin preview of the box on the signup page. Markdown without raw HTML, a fixed set of elements, headings as h3/h4, `https:` links only, `lang` on the box, the image only with alt text. It lives under `components/` because Tailwind scans `components/` but not `lib/`.

The server-only functions take a MongoDB `Db`, so the caller passes its connection.

## Data

- `campaigns`: one document per key.
  - `key`: lowercase letters, digits and single hyphens, 2–40 characters. It never changes and is never reused (archiving keeps the document).
  - `label`, `internalNotes`: for researchers only.
  - `status`: `draft` or `active`. `archivedAt` and `archivedBy` are set while the campaign is archived.
  - `validFrom`, `validUntil` (optional dates): the campaign is live from `validFrom` and until just before `validUntil`.
  - `content`: one entry per app locale, `{ lang, headline, bodyMarkdown, imageId?, imageAlt? }`. `imageAlt` is always set when `imageId` is.
  - `revision` goes up by one with every change; `createdAt`/`createdBy`, `updatedAt`/`updatedBy`, with `{ id, email }` for who.
- `campaign_revisions`: append-only; the campaign as it was after each change, with `changeType` (create, update, archive, restore, import), `changedBy` and `changedAt`.
- `campaign_images`: `_id` is the sha256 of the bytes, `data` the bytes as BinData, `mimeType` their type.

A campaign is **live** when `status` is `active`, `archivedAt` is not set and now is inside its validity. Only live campaigns set the flag at signup and show their box (`getLiveCampaigns` and `getCampaignState`).

A save names the revision the editor loaded; if the campaign has moved on, it fails with `CampaignError` code `conflict` and nothing is written. The campaign is replaced first and the revision appended after, without a transaction (the local stack's MongoDB has no replica set, and transactions have been unreliable on the Azure Cosmos DB deployments before): if the process dies in between, the campaign is right and that one revision snapshot is missing. Restoring an archived campaign brings it back as a draft, so it goes live only when someone activates it again.

## Tests

- `pnpm test`: unit tests of the logic, with no database.
- `pnpm test:integration`: the `*.integration.test.ts` files, which check the MongoDB queries. It needs `MONGODB_TEST_URI` pointing at a running MongoDB, such as a local stack's (`mongodb://127.0.0.1:<port base + 40>`). Each test file uses its own database there and drops it at the end.
