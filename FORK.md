# Changes to case-admin files in flusurvey-admin

flusurvey-admin is a copy of [case-admin](https://github.com/case-framework/case-admin) (see "case-admin and its platform copies" in `AGENTS.md`). Every edit to a file that came from case-admin is listed here, with why it couldn't be shared. Remove an entry when its edit goes away.

## `package.json` and `pnpm-lock.yaml`

- **What:** dependencies `mongodb` and `sharp`; dev dependency `vitest`; scripts `test` and `test:integration`.
- **Why:** the signup campaigns code (`lib/signup-campaigns/`, flusurvey only) needs them for its storage, its images and its tests. Signup campaigns are a flusurvey-only feature for now; case-admin gets them if another platform wants them.
- **When syncing:** keep both sides' changes; regenerate `pnpm-lock.yaml` with `pnpm install` rather than merging it by hand.
