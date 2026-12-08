<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Formatting

Format with oxfmt, using its defaults: run `pnpm format` before you commit (`pnpm format:check` checks without writing). Commits that only reformat go in `.git-blame-ignore-revs`.

# case-admin and its platform copies

Platforms run their own copy of this repo (for example the infectieradar and flusurvey admin apps). A copy is not a GitHub fork: it merges this repo's `main` to take changes. This file and `sync-script.sh` come from case-admin, so they are the same in every copy.

## Share first, diverge only when you must

Every change in a copy makes the next sync harder, and every improvement made in case-admin helps all platforms. So:

- Build new behavior in case-admin and make it configurable for the platforms that need it (an environment variable, like `NEXT_PUBLIC_APP_NAME`, or a setting), even when only one platform uses it today.
- If a platform needs to plug something in, add a hook or extension point to case-admin, then add the platform's part in the copy as new files.
- In a copy, prefer adding files of its own (deployment files, icons, platform-only pages) over editing files that came from case-admin.
- Edit a file from case-admin in a copy only when none of the above works. Record every such edit in the copy's `FORK.md`: the file, what was changed, and why it couldn't be shared. `FORK.md` exists only in copies, so it never conflicts. Remove the entry when the edit goes away.

## New endpoints: tRPC

Write new endpoints as tRPC procedures, not server actions or route handlers: case-admin's own in `lib/trpc/routers/core.ts` (`trpc.core.*`), a module's in its own router (below). Pick the base procedure in `lib/trpc/init.ts` that states who may call it. Existing server actions stay as they are. Client components use `useTRPC()` from `lib/trpc/client.tsx`; server components use `caller` or `prefetch` from `lib/trpc/server.tsx`.

## Modules and platform-owned files

A copy adds its own admin tools as modules, without editing case-admin files. The full guide, with examples, is in [`docs/admin-modules.md`](docs/admin-modules.md); in short:

- List the module in `extensions/registry.ts`: `{ id, title, description, href, icon, requires }` (type in `extensions/types.ts`). `requires` is an app role (`{ appName, role }`), `'admin'`, or `'public'` for a tool that needs no login and no management API (like the standalone editors); admins meet every requirement. The home page shows the module's card only to users who meet `requires`.
- Put its pages in new files under `app/(default)/tools/<module>/`, below its `href`: `proxy.ts` checks every request there. Call `requireModuleAccess('<id>')` (`lib/modules.ts`) in its pages as well, and `hasModuleAccess('<id>')` in any route handler or server action it has: those usually live outside the `href`, and a server action can be called from any page. Don't rely on a check in a layout alone: Next.js renders the page next to the layout, so the page's data can reach the browser anyway.
- Give it endpoints as a tRPC router in a new file, built on `moduleProcedure('<id>')` (`lib/trpc/init.ts`), which applies the module's `requires` (a public module uses `publicProcedure`); list the router in `extensions/routers.ts` by module ID. Clients call it as `trpc.ext.<id>`.
- Keep its icon and other code in new files too, so only the copy ships it.

`extensions/registry.ts` and `extensions/routers.ts` are **platform-owned**: case-admin keeps them empty, and syncing always keeps the copy's version, without a decision or a `FORK.md` entry. Don't change their shape in case-admin; change `extensions/types.ts` instead.

## Syncing a copy

In the copy's checkout (`git remote -v` shows `origin` is not case-framework/case-admin), with no uncommitted changes:

```sh
git remote get-url upstream >/dev/null 2>&1 || git remote add upstream https://github.com/case-framework/case-admin.git
git fetch origin && git fetch upstream
git switch -c sync/case-admin-$(date +%Y%m%d) origin/main
# Files changed both in this copy and upstream since the last sync:
base=$(git merge-base HEAD upstream/main)
comm -12 <(git diff --name-only "$base" HEAD | sort) <(git diff --name-only "$base" upstream/main | sort) | grep -vxE 'extensions/(registry|routers)\.ts' || true
git merge --no-ff --no-commit upstream/main
# Platform-owned files always keep this copy's version, also after a conflict
# (one command per file: before the copy has a file, its command fails and upstream's empty one stays):
git checkout HEAD -- extensions/registry.ts
git checkout HEAD -- extensions/routers.ts
# Resolve any conflicts and decide for each listed file (below), then:
git commit
```

Git merges changes in different parts of a file by itself, but a file both sides changed needs a decision even when git reports no conflict. For each file in that list, check `FORK.md` for why the copy changed it, then choose one:

- keep the copy's version,
- take case-admin's version, because the copy's change is no longer needed (or case-admin now covers it; remove its `FORK.md` entry),
- or apply the copy's change again on top of case-admin's new code.

Write the decision for each file in the pull request, and ask when the right choice isn't clear. Then push the branch and open a pull request into `main`. Merge it with a merge commit, not squash or rebase, so the next sync only brings what is new. `./sync-script.sh` does the same merge for people working on `main` directly and lists the same files.

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
