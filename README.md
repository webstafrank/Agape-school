# Sindo Agape Education Center

Public website and role-based portals for **Sindo Agape Education Center**, a school
with three sections: Kindergarten, Primary, and Junior Secondary.

> Motto: **"Your future is here."**

## Monorepo layout

| Path        | Stack                                             | Deploys to |
|-------------|---------------------------------------------------|------------|
| `frontend/` | Next.js 16 (App Router) · TypeScript · Tailwind   | Vercel     |
| `backend/`  | Django 5 · Django REST Framework · PostgreSQL     | Railway    |

Project conventions live in [`CLAUDE.md`](./CLAUDE.md); the build checklist is
in [`PLAN.md`](./PLAN.md). Every change is verified with the
`verify-agape-change` skill (`.claude/skills/verify-agape-change/SKILL.md`).

## Frontend

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000
npm run typecheck  # tsc --noEmit
npm run lint       # eslint
npm test           # vitest run
npm run build      # production build
```

## Backend

The system Python lacks `ensurepip`, so pip is bootstrapped into the venv.
Copy `backend/.env.example` to `backend/.env` first: it sets `DEBUG=True`,
without which the backend starts in production mode and refuses to run
without its production variables. **Already have a `backend/.env`? Add the
line `DEBUG=True` to it**, or `migrate`, `runserver` and `makemigrations`
stop with "SECRET_KEY must be set when DEBUG is off" (pytest is unaffected).

```bash
cd backend
python3 -m venv --without-pip .venv
curl -sS https://bootstrap.pypa.io/get-pip.py | .venv/bin/python
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver   # http://localhost:8000
.venv/bin/pytest                       # tests
.venv/bin/python manage.py seed_demo_content  # optional, DEBUG only: "[Sample]" news/events
.venv/bin/python manage.py seed_demo_school   # optional, DEBUG only: demo class, results, timetable, fees
                                              # + TEST-STU-001 / TEST-STAFF-01 / test-admin (pw: local-dev-only-pw)
```

News & events are managed in Django admin (`/admin/` › News › Posts). Only
posts that are published and whose publish time has passed appear on the site.
Times entered in admin are Kenya time (`Africa/Nairobi`).

Day-to-day school admin happens in the **admin portal** (`/portal/admin`):
users (with one-time generated passwords), classes and teaching assignments,
terms and publishing results, gallery approvals, school-wide announcements,
and admissions enquiries. Subjects, timetables, fees, news posts, and adding
gallery media are managed in Django admin. Students only see a
term's results after an admin ticks "results published" (or uses the
"Publish results" action) on that term. Once published, results are locked
for teachers; an admin can unpublish the term (or edit in admin) to correct one. CBC score bands live in
`backend/school/grading.py` — confirm them with the school.

Gallery photos/videos are added in Django admin (Gallery › Gallery items) by
pasting a hosted link (photos: Cloudinary or Google Photos; videos: YouTube or
an https video file). New items stay hidden until an admin approves them — only
approve media with parental consent for any identifiable child. Approved photos
appear on the Gallery page and in the home page "Life at Agape" slider (lowest
"sort order" first) within a minute, no redeploy needed.

Google Photos: a share link (`photos.app.goo.gl/...`) is a web page, not an
image, and will be rejected. Open the shared photo in a browser, right-click the
image, choose "Copy image address", and paste that `lh3.googleusercontent.com`
link (it must start with `https://lh3.googleusercontent.com/pw/`). Replace the
size part at the end (e.g. `=w600-h315-p-k`) with `=w2400` for a sharp image.
Google doesn't promise these links last forever; if a photo ever shows as
broken, re-copy its address (or move it to Cloudinary).

The school's first five photos are loaded with
`python manage.py seed_gallery_photos` (once per environment). It does nothing
if the gallery already has any items, so a photo an admin deleted never comes
back. If `MEDIA_IMAGE_HOSTS` (backend) or `IMAGE_REMOTE_HOSTS` (frontend) are
set in production, add `lh3.googleusercontent.com` to both (or unset them to use
the defaults) before seeding, or the photos are rejected or show as broken.

### Configuration (environment variables)

| Variable        | Purpose                                    | Default (dev)             |
|-----------------|--------------------------------------------|---------------------------|
| `DEBUG`         | `True` for local development only. **Unset means `False`** (production) | `False` |
| `SECRET_KEY`    | **required in production**, 50+ random characters: `python -c "import secrets; print(secrets.token_urlsafe(64))"` | dev key when `DEBUG=True` |
| `ALLOWED_HOSTS` | comma-separated API hosts; **required in production** (`healthcheck.railway.app` is added automatically) | `localhost,127.0.0.1` |
| `DATABASE_URL`  | Postgres URL (psycopg); **required in production**, sqlite when `DEBUG=True` and unset | local `db.sqlite3` |
| `CORS_ALLOWED_ORIGINS` | comma-separated frontend origins allowed to call the API; **required in production** | `http://localhost:3000,http://127.0.0.1:3000` |
| `NUM_PROXIES`   | trusted reverse proxies in front of Django; **required in production, `1` on Railway/Render**, or every client shares the proxy's IP for rate limits | unset |
| `SECURE_HSTS_SECONDS` | HSTS max-age in production. Raise to `31536000` once the API domain is settled | `3600` |
| `ENQUIRY_THROTTLE_RATE` | admissions form limit per client       | `5/hour`                  |
| `LOGIN_THROTTLE_RATE` | portal sign-in attempts per client IP. Loose: a computer lab shares one IP | `60/minute` |
| `LOGIN_ACCOUNT_THROTTLE_RATE` | sign-in attempts per account, from any IP | `5/minute` |
| `PASSWORD_CHANGE_THROTTLE_RATE` | own-password changes per signed-in user | `5/minute` |
| `WEB_CONCURRENCY` | gunicorn worker processes in the Docker image; size to the plan's vCPUs | `3` |
| `DB_STATEMENT_TIMEOUT_MS` / `DB_LOCK_TIMEOUT_MS` | PostgreSQL limits on one query / one row-lock wait (`0` = off). They bound slow requests, which gunicorn's timeout does not under threads | `30000` / `10000` |
| `WEB_THREADS`   | threads per worker (`WEB_CONCURRENCY` x `WEB_THREADS` = requests at once = max database connections) | `4` |
| `LOG_LEVEL`     | log level for stdout (Railway/Render collect it) | `INFO` |
| `MEDIA_IMAGE_HOSTS` | comma-separated hosts admins may link images from (must match the frontend's `IMAGE_REMOTE_HOSTS`) | `res.cloudinary.com,lh3.googleusercontent.com` |

In production (`DEBUG` unset or false) the backend **refuses to start** if a
required variable is missing, empty, `*`, or (for `SECRET_KEY`) weak, and
names the variable in the error. Rate-limit counts live in a database table
(`django_cache`, created by `migrate`), so every worker shares them.

The per-account sign-in limit has a known trade-off (owner decision
2026-12-17): anyone who knows a username can keep that account locked by
sending 5 wrong passwords a minute. If that ever happens to the bursar or an
admin, raise `LOGIN_ACCOUNT_THROTTLE_RATE` briefly or block the source IP.
Django admin's sign-in (`/admin/login/`) shares both limits with the portal's.
Under simultaneous requests a limit can overshoot by up to the number of
requests served at once (DRF's throttle does not lock), so treat 5 as "about 5".

Sign-ins are CPU-heavy on purpose: each one spends about 1 s of CPU hashing the
password (Django's PBKDF2 default), even for unknown usernames. 40 students
signing in within the same second took ~11 s for the last one on an 8-core
machine; expect longer on a small plan. Threads keep other pages fast meanwhile
(~5 ms during a sign-in flood, against ~450 ms with sync workers).

Locally, put backend variables in `backend/.env` (git-ignored; copy
`backend/.env.example`). Set `DATABASE_URL` there to use PostgreSQL instead of
sqlite. Real environment variables always override the file.

Frontend env vars: `NEXT_PUBLIC_API_URL` (backend base URL),
`NEXT_PUBLIC_SITE_URL` (public site URL for canonical links, sitemap, and share
previews), and `IMAGE_REMOTE_HOSTS` (image hosts
next/image may load; default `res.cloudinary.com,lh3.googleusercontent.com`).
A Vercel **production** build stops, naming the variable, unless the first two are public `https://`
addresses with nothing after the domain (`frontend/src/lib/deployEnv.ts`). It recognises one by Vercel's own `VERCEL_ENV`, so keep
"Enable access to System Environment Variables" ticked (project > Environment Variables).

### Security headers and image links

Every page sends a Content-Security-Policy (`frontend/src/lib/csp.ts`): what it may load, run and
talk to. Portal and sign-in pages get a strict one with a per-visit script code (`src/proxy.ts`);
public pages are cached, so theirs allows inline scripts. **Adding anything from another site (an
analytics script, a map or video from a new host, a second API) means adding it there**, or the
browser blocks it and logs "Content Security Policy" in its console.

Pictures must be uploads in the school's own Cloudinary account (`njy6wgkg`) or Google Photos
shared-album links. Moving to another account means changing both copies of the rule together:
`IMAGE_PATH_PREFIXES` in `frontend/src/lib/mediaHosts.ts` and `MEDIA_IMAGE_PATH_PREFIXES` in
`backend/config/settings.py` (a test compares them). A picture saved earlier from another account
stops showing, and that item can't be edited in Django admin until its link is replaced.

**Once, in the Cloudinary console (Settings › Security): restrict "Fetched URL" media.** Cloudinary
can otherwise be asked to load any website's picture through the school's account, using its quota.
The API refuses to save such links, but only that setting stops strangers building them.

Never commit secrets or real student data. Set production values in the
Vercel and Railway dashboards.

## The superuser

The superuser is the school's master account. It uses the normal portal at `/login` (as an
administrator) and Django admin at `<API address>/admin/`, with the same username and password.
Only a superuser can create a bursar, reset a bursar's password, switch a bursar back on, or
change an account that can open Django admin.

Create one from `backend/` with the venv active (it asks for a username, an optional email and a password):

```bash
python manage.py createsuperuser
python manage.py changepassword <username>   # if the password is forgotten
```

Keep it for account management and use an ordinary admin account day to day. Accounts created,
edited or reset in the portal are recorded with who did it and when: Django admin, open the
user, then **History**.

## Deploy

CI (`.github/workflows/ci.yml`) runs on every PR and push to `main`: frontend
typecheck/lint/test/build, backend pytest on PostgreSQL + migrations check +
`bin/check-deploy`, and a Docker image job that starts the image with
production settings and runs `backend/bin/smoke-container`. Make the three
jobs required checks on `main` (GitHub › Settings › Branches), since both
platforms deploy from `main`.

- **Frontend:** pushing to `main` auto-deploys via Vercel.
- **Backend:** Railway builds `backend/Dockerfile` (service root directory
  `backend`). Set the production variables above in the Railway dashboard,
  and the healthcheck path to `/api/health/`. On start the container runs
  `migrate`, then the `fee_records_report --check` finance gate, then
  gunicorn (`backend/docker-entrypoint.sh`). If either step fails the
  container exits, the healthcheck never passes, and the previous deployment
  stays live. A migration that already applied stays applied: **take a
  database backup before deploying a migration** ([`docs/backups.md`](./docs/backups.md)).
- **Once, after the first deploy: check `NUM_PROXIES`.** From one network
  (e.g. a phone hotspot) send 60 wrong sign-ins, then sign in once from
  another network (the school Wi-Fi) within the same minute:
  `for i in $(seq 60); do curl -s -o /dev/null -w '%{http_code} ' -H 'Content-Type: application/json' -d "{\"username\":\"nobody$i\",\"password\":\"x\"}" https://<api-domain>/api/auth/token/; done`.
  The second network must get `401`, not `429`. A `429` means every client
  looks like the platform proxy and the whole school shares one limit: fix
  `NUM_PROXIES`.
- **Railway: turn on "Wait for CI"** in the service settings. A push to `main`
  then waits for this repo's GitHub Actions workflows and is skipped if one
  fails (docs.railway.com/guides/github-autodeploys). The option only appears
  because `ci.yml` runs on `push` to `main`; keep that trigger, and keep runs
  on `main` uncancelled (a cancelled run blocks the deploy). Required checks
  guard merges; this guards the deploy itself.
- **Locally with Docker:** `docker compose up --build` runs the same image
  against its own Postgres at http://localhost:8000.
- **Uptime monitor:** point it at `/api/ready/`, which answers 503 when the database is down. Keep
  Railway's own healthcheck on `/api/health/`: restarting the app does not fix a database outage.
- After every deploy, `GET /api/health/` and `GET /api/ready/` must return 200 and the production
  homepage must return 200 and contain "Your future is here".
