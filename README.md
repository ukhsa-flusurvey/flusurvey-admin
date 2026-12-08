This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Environment variables

```
# --> needs to be removed
# NEXTAUTH_URL=<url-to-your-app>


# --> replaced by "AUTH_SECRET"
# NEXTAUTH_SECRET=<supersecretvalue>
AUTH_SECRET=<supersecretvalue>


NEXT_PUBLIC_DEFAULT_LANGUAGE=nl
NEXT_PUBLIC_APP_NAME=<app name>
NEXT_PUBLIC_SUPPORTED_LOCALES=nl,en
INSTANCE_ID=<instance id>
MANAGEMENT_API_URL=<url-to-the-management-api-server>
```

### Development login

For local runs without Microsoft Entra ID (end-to-end tests, seeded test stacks, screen recordings), set `DEV_LOGIN_USERS` to a JSON list of users. The login page then also shows an email and password form, and doesn't go to Entra by itself. Signing in goes through the management API like an Entra login, so the management user and its permissions are real; the role `ADMIN` makes the user an admin.

```
DEV_LOGIN_USERS='[{"email":"admin@example.com","password":"admin","name":"Admin","roles":["ADMIN"]},{"email":"researcher@example.com","password":"researcher"}]'
```

Never set it in a deployment: anyone who knows a listed password gets that user's access.

### Opening `next dev` from another machine

`next dev` serves its scripts and hot reload only to `localhost`. When you open the dev server through another host name (for example a test machine on your network, or behind a proxy), list that name in `ALLOWED_DEV_ORIGINS`, comma-separated; otherwise the page renders but its scripts are blocked, so buttons and forms don't work. It has no effect on `next build` or `next start`.

```
ALLOWED_DEV_ORIGINS=test-machine.example.ts.net
```

## Admin modules

Platform copies of case-admin can add their own admin tools (home-page card, pages, access rule, tRPC endpoints) without editing case-admin files. See [docs/admin-modules.md](docs/admin-modules.md).

### Git commands

Update upstream branch from reference project

```
git fetch reference-project
git pull reference-project main:upstream
git push origin upstream
```

Rebase local branch onto upstream branch

```
git rebase --onto <new-base-commit> <old-case-commit>
```

Push local upstream branch to reference project main branch

```
git push reference-project upstream:main
```

```

```
