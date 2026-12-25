# Agape Education Center

Public website and role-based portals for **Agape Education Center**, a school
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

The system Python lacks `ensurepip`, so pip is bootstrapped into the venv:

```bash
cd backend
python3 -m venv --without-pip .venv
curl -sS https://bootstrap.pypa.io/get-pip.py | .venv/bin/python
.venv/bin/pip install -r requirements.txt
.venv/bin/python manage.py migrate
.venv/bin/python manage.py runserver   # http://localhost:8000
.venv/bin/pytest                       # tests
.venv/bin/python manage.py seed_demo_content  # optional: "[Sample]" news/events for local dev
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
| `SECRET_KEY`    | Django secret key                          | insecure dev key          |
| `DEBUG`         | `True`/`False`                             | `True`                    |
| `ALLOWED_HOSTS` | comma-separated hosts                      | `localhost,127.0.0.1`     |
| `DATABASE_URL`  | Postgres URL (psycopg); sqlite if unset    | local `db.sqlite3`        |
| `CORS_ALLOWED_ORIGINS` | comma-separated frontend origins allowed to call the API | `http://localhost:3000,http://127.0.0.1:3000` |
| `NUM_PROXIES`   | trusted reverse proxies in front of Django — **set to `1` on Railway/Render** so per-IP rate limits can't be spoofed | unset |
| `ENQUIRY_THROTTLE_RATE` | admissions form limit per client       | `5/hour`                  |
| `LOGIN_THROTTLE_RATE` | portal sign-in attempts per client IP   | `10/minute`               |
| `MEDIA_IMAGE_HOSTS` | comma-separated hosts admins may link images from (must match the frontend's `IMAGE_REMOTE_HOSTS`) | `res.cloudinary.com,lh3.googleusercontent.com` |

Locally, put backend variables in `backend/.env` (git-ignored; copy
`backend/.env.example`). Set `DATABASE_URL` there to use PostgreSQL instead of
sqlite. Real environment variables always override the file.

Frontend env vars: `NEXT_PUBLIC_API_URL` (backend base URL),
`NEXT_PUBLIC_SITE_URL` (public site URL for canonical links, sitemap, and share
previews — **set in production**), and `IMAGE_REMOTE_HOSTS` (image hosts
next/image may load; default `res.cloudinary.com,lh3.googleusercontent.com`).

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

- **Frontend:** pushing to `main` auto-deploys via Vercel.
- **Backend:** pushing to `main` auto-deploys via Railway; run
  `python manage.py migrate` against the production database as part of deploy.
- After every deploy, `GET /api/health/` must return 200 and the production
  homepage must return 200 and contain "Your future is here".
