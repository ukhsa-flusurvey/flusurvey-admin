# Admin modules

A module is an admin tool that a platform copy of case-admin (such as flusurvey-admin or infectieradar-admin) adds for itself, without editing any case-admin file. It gets its own card on the home page, its own pages under `/tools/<module>`, and an access rule. Instances that don't install a module don't ship its code.

case-admin itself ships no modules: `extensions/registry.ts` is an empty list, and the admin app looks and works as it always did.

## What users see

- **Home page:** each module the user may use gets a card in "Available Tools", after "Standalone editors" and before "Documentation", in the same style as the built-in tools. Public modules come first. Users without access see no card.
- **Module pages:** public module pages open for everyone. For the other modules, a logged-out user who opens a module page is sent to the login page and comes back after signing in, and a logged-in user without access is sent to the "Access Required" page (`/auth/module-access-required`).
- **Management API down:** cards for modules that need a login disappear and their pages stay closed. Public modules keep working.

## Who may use a module

Each module has a `requires` rule:

| `requires`                               | Who                       | Needs login and management API |
| ---------------------------------------- | ------------------------- | ------------------------------ |
| `{ appName: 'my-app', role: 'my-role' }` | Users with that app role  | Yes                            |
| `'admin'`                                | Admins only               | Yes                            |
| `'public'`                               | Everyone, also logged out | No                             |

Admins meet every rule, as they do for study permissions.

Use `'public'` only for tools that run entirely in the browser or on the Next.js server without the CASE backend, like the standalone editors. A public module must not call the management API, since its users may not be logged in.

### Giving users an app role

1. In **User management → Available App Roles**, add an app role with the module's app name and role (for example `flusurvey-admin` / `signup-campaign-editor`). No permissions are needed for the module itself.
2. Open the user under **User management → Management Users** and assign the app role.

The user sees the card after reloading the home page. If an app role is removed, the user loses access on their next request.

## Adding a module

Everything a module needs lives in **new files** in the copy, except for its entry in `extensions/registry.ts` and, if it has endpoints, its router in `extensions/routers.ts`. The example below adds a "Notes" tool.

### 1. Icon

Add an icon component next to the built-in ones, using `ToolIconBase`:

```tsx
// components/tool-icons/NotesIcon.tsx
import React from "react";
import { BsJournalText } from "react-icons/bs";
import ToolIconBase from "./ToolIconBase";

const NotesIcon: React.FC<{ size: "md" | "lg" }> = (props) => (
  <ToolIconBase
    size={props.size}
    icon={<BsJournalText />}
    color="bg-gradient-to-b from-amber-400 to-amber-600 text-white"
  />
);

export default NotesIcon;
```

### 2. Registry entry

```ts
// extensions/registry.ts
import NotesIcon from "@/components/tool-icons/NotesIcon";
import type { AdminModule } from "./types";

export const modules: AdminModule[] = [
  {
    id: "notes",
    title: "Notes",
    description: "Shared notes for the study team.",
    href: "/tools/notes",
    icon: NotesIcon,
    requires: { appName: "my-platform-admin", role: "notes-editor" },
  },
];
```

`id` must be unique and stable; the helpers below refer to the module by it. The type and the meaning of each field are in `extensions/types.ts`.

### 3. Pages

Put the pages under the module's `href`, in `app/(default)/tools/<module>/`, and call `requireModuleAccess` at the top of each page:

```tsx
// app/(default)/tools/notes/page.tsx
import { requireModuleAccess } from "@/lib/modules";

export default async function Page() {
  await requireModuleAccess("notes");
  // ... load and render the page
}
```

`proxy.ts` also checks requests under a module's `href` early, before anything renders, but the page-level call is the check to rely on: keep it in every page.

Don't rely on a check in a layout alone. Next.js renders the page next to its layout, so a page whose layout redirects can still send its data to the browser.

### 4. Endpoints: a tRPC router

Give the module its endpoints as a tRPC router. Build every procedure on `moduleProcedure('<id>')`, which applies the module's `requires`, so the endpoints follow the same rule as the pages without a check of their own:

```ts
// app/(default)/tools/notes/router.ts
import { z } from "zod";
import { moduleProcedure, router } from "@/lib/trpc/init";

const notesProcedure = moduleProcedure("notes");

export const notesRouter = router({
  list: notesProcedure.query(async ({ ctx }) => {
    // ctx.accessToken: the user's management API token; ctx.permissions: their permissions and app roles
    return [{ id: "1", text: "First note", createdAt: new Date() }];
  }),
  save: notesProcedure.input(z.object({ text: z.string().min(1) })).mutation(async ({ input }) => {
    // ...
    return { ok: true };
  }),
});
```

List the router in `extensions/routers.ts`, by module ID:

```ts
// extensions/routers.ts
import { notesRouter } from "@/app/(default)/tools/notes/router";

export const moduleRouters = {
  notes: notesRouter,
};
```

The router is then available as `trpc.ext.notes`, typed from its code. A router whose key isn't a module in `extensions/registry.ts` throws as soon as the app router loads (the first tRPC request or server component using it).

In a client component:

```tsx
"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/lib/trpc/client";

export function NotesList() {
  const trpc = useTRPC();
  const notes = useQuery(trpc.ext.notes.list.queryOptions());
  const save = useMutation(trpc.ext.notes.save.mutationOptions());
  // ...
}
```

In a server component, call it directly with `caller`, or prefetch it for client components below:

```tsx
import { caller, HydrateClient, prefetch, trpc } from "@/lib/trpc/server";

const notes = await caller.ext.notes.list();
// or:
await prefetch(trpc.ext.notes.list.queryOptions());
return (
  <HydrateClient>
    <NotesList />
  </HydrateClient>
);
```

A logged-out user gets `UNAUTHORIZED` (401), a user without access gets `FORBIDDEN` (403), and `SERVICE_UNAVAILABLE` (503) means the management API couldn't be reached. Values such as `Date` arrive as they were sent (superjson).

A **public** module builds its procedures on `publicProcedure` instead (`moduleProcedure` refuses public modules, since there is no login to check). `/api/trpc` is open in `proxy.ts`, so they work logged out; each procedure does its own check.

Besides `moduleProcedure`, `lib/trpc/init.ts` has `publicProcedure`, `authedProcedure` (any logged-in user), `adminProcedure` and `appRoleProcedure(appName, role)`, for procedures that need another rule than the module's.

### Route handlers and server actions

New endpoints should be tRPC procedures. If a module still needs a route handler (for example a file download) or a server action, check access in each one with `hasModuleAccess`: route handlers usually live outside the module's `href` (for example under `app/api/`), and a server action can be called from any page, so `proxy.ts` doesn't cover them.

Requests under `app/api/` other than `/api/trpc` always need a login, whatever the module's rule. Put the route handlers of a **public** module under its `href` instead (for example `app/(default)/tools/notes/api/list/route.ts`, served at `/tools/notes/api/list`), so logged-out users can reach them; keep `hasModuleAccess` in them all the same.

```ts
// app/api/notes/export/route.ts
import { hasModuleAccess } from "@/lib/modules";

export async function GET() {
  if (!(await hasModuleAccess("notes"))) {
    return Response.json({ error: "forbidden" }, { status: 403 });
  }
  // ...
}
```

## Helpers

In `lib/modules.ts` unless noted:

| Helper                                     | Use in                         | Does                                                                                                                                    |
| ------------------------------------------ | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `requireModuleAccess(id)`                  | Module pages                   | For modules that need a login: redirects to login when logged out, to `/auth/module-access-required` without access. Returns the module |
| `hasModuleAccess(id)`                      | Route handlers, server actions | Returns `true` or `false`                                                                                                               |
| `moduleProcedure(id)` (`lib/trpc/init.ts`) | tRPC routers                   | Base procedure that applies the module's `requires`                                                                                     |
| `getAccessibleModules()`                   | Server components              | The modules the current user may use (the home page uses it)                                                                            |

## Platform copies and syncing

- `extensions/registry.ts` and `extensions/routers.ts` are **platform-owned**. case-admin keeps them empty, and syncing a copy with case-admin always keeps the copy's version: `sync-script.sh` and the manual steps in `AGENTS.md` restore them after the merge. They need no `FORK.md` entry.
- Keep everything else a module needs (icon, pages, routers, components) in new files, so syncing never conflicts with them.
- If a module turns out useful for every platform, move it into case-admin itself and make it configurable, following "Share first, diverge only when you must" in `AGENTS.md`.
