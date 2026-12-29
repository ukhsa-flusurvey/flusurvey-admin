# Signup campaigns

The admin's signup campaigns: event flags (`utm_campaign` at signup) with an optional welcome box, which researchers manage here and the flusurvey webapp reads from MongoDB. Flusurvey only for now.

The webapp doesn't share this code. It gets its own small read side (CAMP-11): a read-only schema, the query for live campaigns and its own copy of the welcome box. The MongoDB documents described under [Data](#data) are the contract between the two apps, so a change to them needs a matching change in the webapp.

- `schemas.ts`: zod schemas and types for campaigns, revisions, images and the export file.
- `model.ts`: campaign state (draft, scheduled, active, expired, archived).
- `queries.ts` (server only): collection names, `getCampaignImage`, and `getLiveCampaigns`, the query the webapp runs for live campaigns, kept here for the integration tests.
- `campaign-changes.ts`: the rules for changing a campaign, without a database: the next revision for create, update, archive, restore and import, the revision check, and the revision record.
- `admin-queries.ts` (server only): the writes for those changes, each with its revision; listing campaigns and revisions; exporting, previewing and importing.
- `images.ts` (server only): checks an upload (PNG, JPEG or WebP by its first bytes, at most 5 MB), re-encodes it with `sharp` (upright, at most 1200 px, no metadata) and refuses images under 300 px on their longest side and results over 300 KB. The image ID is the sha256 of the stored bytes. `checkStoredCampaignImage` checks an image from an export file instead: it keeps its bytes, so its ID is the same in every environment.
- `transfer.ts`: export and import without a database: a campaign as the file has it, reading a file, which images an import request carries, what an import would change (`campaignDifferences`, also for showing revisions), and a line diff.
- `indexes.ts` (server only): `ensureSignupCampaignIndexes(db)` and `missingSignupCampaignIndexes(db)`. The unique indexes keep keys unique and revisions in order, so the module refuses writes until they exist, and an admin creates them from the module's "Database setup" box.
- `db.ts` (server only): one MongoDB client per server process from `MONGODB_URI`, with `getCampaignsDb()` (`CAMPAIGNS_DB_NAME`) and `getParticipantUsersDb()` (the CASE participant users database, for signup counts).
- `signup-counts.ts` (server only): `countSignupsByCampaign(usersDb)`, signups per campaign key, and `cachedCounts`, which reuses counts for a few minutes. See [Signup counts](#signup-counts).
- `trpc-helpers.ts`: which tRPC error answers which campaign error, and who makes a change (the management user ID from the token's `sub`, with the session's email).
- `form.ts`: the admin's forms for a new campaign and for a campaign's details, its welcome box included, and `WEBAPP_LOCALES`, the webapp's locales (one box each; keep it in step with the webapp's `i18n/routing.ts`).
- `display.ts`: UK time for entering and showing dates, the state in words, the signup link, a key suggested from the name, and the fields a revision changed.
- `components/signup-campaigns/welcome-box.tsx`: `<CampaignWelcomeBox>`, the admin preview of the box on the signup page. Markdown without raw HTML, a fixed set of elements, headings as h2/h3, `https:` links only, `lang` on the box, the image only with alt text, in the webapp's primary colour. It switches between the narrow layout (image first) and the wide one (image on the right) at 600 px of its container's width rather than at the window's `md` breakpoint, so the editor can preview it at phone and desktop width. It lives under `components/` because Tailwind scans `components/` but not `lib/`.

The server-only functions take a MongoDB `Db`, so the caller passes its connection.

## The module

The "Signup campaigns" admin module (`extensions/registry.ts`, ID `signup-campaigns`) is for users with the app role `flusurvey-admin` / `signup-campaign-editor`, and admins. Its pages are in `app/(default)/tools/signup-campaigns/`, its tRPC router (`trpc.ext['signup-campaigns']`) in `router.ts` there: `status` (database state and the webapp URL for signup links), `list`, `get`, `revisions` (with the fields each changed), `create` (a draft with name, key and notes), `update` (name, notes, dates and welcome boxes, refusing images that aren't stored), `uploadImage` (checks, re-encodes and stores an image, returning its ID), `setStatus` (activate, or back to draft), `archive`, `restore` (from the archive), `restoreRevision` (see [History](#history)), `signupCounts` (see [Signup counts](#signup-counts)), `export`, `checkImportImage`, `previewImport` and `importCampaign` (see [Export and import](#export-and-import)), and `createIndexes` for admins only. Every procedure checks the role; every change writes a revision. A new campaign has no welcome box; editors add one on the campaign's page, with a CodeMirror Markdown editor, formatting help and a preview at phone and desktop width.

The preview loads images from `app/api/signup-campaigns/images/[id]/route.ts`, for users of the module, cached as immutable. An uploaded image the campaign is never saved with stays stored, unused.

The admin enters and shows campaign times in UK time (`display.ts`), whatever time zone the editor's browser is in.

Environment variables of the admin app:

| Variable                      |                                                                                                                                                               |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MONGODB_URI`                 | The MongoDB with the campaign database (the webapp reads the same one) and the participant users database. `CAMPAIGNS_MONGO_URI`, its older name, still works |
| `CAMPAIGNS_DB_NAME`           | The campaign database                                                                                                                                         |
| `PARTICIPANT_USERS_DB_NAME`   | Optional: the CASE participant users database, for signup counts; default `<INSTANCE_ID>_users`. Set it when the backend uses a database name prefix          |
| `SIGNUP_CAMPAIGNS_WEBAPP_URL` | Optional: the webapp's base URL for signup links and QR codes; default `https://flusurvey.net`                                                                |

Without the URI and `CAMPAIGNS_DB_NAME`, the module shows that it isn't configured and the rest of the admin works as before. The MongoDB user needs read and write access to the campaign database and read access to the participant users database.

## Data

- `campaigns`: one document per key.
  - `key`: lowercase letters, digits and single hyphens, 2–40 characters. It never changes and is never reused (archiving keeps the document).
  - `label`, `internalNotes`: for researchers only.
  - `status`: `draft` or `active`. `archivedAt` and `archivedBy` are set while the campaign is archived.
  - `validFrom`, `validUntil` (optional dates): the campaign is live from `validFrom` and until just before `validUntil`.
  - `content`: one entry per app locale, `{ lang, bodyMarkdown, headline?, imageId?, imageAlt?, imageFit? }`. `bodyMarkdown` is the whole message; a heading is optional and written in Markdown (`#` and `##` show as the box's h2, smaller ones as h3). `headline` is from before CAMP-16: a plain-text title the box shows as the message's first heading. The admin no longer writes it, and moves it into `bodyMarkdown` (as `## <headline>`) when an editor changes the box. A box has a headline or a non-empty message. `imageAlt` is always set when `imageId` is. `imageFit` is `cover` (the image fills its frame and may be cropped, for photos) or `contain` (shown whole, for logos); unset means `cover`. The box is padded, with the message and the image as its two items: on phones the image comes first, centred, and the message under it; on wider screens the message is on the left and the image on the right. No fade or tint.
  - `revision` goes up by one with every change; `createdAt`/`createdBy`, `updatedAt`/`updatedBy`, with `{ id, email }` for who.
- `campaign_revisions`: append-only; the campaign as it was after each change, with `changeType` (create, update, archive, restore, import), `changedBy` and `changedAt`. A `restore` is either an archived campaign coming back or an earlier version made current again; the second has `restoredRevision`.
- `campaign_images`: `_id` is the sha256 of the bytes, `data` the bytes as BinData, `mimeType` their type.

A campaign is **live** when `status` is `active`, `archivedAt` is not set and now is inside its validity. Only live campaigns set the flag at signup and show their box (`getLiveCampaigns` and `getCampaignState`).

A save names the revision the editor loaded; if the campaign has moved on, it fails with `CampaignError` code `conflict` and nothing is written. The campaign is replaced first and the revision appended after, without a transaction (the local stack's MongoDB has no replica set, and transactions have been unreliable on the Azure Cosmos DB deployments before): if the process dies in between, the campaign is right and that one revision snapshot is missing. Restoring an archived campaign brings it back as a draft, so it goes live only when someone activates it again.

## History

Each entry of a campaign's history opens that revision: what it changed, the campaign as it was, and what restoring it would change now. Restoring takes the revision's name, notes, dates and welcome box and saves them as a new revision of type `restore`; history is never rewritten. The campaign keeps its status, so restoring doesn't activate it or set it back to draft, but old dates can end or start it, and the dialog says so. An archived campaign has to be restored from the archive first.

## Export and import

Campaigns are data, so a deploy doesn't move them between environments. "Export campaigns" on the list downloads the chosen ones as one JSON file, and "Import campaigns" in another environment reads it. The format is `campaignExportSchema`: `format`, `version` (1), `exportedAt`, `campaigns` (key, label, notes, status, `archived`, dates as ISO times in UTC, content) and `images` (ID, type, bytes as base64). Revisions and who changed what stay behind.

An import first shows a dry run per key (new, changed with each difference, unchanged), and the editor can leave campaigns out. It then writes one `import` revision per campaign on top of the stored ones: a new campaign starts at revision 1, a changed one gets the file's state as its next revision, and an unchanged one gets none. The file's state counts in full, so an import can activate, archive or bring back a campaign. A campaign that someone changed after the dry run is left alone, and the dialog shows the new comparison. Campaigns are written one by one, without a transaction: after a failure, importing the file again does the rest.

The browser reads the file and sends it in pieces, because Next.js passes at most 10 MB of a request body through `proxy.ts`: `checkImportImage` checks one image at a time (its ID, type, size and dimensions) without storing it, `previewImport` compares up to 50 campaigns without their images, and `importCampaign` imports one campaign with those of its images that no earlier successful request carried. It stores the images first and refuses the campaign if one of its images is still missing. So only one campaign's images (at most a few hundred KB each) are in one request, and the browser reads files of up to 200 MB. The editor can stop an import between two campaigns.

## QR codes and signup counts

A campaign's page has a "QR code" button next to its link. The browser makes the code (with `qrcode`: black on white, a quiet zone of 4 modules, medium error correction) and downloads it as SVG for print or as a 1200 px PNG.

### Signup counts

The webapp sends the campaign key to the CASE backend at signup, which stores it as a user attribute: `userAttributes` in the participant users database, `{ type: "signup", attributes: { utm_campaign, utm_source } }`. The list and each campaign's page show how many attributes carry each key, grouped by the lowercased key. Only the counts leave the server; the server counts again at most every 5 minutes, so a new signup can take that long to show. When the users database isn't configured, has no `users` collection (the wrong database) or can't be read, the counts show a dash with the reason, and the rest of the module works.

## Tests

- `pnpm test`: unit tests of the logic, with no database.
- `pnpm test:integration`: the `*.integration.test.ts` files, which check the MongoDB queries. It needs `MONGODB_TEST_URI` pointing at a running MongoDB, such as a local stack's (`mongodb://127.0.0.1:<port base + 40>`). Each test file uses its own database there and drops it at the end.
