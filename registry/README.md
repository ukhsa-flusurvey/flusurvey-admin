# flusurvey registry

Code that both the flusurvey admin and the flusurvey webapp need, written once here and **copied** into each app with the shadcn CLI, the way shadcn/ui components are. It is not an npm package: each app owns its copy, and a drift check catches copies that were edited by hand.

| Item                     | Installed in  | Files (target in the app)                                                                              |
| ------------------------ | ------------- | ------------------------------------------------------------------------------------------------------ |
| `signup-campaigns-core`  | admin, webapp | `lib/signup-campaigns/{schemas,model,queries}.ts`, `components/signup-campaigns/welcome-box.tsx`       |
| `signup-campaigns-admin` | admin         | `lib/signup-campaigns/{campaign-changes,admin-queries,images,indexes}.ts` (install together with core) |

- `schemas.ts`: zod schemas and types for campaigns, revisions, images and the export file.
- `model.ts`: campaign state (draft, scheduled, active, expired, archived), key normalization, `findLiveCampaign` for a cached list.
- `queries.ts` (server only): collection names, `getLiveCampaigns`, `getCampaignImage`.
- `welcome-box.tsx`: `<CampaignWelcomeBox>`, the box on the signup page and in the admin preview. Markdown without raw HTML, a fixed set of elements, headings as h3/h4, `https:` links only, `lang` on the box, the image only with alt text. It lives under `components/` because the apps' Tailwind configs scan `components/` but not `lib/`.
- `campaign-changes.ts`: the rules for changing a campaign, without a database: the next revision for create, update, archive and restore, the revision check, and the revision record.
- `admin-queries.ts` (server only): the writes for those changes, each with its revision; listing campaigns and revisions.
- `images.ts` (server only): checks an upload (PNG, JPEG or WebP by its first bytes, at most 5 MB), re-encodes it with `sharp` (upright, at most 1200 px, no metadata) and refuses results over 300 KB. The image ID is the sha256 of the stored bytes.
- `indexes.ts` (server only): `ensureSignupCampaignIndexes(db)`. The unique indexes keep keys unique and revisions in order, so run it before the first write in a database.

The server-only functions take a MongoDB `Db`, so each app passes its own connection.

## Data

- `campaigns`: one document per key. The key is lowercase, never changes and is never reused (archiving keeps the document). `revision` goes up by one with every change.
- `campaign_revisions`: append-only; the campaign as it was after each change, with `changeType` (create, update, archive, restore, import), `changedBy` (`{ id, email }`) and `changedAt`.
- `campaign_images`: the bytes as BinData, `_id` is their sha256.

A save names the revision the editor loaded; if the campaign has moved on, it fails with `CampaignError` code `conflict` and nothing is written. The campaign is replaced first and the revision appended after, without a transaction (the local stack's MongoDB has no replica set, and transactions have been unreliable on the Azure Cosmos DB deployments before): if the process dies in between, the campaign is right and that one revision snapshot is missing. Restoring an archived campaign brings it back as a draft, so it goes live only when someone activates it again.

## Changing the code

1. Edit the files in `registry/signup-campaigns/` (tests sit next to them and are not installed).
2. `pnpm test`: unit tests of the logic, with no database. `pnpm test:integration` runs the `*.integration.test.ts` files, which check the MongoDB queries; it needs `MONGODB_TEST_URI` pointing at a running MongoDB, such as a local stack's (`mongodb://127.0.0.1:<port base + 40>`). Each test file uses its own database there and drops it at the end.
3. `pnpm registry:build`: writes the items to `registry/r/`. Commit `registry/r/` with the source; `pnpm registry:check` fails when they don't match.
4. Reinstall in the apps (below) and commit there too.

`registry/r/` is outside `public/` on purpose: the code is private, and the admin app would serve anything in `public/` to everyone.

## Installing in an app

From the app's checkout, with flusurvey-admin checked out next to it. The core item needs zod 4, and the install upgrades `zod` in the app's `package.json`; the webapp is still on zod 3, so install it there only once it has moved to zod 4 together with `@hookform/resolvers` (CAMP-5), or its forms stop showing field errors.

```sh
pnpm dlx shadcn@4.24.1 add ../flusurvey-admin/registry/r/signup-campaigns-core.json --yes --overwrite
# in the admin only, together with core:
pnpm dlx shadcn@4.24.1 add registry/r/signup-campaigns-core.json registry/r/signup-campaigns-admin.json --yes --overwrite
```

The CLI copies the files to their targets and adds the npm dependencies (`zod@^4`, `mongodb`, `react-markdown`, `server-only`, and `sharp` for the admin item) to the app's `package.json`. Items name each other by path rather than through `registryDependencies`, because the CLI resolves a relative dependency path from the app, not from the registry.

**Drift check**: run the same install command, then check that `git status --porcelain -- lib/signup-campaigns components/signup-campaigns` prints nothing (unlike `git diff`, it also catches files the install had to create). Any output means the app's copy was edited by hand or is behind the registry.
