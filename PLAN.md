# PLAN.md — Agape Education Center build checklist

One item per loop iteration, top to bottom. Each item must end fully verified
per CLAUDE.md before being checked off.

## Phase 1 — Foundations

- [x] Scaffold monorepo: `frontend/` (create-next-app, TS, Tailwind, App Router)
      and `backend/` (Django project + DRF + psycopg + pytest), shared README
      — frontend typecheck/lint/test/build green; backend pytest/migrations/deploy-check green
- [x] Backend: `/api/health/` endpoint + custom User model with role field
      (student/staff/admin) + JWT auth endpoints, with tests
      — accounts.User (AUTH_USER_MODEL) + JWT (simplejwt, role in claims); 9 tests green
- [x] Frontend: design tokens in tailwind.config.ts, next/font setup, base
      layout with header/nav/footer (motto in footer), responsive at 375/768/1280
      — tokens via Tailwind v4 @config; Fraunces + Nunito Sans; SiteHeader/SiteFooter + src/content/site.ts; 6 tests green
- [x] Frontend: `src/lib/api.ts` client with auth token handling + one test
      — JWT login/logout/me/health, bearer header, single-flight refresh-and-retry on 401; 6 tests

## Phase 2 — Public website

- [x] Home page: animated hero with motto "Your future is here", intro to the
      three sections (Kindergarten / Primary / Junior Secondary), CTA to Admissions
      — framer-motion 14.9.1 (pinned); Hero/SectionsIntro/AdmissionsCta/Reveal; reduced-motion + SSR-markup tests
- [x] Photo/video slider component (framer-motion, swipe on mobile, lazy media,
      reduced-motion variant) used on the Home page
      — MediaSlider + "Life at Agape" section; placeholder slides until real photos (src/content/slides.ts); 10 tests
- [x] About page + Academics section with subpages for Kindergarten, Primary,
      and Junior Secondary (content from `src/content/`)
      — DRAFT copy (CBC-based) in about.ts/academics.ts with visible Draft notice; static /academics/[section], unknown → 404; 11 tests
- [x] Admissions page with an enquiry form → backend endpoint + admin-visible
      list, with spam protection and tests
      — admissions.Enquiry (create-only API, Django admin list); honeypot + per-IP throttle; CORS via django-cors-headers; 25 backend + 6 frontend tests; browser E2E verified
- [x] News & Events: backend model + API, frontend listing and detail pages
      — news.Post (news/event, publish gate + scheduling, admin-managed); public read-only API; /news + /news/[slug] ISR 60s with empty/unavailable states; seed_demo_content; TZ Africa/Nairobi; 13 backend + 7 frontend tests
- [x] Gallery: backend media model with admin approval flag; frontend photo
      grid + video section; unapproved media must never render publicly (test this)
      — gallery.MediaItem by hosted URL (photos from MEDIA_IMAGE_HOSTS, YouTube no-cookie or https video), unapproved by default, admin approve/unapprove actions record approver; public API approved-only; /gallery ISR 60s; 17 backend + 4 frontend tests
- [x] Contact page with map, phone, email; global SEO metadata + Open Graph
      images for all public pages
      — DRAFT contact.ts (hours, map query) + Google Maps lazy embed; pageMetadata helper (canonical, OG/Twitter incl. image) on every public page; generated OG card from brand tokens; robots (portals disallowed) + sitemap; NEXT_PUBLIC_SITE_URL; 23 new frontend tests

## Phase 3 — Portals

- [x] Login page + role-based routing: students → /portal/student,
      staff → /portal/staff, admin → /portal/admin; logged-out users redirected
      — /login (admission no./staff ID, office-reset message), PortalShell client guard (signed-out → /login?next=, wrong role → own portal, expired → re-login), placeholder dashboards; login throttle 10/min; superusers default to admin (+ data migration); 4 backend + 21 frontend tests; CDP browser E2E 10/10
- [x] Backend: Class, Subject, Term, Result, Announcement, Timetable models,
      migrations, and role-scoped API endpoints with object-level permission tests
      (student A must get 403/404 on student B's results)
      — school app (+ StudentProfile, TeachingAssignment, FeeRecord); score 0–100 → CBC level (4-level / JSS 8-level, school/grading.py); results hidden until term published; /api/school/* querysets scoped per role (404 outside scope); 60 tests, mutation-checked
- [x] Student portal: dashboard with own profile, results by term, timetable,
      announcements, fee status
      — /portal/student overview cards + results (term picker, averages, CBC badges), timetable (week, today highlighted), announcements, fees (KES); loading/error/empty states; seed_demo_school (DEBUG-only); 12 frontend + 2 backend tests; CDP browser E2E 7/7
- [x] Staff portal: assigned classes, results entry/edit for own classes only,
      class announcements
      — overview (classes + subjects, my lessons today, latest notices); mark sheet per class/subject/term via atomic POST /results/sheet/ (create/update/clear, row errors); staff locked out of published terms (2 older tests moved to the unpublished term); announcements compose/edit/delete own; 14 backend + 14 frontend tests, mutation-checked; CDP E2E 11/11
- [x] Admin portal: manage users, classes, terms; approve gallery media;
      global announcements; edit admissions enquiries status
      — adminapi app (/api/admin/*, admin-only): users (create w/ one-time generated password, class placement, deactivate, reset), classes + teaching assignments, terms (current/publish), media approve/hide/delete, enquiry status, overview counts; 7 portal pages; subjects/timetable/fees stay in Django admin; useApi keeps data on refresh; 57 backend + 15 frontend tests, mutation-checked; CDP E2E 16/16

## Phase 4 — Polish

- [x] Loading, empty, and error states for every portal page; friendly 404/500
      — not-found/error/global-error pages (Next 16 unstable_retry, digest shown, no raw message); portal errors classified (session ended → sign-in link back, forbidden, offline, server) + shared actionError for every action, mark sheet keeps scores on session expiry; API JSON 404/500 when DEBUG=False; news detail moved off ISR (failed first ISR render gave a bare 500) — verified on a prod build; 4 backend + 19 frontend tests
- [x] Accessibility pass: keyboard nav, focus states, contrast, alt text,
      reduced-motion honored everywhere
      — real-browser axe sweep (WCAG 2.2 AA) of all 26 public + portal pages at 375/1280: 0 violations; fixed: focus ring was not rendering at all → two-colour ring (dark outline + light halo, >=3:1 on any bg), skip link, Escape closes mobile menu; found + fixed pre-hydration GET leaking password/family details into URLs (forms now POST); permanent axe tests in npm test (axe-core 4.12.1), mutation-checked; CDP keyboard E2E 12/12
- [x] Performance pass: next/image everywhere, route-level code splitting,
      Lighthouse ≥ 90 on Home for performance and accessibility
      — hero motto visible at first paint (was opacity 0 until JS: real LCP 1535→285ms), framer-motion via LazyMotion (features load after paint), hero glows as compositor CSS animation (reduced-motion stop); all images already next/image with sizes; portal code not in Home JS. Lighthouse mobile, 7 interleaved pairs vs main: Perf median 84→90 (B won 6/7), A11y 100, CLS 0. Margin is zero; re-check on production.
      UPDATE 2026-12-01 (owner decision): the hero background video (all devices) makes the video's first
      frame the Lighthouse LCP by design, so Home measures ~82 on mobile with hero videos approved (93 without).
      Budget for Home relaxed accordingly; the motto itself still paints at ~0.2s and no video loads before `load`

## Phase 5 — Finance (school fees + expenditure)

Design: `docs/finance.md`. Owner decisions 2026-12-02: new `bursar` role runs finance,
admin gets read-only reports, staff get nothing; payments entered by hand (cash / bank /
M-Pesa code / cheque) with numbered receipts; no parent role yet.

- [x] Bursar role: `User.Role.BURSAR`, `BURSAR` in `school/permissions.py`, portal routing
      to `/portal/bursar` (shell page), admin can create bursar users; tests: bursar gets 403
      on results, users and gallery-admin endpoints
      — owner decisions: bursar edits own email/phone like staff; sees school-wide announcements read-only. Sweep test walks every /api/ route x method and demands 403 outside an explicit bursar allowlist (new finance routes must be allowlisted on purpose), mutation-checked; portal (home, announcements, profile), admin can create bursars with staff no./phone, StaffProfile + Django admin accept bursars; fixed latent "anything not staff renders as student" fallbacks in 3 components; root conftest clears throttle cache (order-dependent 429s). Cold attacker critic: PASS, its 2 low findings fixed with regression tests. 338 backend + 352 frontend tests; CDP check at 375/768/1280, 0 console errors
- [x] `backend/finance/` app: FeeItem, FeeStructure (+ copy-from-previous-term), Invoice +
      InvoiceLine, DocumentSequence; bursar API with idempotent "generate invoices for term";
      tests: idempotency, gapless invoice numbers, permission matrix
      — owner decisions: fees per grade per term; optional items are a per-student opt-in (StudentFeeOption); a grade's fee table locks once invoiced (corrections = adjustment lines, void all to unlock). Tournament of 2 isolated builders vs frozen rubric (/tmp/finance-invoices/critique/rubric.md): model-level variant won (rules on models/querysets, so admin/shell/item 3 can't bypass them); round 1 fixes + grafts, round 2 critic PASS (8/8 MUSTs, 32/36 mutants killed), its 2 low findings fixed. Invoice numbers INV-<term year>-NNNNN, school order, gapless incl. rollback; concurrency test run on PostgreSQL. 430 backend tests (sqlite) + 121 finance/bursar tests on PostgreSQL
- [x] Payments + receipts + void + student statements; data migration from `FeeRecord`
      (balances identical before/after); `/api/fees/` served from finance with unchanged
      response shape; object-level tests (student A cannot read B's invoice/receipt by ID);
      duplicate M-Pesa/bank reference rejected
      — owner decisions 2026-12-03/04: oldest debt first (derived), overpay = credit, refs required for mpesa/bank/cheque, mpesa+bank one normalised namespace, guarded sibling split, FeeRecord migration keeps the money (fee_records_report --check is a deploy gate). 1 builder + cold critic (rubric /tmp/finance-payments/critique/rubric.md): round 1 FAIL (void-reason leak, lost payments on clash, idempotency), round 2 FAIL (long ref 500, mpesa/bank double credit), round 3 PASS; its LOW defect G (normalisation not idempotent) fixed. 632 backend tests on PostgreSQL, 0 skipped; 443 frontend tests. Open LOW: no amount cap, credit-only student awaiting a class sees empty Fees page.
- [x] Expenses + categories + voucher numbers + void (receipt as cloud-storage URL); tests
      — owner decisions 2026-12-04: PV-<year>-NNNNN; bursar manages categories (deactivate, never delete once used; 6 seeded); receipt URL optional, missing ones counted in expenses/summary/; descriptions keep line breaks. 1 builder + cold critic (rubric /tmp/finance-expenses/critique/rubric.md): round 1 FAIL (NFKC length 500, receipt host bypass via `\@` in shared validator, invisible-char duplicate categories), round 2 PASS; its L1 (payee filter dropped) fixed. 862 backend tests on PostgreSQL, 0 skipped; 446 frontend tests
- [x] Report endpoints (term summary, defaulters, expenses by category, income vs
      expenditure by month) with `?format=csv`; tests assert exact Decimal totals
      — owner decisions 2026-12-06: periods day/week/month/term/year, breakdown one unit down, weeks Monday-Sunday, arrears = still owed on terms before the selected one, CSV + print. Built as two endpoints, `reports/cashbook/` and `reports/balances/` (`status=owing` is the defaulters list); opening balances never count as money in; every balance row equals the student's statement. Browser check found two bugs no API test could: DRF answers `format=csv` with 406 when Accept lists only JSON, and a cross-origin page can't read Content-Disposition without `CORS_EXPOSE_HEADERS` (both fixed, both tested). 1 builder + cold critic (rubric frozen before building): round 1 FAIL (NUL in search 500 on PostgreSQL, student link showed only this month, unknown term in URL a dead end), round 2 PASS (session resumed 2026-12-07 after /tmp loss; rubric recovered from the transcript); its LOWs 1-3 fixed (control chars in a hand-made `?q=` broke CSV, server/screen word split differed on U+FEFF/U+0085, week dates accepted). 929 backend tests on PostgreSQL; 625 frontend tests; browser check at 375/768/1280, prints on A4.
- [x] Bursar UI: reports; admin read-only Finance page
      — on owner request 2026-12-06, ahead of the expenses screens. Bursar `/portal/bursar/reports` (+ `/balances`), admin `/portal/admin/finance` (+ `/balances`). Filters in the URL, CSV holds the rows on screen, prints on A4.
- [x] Bursar UI: fee setup + invoice generation
      — built ahead of the payments/expenses/report backend items on owner request (2026-12-03). Owner decisions: one fee grid per term (items x grades, per-grade cards on phones), optional items ticked class by class (saves per tick). New API: `GET /api/finance/students/` (name, admission no., class only), `fee-options?school_class=`, `GET /api/finance/setup-status/?term=` (counts for the setup steps, incl. grades with students and students still to bill). Pages: fee items, term fees, optional items, generate (readiness check + full skip report), invoice list (filters in URL), invoice detail (adjust, void, print). Tournament of 2 isolated builders vs frozen rubric (/tmp/bursar-fee-screens/critique/rubric.md): guided variant won; round 1 FAIL (locked cells as inputs), round 2 critic PASS; its follow-ups fixed (partial setup no longer shows "Done", locked grades folded last on phones, junk URL filters, save capped at 6 requests). 448 backend + 440 frontend tests; browser check at 375/768/1280, no overflow
- [x] Bursar UI: record payments, printable receipt page; student portal "My receipts"
      — built ahead of the report endpoints on owner request (2026-12-06). Owner decisions: search the student first (balance + owing terms before the amount), save opens the receipt with Print (no auto-print), sibling split in the UI. Pages: payments/new, payments (URL filters, cash-up totals per method), payments/[id] (receipt, print, void), student receipts + receipt. Amount in words, one Idempotency-Key per form (kept on lost answers, renewed on 409), credit preview, server errors under their field. Backend: student search matches every word ("First Last"); **CORS now allows Idempotency-Key** (the browser blocked every payment/expense POST cross-origin; found by the browser check, test_cors.py). 1 builder + cold critic (rubric frozen before building): round 1 FAIL (search labels hid adm no./class, list search not in URL), round 2 PASS; its LOWs fixed but one. 866 backend tests on PostgreSQL; 531 frontend tests; browser check at 375/768/1280, receipt prints on one A4 page
- [x] Bursar UI: expenses
      — owner decisions (2026-12-07): receipt = optional pasted cloud-storage link (no upload), save opens the printable payment voucher with Print and prepared/approved/received-by signature lines (no auto-print), categories on their own page. Pages: expenses/new (client checks mirror the server, amount in words, payments' Idempotency-Key lifecycle), expenses/[id] (voucher, one A4 page, void in place, no edit/delete), expenses (every filter in the URL, totals from expenses/summary, one-click missing-receipts chase view, cards on phones), expenses/categories (usage count, delete only while unused). Sidebar "Money out" + 3 dashboard tiles. Shared, not copied: `FinanceDocument`/`AmountPanel` (receipt + voucher), `referenceProblem`/`classifyRecordError`, `VoidPanel`. No backend change. 866 backend tests on PostgreSQL; 720 frontend tests (137 new for expenses); critic round 1 FAIL (filters dead after a hard load with a query: Next `router.replace` no-op, fixed with `replaceSearch` for expenses, payments and invoices; long/voided vouchers spilled to a 2nd page). Round 2 verified on a production build against the real scratch API: filters change URL and rows after a hard load on all three lists; open/voided vouchers up to 500 chars/12 lines and open/voided receipts each print to one A4 page (Chrome print-to-PDF); no overflow, no console errors at 375/768/1280. Then: voucher description sized to the room left (`lib/voucherPrint.ts`, 14/12/11px, up to 48 columns, never cut; one A4 page up to 333 lines and every field at its max), payee/payment search boxes follow the URL (`useUrlText`, Clear filters empties them for good). Also: back link keeps the list filters, phone "Filters (N on)" disclosure; amount in words kept as "... and Cents Fifty Only" (the cheque form that cannot be misread)
- [ ] Bursar UI: dashboard term KPIs; demo finance data in `seed_demo_school`
      (reports and the admin Finance page are done, see above)
- [ ] Drop `FeeRecord` model, admin and serializer once nothing reads it

Later (not scheduled): M-Pesa Daraja C2B auto-import + reconciliation, parent role,
SMS/email fee reminders, per-category budgets.

## Phase 5b — Redesign (owner decision 2026-12-30: photo-led desktop, app-style phones)

- [x] Public website: split photo headers, light header bar, phone tab bar and full-screen menu, justified gallery
      — page photos are frames of the school's own published clips (`frontend/src/content/photos.ts`); if a clip is taken down, remove its stills there too.
- [ ] Portals: desktop layout and app-style phone layout (no website footer), separate PR

## Phase 6 — Deploy

- [x] Deploy readiness: fail-closed production settings, Docker image + compose, per-account
      sign-in limits, CI on every PR; overlapping payment retries replay the receipt
      — owner decisions 2026-12-17: 5/minute per account + 60/minute per IP, HSTS starts at 1 hour. Checks re-run 2026-12-25.

Security, before launch (audit 2026-12-25), one PR each, in this order:

- [x] Portal admins cannot reset, edit or deactivate superusers; bursar password resets are
      superuser-only; every reset is logged
      — owner decision 2026-12-25: creating a bursar and resetting its password are superuser-only; admins may still deactivate one. Rules in `backend/adminapi/account_rules.py`; changes recorded in Django admin history. PR #32.
- [x] Upgrade Next, Django, DRF and PyJWT past their published advisories
      — 2026-12-25: Next 16.5.3, Django 5.2.20 (LTS line), DRF 3.18.3, PyJWT 2.15.1. DRF 3.18 changed row errors from a list to an object keyed by position; the API and both marks screens follow it (screens also read the old list). Developer-only npm tools still have open advisories.
- [x] Frontend security headers + CSP; Cloudinary image allowlist limited to the school's account
      — merged 2026-12-26, PR #35. Policy in `frontend/src/lib/csp.ts`.
- [ ] Sessions: httpOnly cookies, refresh rotation, server-side sign-out (needs the production domains)
- [ ] 2FA for admin, bursar and superuser (portal and Django admin)
- [x] Readiness URL that checks the database (`/api/ready/`, 503 when it is down); a Vercel production
      build stops when its public addresses are missing; sample news refuses to run in production;
      backup and restore guide (`docs/backups.md`)
- [ ] Error alerts without personal data

Speed and correctness:

- [x] Smaller home hero video (8.3 MB today, phones included)
      — 2026-12-30: 0.3 MB; Cloudinary cuts the same clip to its lakeside scene (`frontend/src/content/home.ts`).
- [ ] Issue invoices without ~36 queries per student
- [ ] Admin Users list pages past 500 rows instead of cutting silently

Go live:

- [ ] Deploy backend to Railway with production Postgres, env vars, DEBUG=False,
      migrations run; `/api/health/` returns 200 in production
- [ ] Deploy frontend to Vercel with production env vars pointing at the API;
      production homepage returns 200 and contains "Your future is here"
- [ ] `main` accepts only green pull requests (the `house_keep` ruleset targets no branch today);
      Railway "Wait for CI" on
- [ ] The school confirms the draft copy: About, Academics, Admissions, Contact (`draft: true` in
      `frontend/src/content/`), and its phone and address in `site.ts`
- [ ] Privacy page (the site collects children's details)
- [ ] Backups on and one restore proven (`docs/backups.md`, "Before launch, once")
- [ ] End-to-end smoke test against production: login as a test student and staff member
      created by hand in the admin portal (`seed_demo_school` refuses to run in production), load each portal dashboard, then document the URLs in README
