# How the code is organised

Next.js 16 (App Router) · PostgreSQL · Drizzle ORM · Tailwind CSS 4. One app serves four kinds of user: admins (super admin and branch admin), teachers, students and parents.

## Folders

```
docs/                     this file · Checklist_Status.txt (feature status) · archive/ (old notes)
drizzle/                  SQL migrations, made by `npm run db:generate`. Never edit by hand.
scripts/                  npm run db:* scripts (seed, demo, centre, backup, reset) and needs-build.mjs for run.bat
src/
  app/                    pages and routes; the folder path is the web address
    (auth)/               login · register · forgot-password (the brackets keep "(auth)" out of the address)
    account/              change password, open to every role
    admin/ teacher/ student/ parent/
      layout.tsx          the role's menu, drawn by components/shell/AppShell
      <area>/page.tsx     a screen
      <area>/actions.ts   the Server Actions that screen's forms call
    actions/              Server Actions used by more than one role: auth · academics · checking
    receipt/ id-card/ admission-form/   printable pages
    verify/[token]        public check page behind the ID card QR code
    files/[id]/route.ts   serves uploaded files after checking who is asking
    page.tsx              public home page
  components/
    ui/                   buttons, cards, tables, form fields, ActionButton
    shell/                AppShell, menus, centre name and logo
    academics/ checking/ exam/ fees/ documents/ account/   screens shared by more than one role
  db/
    schema.ts             every table
    index.ts              the connection (also used by the npm run db:* scripts)
  lib/
    auth.ts               sessions and role checks: requireUser, requireAdmin, requireSuperAdmin, requireStaff
    access.ts             what a branch admin may see: branchScope, canAccessBranch, assertStudentAccess
    env.ts                every .env setting the app reads, and the check run when the server starts
    data/                 reads: queries that return what a screen shows (most are re-exported by queries.ts)
    domain/               rules and saving used by more than one action
      enrollment · fees · codes (student IDs, receipt numbers) · student (requireStudent, parents)
      password-reset · id-card · excel · imports/ (Excel import of students, fees, mock questions)
    notifications/        message queue, templates, email/WhatsApp/SMS senders
    jobs.ts               the hourly job (late fees, reminders, sending), started by instrumentation.ts
    files.ts · signing.ts · password.ts       uploads, signed QR tokens, password hashing
    cn · constants · format · form-helpers · pagination · validation     small shared helpers
  instrumentation.ts      runs once at server start: settings check, hourly job
  proxy.ts                sends visitors with no session cookie to /login (a shortcut only, not the real check)
```

## Where new code goes

| You are adding | Put it in | Rules |
|---|---|---|
| A screen | `app/<role>/<area>/page.tsx` | Start with a role check (`requireUser`, `requireAdmin`, `requireSuperAdmin`, `requireStaff`, `requireOnboardedStudent`). Read data through `lib/data`; don't query the database in the page. Reading enum lists from the schema is fine. |
| A form's save | `actions.ts` next to the screen | Starts with a role check. For a student id, also `assertStudentAccess`. Check input with zod via `formFields`, return a `FormState`. Keep it short: call `lib/domain` for anything shared. |
| An action several roles use | `app/actions/<topic>.ts` | Same rules. |
| A query | `lib/data/<area>.ts` | Starts with `import "server-only"`. Return only the fields the screen needs. |
| A rule used by more than one action | `lib/domain/` | Starts with `import "server-only"`. Takes a transaction (`tx`) when the caller needs one. |
| UI for one screen | next to the page | |
| UI used by a second screen or role | `components/<area>/` | Move it there when the second user appears; don't import one route's files from another. |
| A setting in `.env` | `lib/env.ts` plus `.env.example` and the README | Don't read `process.env` anywhere else. If it's required, add it to `settingsProblems()`. |
| A table or column | `db/schema.ts`, then `npm run db:generate` | Commit the generated migration with the change. |

**Who can do what** is checked on the server in every page, action and route, never only by hiding a button. `proxy.ts` is just a shortcut to the login page. Branch admins are held to their branch through `lib/access.ts`, and teachers to their own batches through `canManageBatch` in `lib/data/academics.ts`.

Files that start with `import "server-only"` must never be imported by a `"use client"` component; the build stops if one is. The `npm run db:*` scripts run outside Next.js, so they can only import `@/db` and `@/lib/password`, not server-only files.

## Checking a change

```
npm run check          # typecheck + lint
```

The app on this PC runs from `.next`, so build a test copy elsewhere instead of building in place:

```
$env:NEXT_DIST_DIR = ".next-test"; npx next build; Remove-Item Env:NEXT_DIST_DIR
```

Run the test copy against a separate test database, never the live one.

## Pinned package versions

`package.json` has an `overrides` section that forces newer, patched versions of three packages exceljs uses: `unzipper` 0.12.5, `uuid` 11.1.1, and `glob` 15.0.3 inside `archiver-utils`. exceljs 4.4.0 asks for older versions that have security advisories. The app only uses exceljs's `xlsx.load` and `xlsx.writeBuffer`, which go through JSZip, so those advisories never applied in practice; the overrides just clear the alerts. `exceljs` is also listed in `serverExternalPackages` in `next.config.ts`, because the newer `unzipper` contains optional Amazon S3 code that the bundler would otherwise try to find.

When exceljs releases a new version, remove the overrides, run `npm install` and `npm audit --omit=dev`, and keep only the overrides that are still needed. After any dependency change, test the Excel templates, exports and imports.

`npm audit` still lists 4 moderate issues inside `drizzle-kit` (an old `esbuild` used by its config loader). They only affect esbuild's development web server, which drizzle-kit doesn't use. The offered fix would downgrade drizzle-kit and break `npm run db:migrate`, so leave them until drizzle-kit updates.

## Still to do

- **Phase 2:** split `db/schema.ts` into one file per area (`drizzle-kit generate` should then report no changes), and split `app/admin/students/actions.ts` (profile, parents, files, status).
- **Phase 3:** save automated tests (Vitest for fees, receipt codes, validation and branch access; Playwright to open every page as each role), then move to the VPS with https, which the webcam check needs, and back up somewhere other than this PC.
- Optional: group the printable pages under `(print)` and the public pages under `(public)` (web addresses stay the same), and move one-screen UI into `_components/` folders.
