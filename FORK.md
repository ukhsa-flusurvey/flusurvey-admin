# Changes to case-admin files in flusurvey-admin

flusurvey-admin is a copy of [case-admin](https://github.com/case-framework/case-admin) (see "case-admin and its platform copies" in `AGENTS.md`). Every edit to a file that came from case-admin is listed here, with why it couldn't be shared. Remove an entry when its edit goes away.

## `package.json` and `pnpm-lock.yaml`

- **What:** dependencies `mongodb` and `sharp`; dev dependency `vitest`; scripts `test`, `test:integration`, `registry:build` (runs a pinned shadcn CLI through `pnpm dlx` and formats its output with oxfmt) and `registry:check`.
- **Why:** the signup campaigns registry (`registry/`, flusurvey only) needs them for its code, its tests and building its items. Signup campaigns are a flusurvey-only feature for now; case-admin gets them if another platform wants them.
- **When syncing:** keep both sides' changes; regenerate `pnpm-lock.yaml` with `pnpm install` rather than merging it by hand.
