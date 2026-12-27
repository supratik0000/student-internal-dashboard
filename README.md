# Student Dashboard

Management system for a coaching centre: admissions, the demo-class sign-up flow, offline fee collection, attendance, and portals for admins, teachers, students and parents.

**Stack:** Next.js 16 (App Router, TypeScript) · PostgreSQL 18 · Drizzle ORM · Tailwind CSS 4

## Run it locally

**On Windows, double-click `run.bat`.** It checks PostgreSQL, updates the database, starts the app and opens http://localhost:3000. Keep its window open while using the app; close the window to stop.

`run.bat` runs the fast production version. After the code changes it rebuilds first, which takes a minute or two. For working on the code, use `npm run dev` instead, which reloads on every change but opens pages more slowly.

To run it by hand instead, you need Node.js 20+ and PostgreSQL running on `localhost:5432` (already installed on this machine):

```bash
npm install
npm run db:migrate   # create/update tables
npm run db:seed      # sample data (skip if the database already has data)
npm run dev          # http://localhost:3000
```

### Sample logins (after `db:seed`)

| Role    | Mobile     |
|---------|------------|
| Admin   | 9000000001 |
| Teacher | 9000000002 |
| Student | 9000000003 |
| Parent  | 9000000004 |

All sample accounts use the password stored as `SEED_DEFAULT_PASSWORD` in `.env`.

## Settings (`.env`)

| Key | What it is |
|-----|------------|
| `DATABASE_URL` | PostgreSQL connection string |
| `POSTGRES_PASSWORD` | Password of the local `postgres` user |
| `APP_SECRET` | Secret for signing ID-card QR codes |
| `APP_URL` | The app's public web address, such as `https://yourcentre.in`. QR codes on ID cards point here, so set it before printing cards |
| `SEED_DEFAULT_PASSWORD` | Password given to sample accounts by `db:seed` |

`.env` is git-ignored. Never commit or share it.

## Database commands

| Command | Does |
|---------|------|
| `npm run db:generate` | Create a migration after editing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations |
| `npm run db:seed` | Fill an empty database with sample data |
| `npm run db:reset` | Delete all rows (local only) |
| `npm run db:studio` | Browse the data in Drizzle Studio |
| `npm run db:backup` | Back up the database and uploaded files |
| `npm run db:centre` | Fill in Edutech's details, logo, branches and courses (safe to run again) |
| `npm run db:demo` | Add 10 demo students that show every feature. Remove them with `npm run db:demo -- --remove` |

## Backups

Double-click `backup.bat`. It saves the database and uploaded files to `backups\<date-time>` and keeps the newest 30. Copy that folder to a pen drive or Google Drive now and then, because a backup on this PC is lost if the PC fails.

To restore a backup into an empty database:

```bash
pg_restore -h localhost -U postgres -d student_dashboard --clean --if-exists --no-owner backups/DATE-TIME/database.dump
```

Then copy that backup's `uploads` folder over the app's `uploads` folder.

## Password reset codes

| Channel | What to set in `.env` | Cost |
|---------|----------------------|------|
| Email | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`. A Gmail account with an app password works: host `smtp.gmail.com`, port 587 | Free |
| SMS | `FAST2SMS_API_KEY` from a Fast2SMS account. Uses its OTP route, which needs no DLT registration | About 15-25 paise per code |
| WhatsApp | The WhatsApp settings, plus an approved Authentication template named `password_code` | About 13 paise per code |

Restart the app after changing `.env`. Only the channels that are set up are offered.

## Message sending

Fee reminders, absence alerts and job alerts go in a queue. Nothing is sent until an email or WhatsApp account is added to `.env`; see `.env.example`. The hourly job adds late fees, queues reminders and sends what is waiting. The Notifications page shows its status.

## What's built

- **Login** with mobile number + password for all roles, with a lock after 5 wrong tries. New accounts made by an admin must choose their own password at first login.
- **Forgot password:** the person picks email, SMS or WhatsApp and gets a 6-digit code (10 minutes, 5 tries, single use), then sets a new password and is logged in. The request also shows on the admin dashboard, so the centre can reset it by hand. Codes need the email, `FAST2SMS_API_KEY` or WhatsApp settings in `.env`.
- **Student sign-up flow:** register → choose offline/online → book a free demo class *or* skip → complete profile → request admission for a chosen course. The menu stays hidden until sign-up is done. To stop mass fake accounts, one internet connection can create up to 100 accounts an hour (`SIGNUP_LIMIT` in `src/lib/auth.ts`); students added or imported by an admin are not limited. Demo times, closed days and seats per time are set in Settings.
- **Admin:** dashboard, students (add, edit, parents, batches, status, photo, resume), courses, subjects, fee plans, batches, branches, academic sessions, centre settings and logo, staff, attendance with reports, tests and marks, study material, notices, placements, job notices, library, ID cards, admission forms, Excel import and export, notifications.
- **Fees (offline only):** each due stores only *paid/unpaid* and *paid on* date. Marking a due paid assigns a receipt number such as `MAIN/2026-27/00042` and a printable receipt. Discounts, late fees and waivers are supported.
- **ID cards:** printable cards with a signed QR code that opens a public check page. Set `APP_URL` before printing.
- **Teacher:** batches, attendance, tests and marks, study material, notices, marking demo classes as attended or not, with a note, and checking written test papers shared out to them.
- **Parent:** each child's fees, receipts, attendance, marks, ID card and notices.
- **Student:** dashboard, fees, attendance, marks, mock tests, study material, library, jobs and placements (with *I want to apply* on company openings, which the centre sees on the notice), ID card, notices, profile.
- **Mock tests:** the super admin writes timed multiple-choice tests for all students, a course or a batch, by hand or from an Excel sheet (template under the import box). Optional opening and closing times, negative marking and shuffled question order. Students get a countdown timer, a question grid, mark-for-review, and answers that save as they go; the test submits itself at time-up. Marking happens on the server, and the right answers are never sent to the browser before the student submits. Afterwards the student sees the score, rank and (if switched on) the right answers with explanations; the admin sees everyone's results. Questions lock once anyone has taken the test.
- **Written (long answer) tests:** the same Mock Tests screen, with the type set to *Written answers*. The admin types each question with its marks and an optional model answer, and can attach a question paper PDF or photo. Students write on paper during the writing time, then photograph their pages (phone camera or file upload; photos are shrunk to about 1600 pixels before upload) during the upload time that follows. Pages can be reordered or removed until submitting. Uploaded pages are handed in automatically when the upload time ends; a student who uploaded nothing gets zero.
- **Paper checking:** each submitted paper goes automatically to one checker, the one with the fewest papers waiting among the super admins, the admins of the student's branch and the teachers of the student's batch. Only that checker sees the paper until it is marked (under *Paper Checking*), giving marks and a note per question and a remark for the whole paper. Then the student sees the marks, rank and model answers, and the student's admins can see the paper. An admin can move a waiting paper to another checker, and disabling a login moves its waiting papers on.
- **Webcam check:** an on/off switch on any mock test. Students must turn on their camera to start; it takes a small photo about every minute and notes when the camera goes off. Admins and the paper's checker see the photos on the student's sitting page. Browsers allow the camera only over `https` (or on `localhost`), so it needs the app's https address.

## Project layout

```
src/
  app/            pages: (auth) · account · admin · teacher · student · parent · receipt · id-card · admission-form · verify
                  actions/ holds Server Actions shared by several roles
  components/     ui/ · shell/ · academics/ · checking/ · exam/ · fees/ · documents/ · account/
  db/             schema.ts (all tables) · index.ts (connection)
  lib/            auth.ts and access.ts (who can do what) · env.ts (.env settings)
                  data/ (reads) · domain/ (rules, saving, Excel imports) · notifications/ · jobs.ts
scripts/          npm run db:* scripts
drizzle/          SQL migrations
docs/             ARCHITECTURE.md · Checklist_Status.txt
```

[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains where new code goes. Before building, run `npm run check` (typecheck and lint).
