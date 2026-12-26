/**
 * The ONLY place the frontend talks to the backend API.
 * Components import functions from here — never call fetch directly.
 */

export const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/+$/, "");

export type Role = "student" | "staff" | "admin" | "bursar";

export type User = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  /** Set on your own account from /api/auth/me/. Only superusers may create bursars. */
  is_superuser?: boolean;
};

export type Tokens = { access: string; refresh: string };

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly data: unknown,
  ) {
    super(`API request failed with status ${status}`);
    this.name = "ApiError";
  }
}

// --- Token storage -----------------------------------------------------------

const ACCESS_KEY = "agape.access";
const REFRESH_KEY = "agape.refresh";

/** Fired on window whenever this tab signs in or out (other tabs get the "storage" event). */
export const AUTH_EVENT = "agape:auth";
function announceAuthChange() {
  window.dispatchEvent(new Event(AUTH_EVENT));
}

/** Browser-only token store; safe to call during SSR (returns null / no-ops). */
export const tokenStore = {
  get(): Tokens | null {
    try {
      if (typeof window === "undefined") return null;
      const access = window.localStorage.getItem(ACCESS_KEY);
      const refresh = window.localStorage.getItem(REFRESH_KEY);
      return access && refresh ? { access, refresh } : null;
    } catch {
      return null;
    }
  },
  set(tokens: Tokens): void {
    try {
      if (typeof window === "undefined") return;
      window.localStorage.setItem(ACCESS_KEY, tokens.access);
      window.localStorage.setItem(REFRESH_KEY, tokens.refresh);
    } catch {
      // Storage unavailable (private mode, blocked) — session won't persist.
    }
    if (typeof window !== "undefined") announceAuthChange();
  },
  clear(): void {
    try {
      if (typeof window === "undefined") return;
      window.localStorage.removeItem(ACCESS_KEY);
      window.localStorage.removeItem(REFRESH_KEY);
    } catch {
      // ignore
    }
    if (typeof window !== "undefined") announceAuthChange();
  },
};

// --- Core request ------------------------------------------------------------

type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  /** Attach the access token and refresh it on 401. Default: true. */
  auth?: boolean;
  /**
   * Server-side only: cache the response in Next's data cache for this many
   * seconds (incremental static regeneration). Use only for public data.
   */
  revalidate?: number;
  /** Extra request headers, e.g. Idempotency-Key. Cannot override Accept, Content-Type or Authorization. */
  headers?: Record<string, string>;
  /** Accept header. Default JSON; downloads ask for their file type (DRF answers 406 otherwise). */
  accept?: string;
};

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function send(path: string, { method = "GET", body, revalidate, headers: extra, accept }: RequestOptions, accessToken?: string) {
  const headers: Record<string, string> = { ...extra, Accept: accept ?? "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (accessToken) headers.Authorization = `Bearer ${accessToken}`;
  return fetch(`${API_BASE_URL}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    ...(revalidate === undefined ? {} : { next: { revalidate } }),
  });
}

// Share one in-flight refresh between concurrent 401s.
let refreshing: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const tokens = tokenStore.get();
  if (!tokens) return null;
  refreshing ??= (async () => {
    try {
      const res = await send("/api/auth/token/refresh/", { method: "POST", body: { refresh: tokens.refresh } });
      if (!res.ok) {
        tokenStore.clear();
        return null;
      }
      const data = (await parseBody(res)) as { access: string; refresh?: string };
      // simplejwt only returns a new refresh token when rotation is enabled.
      tokenStore.set({ access: data.access, refresh: data.refresh ?? tokens.refresh });
      return data.access;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const useAuth = options.auth ?? true;
  let res = await send(path, options, useAuth ? tokenStore.get()?.access : undefined);

  if (res.status === 401 && useAuth && tokenStore.get()) {
    const newAccess = await refreshAccessToken();
    if (newAccess) res = await send(path, options, newAccess);
  }

  const data = await parseBody(res);
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** A file the API sent (CSV reports), with the name from its Content-Disposition header. */
export type DownloadedFile = { blob: Blob; filename: string };

const FILENAME = /filename="?([^";]+)"?/i;

/**
 * Fetches a file with the signed-in user's token (a plain link can't send it), refreshing the
 * token on a 401 like apiFetch. Errors come back as JSON, so they throw the same ApiError.
 */
export async function apiDownload(path: string, fallbackName: string, accept = "text/csv, application/json"): Promise<DownloadedFile> {
  let res = await send(path, { accept }, tokenStore.get()?.access);
  if (res.status === 401 && tokenStore.get()) {
    const newAccess = await refreshAccessToken();
    if (newAccess) res = await send(path, { accept }, newAccess);
  }
  if (!res.ok) throw new ApiError(res.status, await parseBody(res));
  const name = FILENAME.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? fallbackName;
  return { blob: await res.blob(), filename: name };
}

// --- Endpoints ---------------------------------------------------------------

export function getHealth() {
  return apiFetch<{ status: string }>("/api/health/", { auth: false });
}

/** Logs in, stores the tokens, and returns the user's role for routing. */
export async function login(username: string, password: string): Promise<Role> {
  const data = await apiFetch<Tokens & { role: Role }>("/api/auth/token/", {
    method: "POST",
    body: { username, password },
    auth: false,
  });
  tokenStore.set({ access: data.access, refresh: data.refresh });
  return data.role;
}

export function logout(): void {
  tokenStore.clear();
}

export function isLoggedIn(): boolean {
  return tokenStore.get() !== null;
}

export function getMe() {
  return apiFetch<User>("/api/auth/me/");
}

// --- Admissions --------------------------------------------------------------

export type EnquiryInput = {
  parent_name: string;
  phone: string;
  email: string;
  child_first_name: string;
  grade: string;
  start_term: string;
  message: string;
  /** Honeypot — must stay empty; filled only by bots. */
  website: string;
};

/** Field-level errors from DRF, e.g. { phone: ["Enter a valid phone number…"] }. */
export type FieldErrors = Partial<Record<keyof EnquiryInput, string[]>>;

export function submitEnquiry(data: EnquiryInput) {
  return apiFetch<{ ok: true }>("/api/admissions/enquiries/", { method: "POST", body: data, auth: false });
}

// --- News & events -----------------------------------------------------------

/** How long public pages may serve cached news/gallery data, in seconds. */
export const PUBLIC_REVALIDATE_SECONDS = 60;

export type PostKind = "news" | "event";

export type PostSummary = {
  slug: string;
  kind: PostKind;
  title: string;
  summary: string;
  cover_image_url: string;
  cover_image_alt: string;
  /** ISO datetimes; null unless the post is an event. */
  event_start: string | null;
  event_end: string | null;
  event_location: string;
  published_at: string;
};

export type Post = PostSummary & {
  /** Plain text; paragraphs separated by blank lines. */
  body: string;
  updated_at: string;
};

/** Published news and events, newest first. */
export function getPosts(kind?: PostKind) {
  const query = kind ? `?kind=${kind}` : "";
  return apiFetch<PostSummary[]>(`/api/news/${query}`, { auth: false, revalidate: PUBLIC_REVALIDATE_SECONDS });
}

/** One published post, or null if it doesn't exist or isn't published. */
export async function getPost(slug: string): Promise<Post | null> {
  try {
    return await apiFetch<Post>(`/api/news/${encodeURIComponent(slug)}/`, {
      auth: false,
      revalidate: PUBLIC_REVALIDATE_SECONDS,
    });
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) return null;
    throw err;
  }
}

// --- Gallery -----------------------------------------------------------------

export type GalleryItem = {
  id: number;
  kind: "photo" | "video";
  title: string;
  caption: string;
  alt_text: string;
  /** Hosted media URL (cloud storage or YouTube). */
  url: string;
  poster_url: string;
  width: number | null;
  height: number | null;
  /** Set for YouTube videos; rendered as a privacy-enhanced embed. */
  youtube_id: string | null;
};

/** Admin-approved gallery media only (the API never returns anything else). */
export function getGallery(kind?: GalleryItem["kind"]) {
  const path = kind ? `/api/gallery/?kind=${kind}` : "/api/gallery/";
  return apiFetch<GalleryItem[]>(path, { auth: false, revalidate: PUBLIC_REVALIDATE_SECONDS });
}

/** An approved gallery video an admin chose to play, muted, behind the home hero. */
export type HeroVideo = {
  id: number;
  /** Direct video file (mp4/webm), never YouTube. */
  url: string;
  /** Optional still shown while the video loads. */
  poster_url: string;
  /** What the clip shows (the video is decorative, but kept for context). */
  alt_text: string;
};

/** Approved hero videos in the admin's order (at most 6). Empty when none are chosen. */
export function getHeroVideos() {
  return apiFetch<HeroVideo[]>("/api/gallery/hero/", { auth: false, revalidate: PUBLIC_REVALIDATE_SECONDS });
}

// --- School records (portals; always authenticated) ----------------------------

export type SchoolClassInfo = {
  id: number;
  name: string;
  grade: string;
  grade_label: string;
  section: string;
  year: number;
};

export type StudentDetails = {
  /** ISO date or null if the office hasn't recorded it. */
  date_of_birth: string | null;
  guardian_name: string;
  guardian_phone: string;
};

export type StaffDetails = { staff_number: string; phone: string };

export type AdminDetails = { phone: string };

export type SchoolProfile = {
  id: number;
  username: string;
  name: string;
  role: Role;
  first_name?: string;
  last_name?: string;
  email?: string;
  date_joined?: string;
  last_login?: string | null;
  /** Students only; null if not yet placed in a class. */
  school_class?: (SchoolClassInfo & { class_teacher_name?: string | null }) | null;
  /** Staff only: the class + subject pairs they teach. */
  assignments?: TeachingAssignment[];
  /** Staff only: classes they are class teacher of. */
  class_teacher_of?: { id: number; name: string }[];
  /** Office details. Students: read-only. Staff, admins and the bursar may change their own phone (updateMyContact).
   *  The bursar's details have the same shape as staff details. */
  details?: StudentDetails | StaffDetails | AdminDetails;
};

export type TeachingAssignment = {
  id: number;
  school_class: number;
  class_name: string;
  subject: number;
  subject_name: string;
};

/** A class as staff see it (students are never shown to other students). */
export type StaffClass = SchoolClassInfo & {
  students: { id: number; username: string; name: string }[];
  my_subjects: { id: number; name: string; code: string }[];
};

export type Term = {
  id: number;
  year: number;
  name: string;
  label: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  results_published: boolean;
};

export type Result = {
  id: number;
  student: number;
  student_name: string;
  school_class: number;
  subject: number;
  subject_name: string;
  term: number;
  term_label: string;
  /** Decimal as a string, e.g. "81.00". */
  score: string;
  level: string;
  level_label: string;
  comment: string;
  updated_at: string;
};

export type Announcement = {
  id: number;
  title: string;
  body: string;
  school_class: number | null;
  class_name: string | null;
  author_name: string | null;
  /** True if the signed-in user wrote it (and may edit it). */
  is_mine: boolean;
  published_at: string;
  updated_at: string;
};

export type TimetableEntry = {
  id: number;
  school_class: number;
  class_name: string;
  subject: number;
  subject_name: string;
  teacher: number | null;
  teacher_name: string | null;
  /** 1 = Monday … 5 = Friday. */
  day: number;
  day_label: string;
  /** "HH:MM:SS" */
  start_time: string;
  end_time: string;
  room: string;
};

export type FeeRecord = {
  id: number;
  student: number;
  term: number;
  term_label: string;
  amount_due: string;
  amount_paid: string;
  balance: string;
  updated_at: string;
};

export function getSchoolProfile() {
  return apiFetch<SchoolProfile>("/api/school/me/");
}

/**
 * Staff and admins: change your own email and/or phone. Returns the updated profile.
 * Students get 403. On 400, field errors are under email / phone.
 */
export function updateMyContact(data: { email?: string; phone?: string }) {
  return apiFetch<SchoolProfile>("/api/school/me/", { method: "PATCH", body: data });
}

export function getTerms() {
  return apiFetch<Term[]>("/api/school/terms/");
}

/**
 * Results visible to the signed-in user: students get only their own for
 * published terms; staff only for the classes and subjects they teach.
 */
export function getResults(params: { term?: number; school_class?: number; subject?: number } = {}) {
  const query = new URLSearchParams(
    Object.entries(params).flatMap(([k, v]) => (v ? [[k, String(v)]] : [])),
  ).toString();
  return apiFetch<Result[]>(`/api/school/results/${query ? `?${query}` : ""}`);
}

export type SheetEntry = { student: number; score: number | null; comment: string };

/** Saves a class mark sheet all-or-nothing. A null score removes that result. */
export function saveResultSheet(sheet: { school_class: number; subject: number; term: number; entries: SheetEntry[] }) {
  return apiFetch<Result[]>("/api/school/results/sheet/", { method: "POST", body: sheet });
}

// Results table: students down the side, the caller's subjects across the top.
export type GridResult = {
  student: number;
  subject: number;
  /** Decimal as a string, e.g. "81.00". */
  score: string;
  level: string;
  level_label: string;
  comment: string;
};

export type ResultGrid = {
  school_class: { id: number; name: string; grade: string; section: string };
  term: Term;
  /** True when staff can no longer change this term (results published). */
  locked: boolean;
  subjects: Subject[];
  students: { id: number; username: string; name: string }[];
  results: GridResult[];
};

export type GridCell = { student: number; subject: number; score: number | null };

/** Staff: only classes they teach (404 otherwise). Term defaults to the current term. */
export function getResultGrid(schoolClass: number, term?: number) {
  const q = new URLSearchParams({ school_class: String(schoolClass), ...(term ? { term: String(term) } : {}) });
  return apiFetch<ResultGrid>(`/api/school/results/grid/?${q}`);
}

/**
 * Saves changed cells all-or-nothing and returns the fresh table. A null score
 * removes that result; an existing comment is kept. On 400, `data.cells` holds
 * per-cell errors keyed by position in `cells` (read them with rowMessages in lib/errors).
 */
export function saveResultGrid(grid: { school_class: number; term: number; cells: GridCell[] }) {
  return apiFetch<ResultGrid>("/api/school/results/grid/", { method: "POST", body: grid });
}

/**
 * Change your own password. The server signs out every other session and returns
 * fresh tokens for this one, which are stored so you stay signed in.
 * On 400, field errors are under current_password / new_password.
 */
export async function changePassword(data: { current_password: string; new_password: string }) {
  const res = await apiFetch<{ detail: string } & Tokens>("/api/auth/password/", { method: "POST", body: data });
  tokenStore.set({ access: res.access, refresh: res.refresh });
  return { detail: res.detail };
}

/** Phone format the backend accepts (school/models.py phone_validator), for input `pattern`. */
export const PHONE_PATTERN = "\\+?[0-9][0-9 ]{6,18}[0-9]";

/** Staff: the classes they teach or lead, with student lists. */
export function getClasses() {
  return apiFetch<StaffClass[]>("/api/school/classes/");
}

export function getClass(id: number) {
  return apiFetch<StaffClass>(`/api/school/classes/${id}/`);
}

export type AnnouncementInput = { title: string; body: string; school_class: number | null };

export function createAnnouncement(data: AnnouncementInput) {
  return apiFetch<Announcement>("/api/school/announcements/", { method: "POST", body: data });
}

export function updateAnnouncement(id: number, data: Partial<AnnouncementInput>) {
  return apiFetch<Announcement>(`/api/school/announcements/${id}/`, { method: "PATCH", body: data });
}

export function deleteAnnouncement(id: number) {
  return apiFetch<null>(`/api/school/announcements/${id}/`, { method: "DELETE" });
}

export function getAnnouncements() {
  return apiFetch<Announcement[]>("/api/school/announcements/");
}

export function getTimetable() {
  return apiFetch<TimetableEntry[]>("/api/school/timetable/");
}

export function getFees() {
  return apiFetch<FeeRecord[]>("/api/school/fees/");
}

// --- Admin portal (role=admin only; the backend refuses everyone else) -------

export type AdminOverview = {
  students: number;
  staff: number;
  classes: number;
  pending_media: number;
  new_enquiries: number;
  unplaced_students: number;
  current_term: Term | null;
};

export type AdminUser = {
  id: number;
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  is_active: boolean;
  school_class: number | null;
  class_name: string | null;
  last_login: string | null;
  date_joined: string;
  /** Students only (blank/null otherwise). */
  date_of_birth: string | null;
  guardian_name: string;
  guardian_phone: string;
  /** Staff only (blank otherwise). */
  staff_number: string;
  phone: string;
  /** What you may do to this account (the server enforces it; the screen just follows). */
  can_edit: boolean;
  can_reset_password: boolean;
};

export type AdminUserInput = {
  username: string;
  first_name: string;
  last_name: string;
  email: string;
  role: Role;
  school_class: number | null;
  date_of_birth?: string | null;
  guardian_name?: string;
  guardian_phone?: string;
  staff_number?: string;
  phone?: string;
};

export type AdminClass = {
  id: number;
  name: string;
  grade: string;
  grade_label: string;
  year: number;
  class_teacher: number | null;
  class_teacher_name: string | null;
  student_count: number;
};

export type AdminAssignment = {
  id: number;
  teacher: number;
  teacher_name: string;
  school_class: number;
  class_name: string;
  subject: number;
  subject_name: string;
};

export type Subject = { id: number; name: string; code: string };

export type AdminMedia = {
  id: number;
  kind: "photo" | "video";
  title: string;
  caption: string;
  alt_text: string;
  url: string;
  poster_url: string;
  youtube_id: string | null;
  is_approved: boolean;
  approved_by_name: string | null;
  approved_at: string | null;
  created_at: string;
};

export type EnquiryStatus = "new" | "contacted" | "closed";

export type AdminEnquiry = {
  id: number;
  parent_name: string;
  phone: string;
  email: string;
  child_first_name: string;
  grade: string;
  grade_label: string;
  start_term: string;
  message: string;
  status: EnquiryStatus;
  created_at: string;
};

const qs = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams(Object.entries(params).flatMap(([k, v]) => (v === undefined || v === "" ? [] : [[k, String(v)]])));
  const s = q.toString();
  return s ? `?${s}` : "";
};

export const adminApi = {
  overview: () => apiFetch<AdminOverview>("/api/admin/overview/"),

  users: (params: { role?: string; q?: string; school_class?: number } = {}) =>
    apiFetch<AdminUser[]>(`/api/admin/users/${qs(params)}`),
  /** Returns the new user plus a one-time password to hand over. */
  createUser: (data: AdminUserInput) =>
    apiFetch<AdminUser & { password: string }>("/api/admin/users/", { method: "POST", body: data }),
  updateUser: (id: number, data: Partial<Omit<AdminUserInput, "username" | "role">> & { is_active?: boolean }) =>
    apiFetch<AdminUser>(`/api/admin/users/${id}/`, { method: "PATCH", body: data }),
  resetPassword: (id: number) =>
    apiFetch<{ password: string }>(`/api/admin/users/${id}/reset-password/`, { method: "POST" }),

  classes: () => apiFetch<AdminClass[]>("/api/admin/classes/"),
  createClass: (data: { name: string; grade: string; year: number; class_teacher: number | null }) =>
    apiFetch<AdminClass>("/api/admin/classes/", { method: "POST", body: data }),
  updateClass: (id: number, data: Partial<{ name: string; grade: string; year: number; class_teacher: number | null }>) =>
    apiFetch<AdminClass>(`/api/admin/classes/${id}/`, { method: "PATCH", body: data }),
  deleteClass: (id: number) => apiFetch<null>(`/api/admin/classes/${id}/`, { method: "DELETE" }),

  assignments: (school_class?: number) => apiFetch<AdminAssignment[]>(`/api/admin/assignments/${qs({ school_class })}`),
  createAssignment: (data: { teacher: number; school_class: number; subject: number }) =>
    apiFetch<AdminAssignment>("/api/admin/assignments/", { method: "POST", body: data }),
  deleteAssignment: (id: number) => apiFetch<null>(`/api/admin/assignments/${id}/`, { method: "DELETE" }),
  subjects: () => apiFetch<Subject[]>("/api/school/subjects/"),

  terms: () => apiFetch<Term[]>("/api/admin/terms/"),
  createTerm: (data: { year: number; name: string; start_date: string; end_date: string; is_current: boolean }) =>
    apiFetch<Term>("/api/admin/terms/", { method: "POST", body: data }),
  updateTerm: (id: number, data: Partial<{ is_current: boolean; results_published: boolean }>) =>
    apiFetch<Term>(`/api/admin/terms/${id}/`, { method: "PATCH", body: data }),

  media: (status?: "pending" | "approved") => apiFetch<AdminMedia[]>(`/api/admin/media/${qs({ status })}`),
  setMediaApproved: (id: number, is_approved: boolean) =>
    apiFetch<AdminMedia>(`/api/admin/media/${id}/`, { method: "PATCH", body: { is_approved } }),
  deleteMedia: (id: number) => apiFetch<null>(`/api/admin/media/${id}/`, { method: "DELETE" }),

  enquiries: (status?: EnquiryStatus) => apiFetch<AdminEnquiry[]>(`/api/admin/enquiries/${qs({ status })}`),
  setEnquiryStatus: (id: number, status: EnquiryStatus) =>
    apiFetch<AdminEnquiry>(`/api/admin/enquiries/${id}/`, { method: "PATCH", body: { status } }),
};

// --- Finance (bursar: full access; admin: read-only) ----------------------------
// Money arrives from the API as decimal strings ("18500.00"). Never do float arithmetic
// on them; format them for display only.

export type Grade =
  | "pp1" | "pp2" | "grade-1" | "grade-2" | "grade-3" | "grade-4" | "grade-5"
  | "grade-6" | "grade-7" | "grade-8" | "grade-9";

export type FeeItem = {
  id: number;
  name: string;
  description: string;
  is_optional: boolean;
  is_active: boolean;
  sort_order: number;
  /** True once a fee row, opt-in or invoice line uses it: deactivate it then, don't delete. */
  in_use: boolean;
};
export type FeeItemInput = Pick<FeeItem, "name" | "is_optional"> &
  Partial<Pick<FeeItem, "description" | "is_active" | "sort_order">>;

export type FeeStructure = {
  id: number;
  term: number;
  term_label: string;
  grade: Grade;
  grade_label: string;
  fee_item: number;
  fee_item_name: string;
  is_optional: boolean;
  amount: string;
  /** The (term, grade) has a non-void invoice: this row can't be created, changed or deleted. */
  locked: boolean;
};

export type CopyFeesReport = {
  copied: Partial<Record<Grade, number>>;
  skipped: Partial<Record<Grade, "locked" | "already_has_fees">>;
  skipped_inactive_items: Partial<Record<Grade, string[]>>;
  rows_copied: number;
};

export type FinanceStudent = {
  id: number;
  username: string;
  name: string;
  school_class: { id: number; name: string; grade: Grade; grade_label: string; year: number } | null;
};

export type StudentFeeOption = {
  id: number;
  student: number;
  student_name: string;
  fee_item: number;
  fee_item_name: string;
  created_at: string;
  created_by_name: string | null;
};

export type InvoiceLineKind = "charge" | "discount";

export type InvoiceLine = {
  id: number;
  kind: InvoiceLineKind;
  description: string;
  fee_item: number | null;
  fee_item_name: string | null;
  amount: string;
  /** Negative for discounts. */
  signed_amount: string;
  created_at: string;
  created_by_name: string | null;
};

export type Invoice = {
  id: number;
  number: string;
  student: { id: number; name: string; username: string };
  school_class: { id: number; name: string };
  grade: Grade;
  grade_label: string;
  term: { id: number; label: string; year: number };
  issued_at: string;
  issued_by_name: string | null;
  lines: InvoiceLine[];
  charges: string;
  discounts: string;
  total: string;
  voided: boolean;
  voided_at: string | null;
  voided_by_name: string | null;
  void_reason: string;
};

export type SkipReason = "inactive" | "no_class" | "class_not_in_term_year" | "no_fee_table" | "no_compulsory_fees";

export type GenerateInvoicesReport = {
  term: number;
  created: number;
  already_invoiced: number;
  skipped: Partial<Record<SkipReason, number>>;
  skipped_total: number;
  created_by_grade: Partial<Record<Grade, number>>;
  skipped_by_grade: Partial<Record<Grade | "unassigned", Partial<Record<SkipReason, number>>>>;
  skipped_students: { id: number; name: string; grade: Grade | null; reason: SkipReason }[];
  opt_ins_not_priced: number;
  invoice_numbers: string[];
};

/** Counts behind the "set up a term" steps, from GET /api/finance/setup-status/?term=. */
export type FinanceSetupStatus = {
  term: number;
  active_items: number;
  active_optional_items: number;
  /** Grades with at least one compulsory fee this term (they can be invoiced), in school order. */
  grades_priced: Grade[];
  /** Grades with a non-void invoice this term: their fee rows are locked. */
  grades_locked: Grade[];
  /** Grades with active students in a class of the term's year: the grades that need fees. */
  grades_with_students: Grade[];
  /** Students a "generate" run would bill now (priced grade, no open invoice for the term). */
  students_to_invoice: number;
  /** Opt-ins of active students (opt-ins are not per term). */
  opt_ins: number;
  open_invoices: number;
};

// --- Payments, receipts, statements --------------------------------------------
// What a payment paid off is derived on the server (oldest debt first) every time it is
// shown, so it can change: credit pays the next invoice issued; voids move money.

/** Methods the bursar can record. "opening_balance" exists only on migrated rows. */
export type PaymentMethod = "cash" | "mpesa" | "bank" | "cheque";

export type PaymentAllocation = {
  applied: { invoice: number; invoice_number: string; term: { id: number; label: string }; amount: string }[];
  /** Money no open invoice needs yet; it pays the next invoice issued. */
  credit: string;
};

export type Payment = {
  id: number;
  receipt_number: string;
  student: { id: number; name: string; username: string };
  amount: string;
  method: PaymentMethod | "opening_balance";
  method_label: string;
  /** Normalised by the server (M-Pesa and bank: upper-case, every space and invisible character removed). */
  reference: string;
  /** "YYYY-MM-DD" */
  paid_on: string;
  /**
   * M-Pesa and bank only (null otherwise): the whole transaction. One payment split between
   * siblings is several receipts with the same reference and total; their amounts never exceed it.
   */
  transaction_total: string | null;
  received_by_name: string | null;
  note: string;
  created_at: string;
  voided: boolean;
  voided_at: string | null;
  voided_by_name: string | null;
  void_reason: string;
  allocation: PaymentAllocation;
};

export type PaymentInput = {
  student: number;
  amount: string;
  method: PaymentMethod;
  /** Required for mpesa, bank and cheque. */
  reference?: string;
  /** Defaults to today on the server; future dates are refused. */
  paid_on?: string;
  note?: string;
  /**
   * M-Pesa and bank only: the transaction's full amount when one payment covers several children.
   * Defaults to amount. Every part must send the same total; the parts may not add up to more.
   */
  transaction_total?: string;
};

export type PaymentFilters = {
  student?: number;
  method?: PaymentMethod | "opening_balance";
  voided?: boolean;
  /** "YYYY-MM-DD", inclusive. */
  date_from?: string;
  date_to?: string;
};

/** A student's own receipt (GET /api/finance/me/receipts/): never void, no internal note. */
export type Receipt = Pick<
  Payment,
  "id" | "receipt_number" | "student" | "amount" | "method" | "method_label" | "reference" | "paid_on"
  | "transaction_total" | "received_by_name" | "created_at" | "allocation"
>;

export type StatementInvoice = {
  id: number;
  number: string;
  issued_at: string;
  voided: boolean;
  void_reason: string;
  charges: string;
  discounts: string;
  total: string;
  paid: string;
  outstanding: string;
  lines: { id: number; kind: InvoiceLineKind; description: string; amount: string; adjustment: boolean; created_at: string }[];
  /** Which receipts paid this invoice, and how much of each. */
  paid_by: { payment: number; receipt_number: string; amount: string }[];
};

export type StatementLedgerEntry = {
  /** "YYYY-MM-DD" */
  date: string;
  kind: "invoice" | "adjustment" | "payment";
  /** Invoice or receipt number. */
  reference: string;
  description: string;
  term: number | null;
  debit: string;
  credit: string;
  /** Running balance after this entry. Void entries are listed but do not move it. */
  balance: string;
  voided: boolean;
  void_reason: string;
};

export type Statement = {
  student: {
    id: number;
    name: string;
    username: string;
    class: { id: number; name: string; grade: Grade; grade_label: string; year: number } | null;
  };
  as_at: string;
  /** Oldest term first. billed/paid exclude void invoices; balance = billed - paid. */
  terms: {
    term: { id: number; label: string; year: number; start_date: string };
    billed: string;
    paid: string;
    balance: string;
    invoices: StatementInvoice[];
  }[];
  payments: {
    id: number;
    receipt_number: string;
    paid_on: string;
    amount: string;
    method: Payment["method"];
    method_label: string;
    reference: string;
    voided: boolean;
    void_reason: string;
    applied: PaymentAllocation["applied"];
    credit: string;
  }[];
  ledger: StatementLedgerEntry[];
  /** balance is negative when the school holds credit; credit is that amount as a positive figure. */
  totals: { billed: string; paid: string; balance: string; credit: string };
};

// --- Expenses and expense categories -------------------------------------------
// Money the school pays out. Each expense gets a PV-<year of paid_on>-NNNNN voucher number;
// it is never edited or deleted, only voided with a reason (bursar only; admin reads).

/** How the school paid. Same four as payments. */
export type ExpenseMethod = "cash" | "mpesa" | "bank" | "cheque";

export type ExpenseCategory = {
  id: number;
  name: string;
  /** Inactive: hidden from new expenses and from the default list; still on old expenses. */
  is_active: boolean;
  created_at: string;
  /** Every expense in the category, void ones included (any of them blocks deletion). */
  expense_count: number;
  /** True only while no expense uses the category. */
  can_delete: boolean;
};

export type ExpenseCategoryInput = { name: string; is_active?: boolean };

export type Expense = {
  id: number;
  /** "PV-2027-00042" */
  voucher_number: string;
  category: { id: number; name: string; is_active: boolean };
  /** Decimal as a string with 2 dp, e.g. "4500.50". Never parse to a float for arithmetic. */
  amount: string;
  /** "YYYY-MM-DD" */
  paid_on: string;
  payee: string;
  method: ExpenseMethod;
  method_label: string;
  /** Normalised by the server, as for payments. Not unique: one transfer can pay several bills. */
  reference: string;
  description: string;
  /** Photo of the supplier's receipt in cloud storage, or "" when none was attached. */
  receipt_url: string;
  has_receipt: boolean;
  recorded_by_name: string | null;
  created_at: string;
  voided: boolean;
  voided_at: string | null;
  voided_by_name: string | null;
  void_reason: string;
};

export type ExpenseInput = {
  category: number;
  amount: string;
  method: ExpenseMethod;
  /** Required for mpesa (10 letters and digits), bank and cheque. */
  reference?: string;
  /** Defaults to today on the server; future dates and dates before 2000 are refused. */
  paid_on?: string;
  payee: string;
  description: string;
  /** Optional https link on an allowed image host (MEDIA_IMAGE_HOSTS / IMAGE_REMOTE_HOSTS). */
  receipt_url?: string;
};

export type ExpenseFilters = {
  category?: number;
  method?: ExpenseMethod;
  voided?: boolean;
  /** false lists expenses with no receipt photo (pair with voided: false to chase them). */
  has_receipt?: boolean;
  /** "YYYY-MM-DD", inclusive. */
  date_from?: string;
  date_to?: string;
  /** Case-insensitive "contains" on the payee. */
  payee?: string;
};

/** GET /api/finance/expenses/summary/ for the same filters. Void expenses never count towards totals. */
export type ExpenseSummary = {
  count: number;
  open_count: number;
  open_total: string;
  voided_count: number;
  /** Open expenses with no receipt photo: the ones the bursar still has to chase. */
  missing_receipt_count: number;
  missing_receipt_total: string;
};

export type ReportPeriod = "day" | "week" | "month" | "term" | "year";

/** One method or category line of a report: what came in or went out that way. */
export type ReportLine = { total: string; count: number };

export type CashbookTransaction = {
  kind: "payment" | "expense";
  id: number;
  date: string;
  /** Receipt (RCT-) or voucher (PV-) number. */
  number: string;
  /** The student (payments) or payee (expenses). */
  party: string;
  admission_no: string;
  /** Expense category; empty for payments. */
  detail: string;
  method: string;
  method_label: string;
  reference: string;
  money_in: string | null;
  money_out: string | null;
  /** Listed, but counted in no total. */
  voided: boolean;
  /** Migrated FeeRecord money: listed, never counted as money in. */
  opening_balance: boolean;
};

/** GET reports/cashbook/: money in and out for one period, broken down one unit down. */
export type CashbookReport = {
  period: ReportPeriod;
  label: string;
  start: string;
  end: string;
  term: { id: number; label: string } | null;
  /** Query for the neighbouring period: a date (day/week/month/year) or a term; null at the ends. */
  previous: { date?: string; term?: number; label?: string } | null;
  next: { date?: string; term?: number; label?: string } | null;
  money_in: ReportLine & { by_method: (ReportLine & { method: PaymentMethod; label: string })[] };
  money_out: ReportLine & {
    by_category: (ReportLine & { id: number; name: string })[];
    by_method: (ReportLine & { method: ExpenseMethod; label: string })[];
  };
  net: string;
  opening_balances: ReportLine;
  voided: { payments: number; expenses: number };
  breakdown: { start: string; end: string; label: string; money_in: string; money_out: string; net: string }[];
  /** Every payment and expense, for period=day only. */
  transactions: CashbookTransaction[] | null;
};

export type CashbookParams = { period?: ReportPeriod; date?: string; term?: number };

export type BalanceSort = "balance" | "arrears" | "name" | "class";
/** owing: balance above 0; arrears: owes on an older term; credit: school holds money; clear: owes nothing. */
export type BalanceStatus = "owing" | "arrears" | "credit" | "clear";

export type BalanceRow = {
  student: { id: number; name: string; admission_no: string; is_active: boolean };
  school_class: { id: number; name: string; grade: Grade; grade_label: string; year: number } | null;
  /** The selected term's open invoices. */
  billed: string;
  paid: string;
  term_outstanding: string;
  /** Still owed on invoices of terms before the selected one. */
  arrears: string;
  /** Still owed on invoices of terms after it (looking back at an older term). */
  later: string;
  outstanding: string;
  credit: string;
  /** arrears + term_outstanding + later - credit. Negative means the school holds credit. */
  balance: string;
};

/** GET reports/balances/: every student fee account as at now, seen from one term. */
export type BalancesReport = {
  term: { id: number; label: string; start_date: string; end_date: string };
  as_at: string;
  summary: {
    students: number;
    owing: number;
    with_arrears: number;
    in_credit: number;
    billed: string;
    paid: string;
    term_outstanding: string;
    arrears: string;
    later: string;
    outstanding: string;
    credit: string;
    balance: string;
  };
  rows: BalanceRow[];
};

export type BalancesParams = {
  term?: number;
  grade?: Grade;
  school_class?: number;
  status?: BalanceStatus;
  q?: string;
  sort?: BalanceSort;
};

const flag = (b?: boolean) => (b === undefined ? undefined : String(b));

export const financeApi = {
  terms: () => getTerms(),
  setupStatus: (term: number) => apiFetch<FinanceSetupStatus>(`/api/finance/setup-status/${qs({ term })}`),

  feeItems: (active?: boolean) => apiFetch<FeeItem[]>(`/api/finance/fee-items/${qs({ active: flag(active) })}`),
  createFeeItem: (data: FeeItemInput) => apiFetch<FeeItem>("/api/finance/fee-items/", { method: "POST", body: data }),
  updateFeeItem: (id: number, data: Partial<FeeItemInput>) =>
    apiFetch<FeeItem>(`/api/finance/fee-items/${id}/`, { method: "PATCH", body: data }),
  deleteFeeItem: (id: number) => apiFetch<null>(`/api/finance/fee-items/${id}/`, { method: "DELETE" }),

  feeStructures: (params: { term?: number; grade?: Grade } = {}) =>
    apiFetch<FeeStructure[]>(`/api/finance/fee-structures/${qs(params)}`),
  createFeeStructure: (data: { term: number; grade: Grade; fee_item: number; amount: string }) =>
    apiFetch<FeeStructure>("/api/finance/fee-structures/", { method: "POST", body: data }),
  updateFeeStructure: (id: number, amount: string) =>
    apiFetch<FeeStructure>(`/api/finance/fee-structures/${id}/`, { method: "PATCH", body: { amount } }),
  deleteFeeStructure: (id: number) => apiFetch<null>(`/api/finance/fee-structures/${id}/`, { method: "DELETE" }),
  copyFees: (from_term: number, to_term: number) =>
    apiFetch<CopyFeesReport>("/api/finance/fee-structures/copy/", { method: "POST", body: { from_term, to_term } }),

  students: (params: { school_class?: number; grade?: Grade; q?: string } = {}) =>
    apiFetch<FinanceStudent[]>(`/api/finance/students/${qs(params)}`),

  feeOptions: (params: { student?: number; fee_item?: number; school_class?: number } = {}) =>
    apiFetch<StudentFeeOption[]>(`/api/finance/fee-options/${qs(params)}`),
  addFeeOption: (student: number, fee_item: number) =>
    apiFetch<StudentFeeOption>("/api/finance/fee-options/", { method: "POST", body: { student, fee_item } }),
  removeFeeOption: (id: number) => apiFetch<null>(`/api/finance/fee-options/${id}/`, { method: "DELETE" }),

  invoices: (params: { term?: number; student?: number; school_class?: number; grade?: Grade; voided?: boolean } = {}) =>
    apiFetch<Invoice[]>(`/api/finance/invoices/${qs({ ...params, voided: flag(params.voided) })}`),
  invoice: (id: number) => apiFetch<Invoice>(`/api/finance/invoices/${id}/`),
  generateInvoices: (term: number, student?: number) =>
    apiFetch<GenerateInvoicesReport>("/api/finance/invoices/generate/", {
      method: "POST",
      body: student === undefined ? { term } : { term, student },
    }),
  addInvoiceLine: (id: number, line: { kind: InvoiceLineKind; description: string; amount: string; fee_item?: number | null }) =>
    apiFetch<Invoice>(`/api/finance/invoices/${id}/lines/`, { method: "POST", body: line }),
  voidInvoice: (id: number, reason: string) =>
    apiFetch<Invoice>(`/api/finance/invoices/${id}/void/`, { method: "POST", body: { reason } }),

  payments: (params: PaymentFilters = {}) =>
    apiFetch<Payment[]>(`/api/finance/payments/${qs({ ...params, voided: flag(params.voided) })}`),
  payment: (id: number) => apiFetch<Payment>(`/api/finance/payments/${id}/`),
  /**
   * Record a payment. Pass one `idempotencyKey` per payment form (e.g. crypto.randomUUID()
   * when the form opens) and reuse it on retries: a double submit then returns the receipt
   * already issued instead of creating a second one. The same key with any field changed is a
   * 400; the same key after that receipt was voided is a 409 (record it again with a new key).
   */
  recordPayment: (data: PaymentInput, idempotencyKey?: string) =>
    apiFetch<Payment>("/api/finance/payments/", {
      method: "POST",
      body: data,
      ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    }),
  voidPayment: (id: number, reason: string) =>
    apiFetch<Payment>(`/api/finance/payments/${id}/void/`, { method: "POST", body: { reason } }),
  statement: (studentId: number) => apiFetch<Statement>(`/api/finance/students/${studentId}/statement/`),

  expenses: (params: ExpenseFilters = {}) =>
    apiFetch<Expense[]>(
      `/api/finance/expenses/${qs({ ...params, voided: flag(params.voided), has_receipt: flag(params.has_receipt) })}`,
    ),
  expenseSummary: (params: ExpenseFilters = {}) =>
    apiFetch<ExpenseSummary>(
      `/api/finance/expenses/summary/${qs({ ...params, voided: flag(params.voided), has_receipt: flag(params.has_receipt) })}`,
    ),
  expense: (id: number) => apiFetch<Expense>(`/api/finance/expenses/${id}/`),
  /**
   * Record an expense. Same Idempotency-Key contract as recordPayment: one key per form, reused
   * on retries, returns the voucher already issued; any field changed is a 400; the key of a
   * voided voucher is a 409.
   */
  recordExpense: (data: ExpenseInput, idempotencyKey?: string) =>
    apiFetch<Expense>("/api/finance/expenses/", {
      method: "POST",
      body: data,
      ...(idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : {}),
    }),
  voidExpense: (id: number, reason: string) =>
    apiFetch<Expense>(`/api/finance/expenses/${id}/void/`, { method: "POST", body: { reason } }),

  /** Active categories only unless includeInactive. */
  expenseCategories: (includeInactive?: boolean) =>
    apiFetch<ExpenseCategory[]>(`/api/finance/expense-categories/${qs({ include_inactive: includeInactive ? "true" : undefined })}`),
  createExpenseCategory: (data: ExpenseCategoryInput) =>
    apiFetch<ExpenseCategory>("/api/finance/expense-categories/", { method: "POST", body: data }),
  /** Rename, deactivate or reactivate. */
  updateExpenseCategory: (id: number, data: Partial<ExpenseCategoryInput>) =>
    apiFetch<ExpenseCategory>(`/api/finance/expense-categories/${id}/`, { method: "PATCH", body: data }),
  /** Only while unused (can_delete); otherwise a 400 telling the bursar to deactivate it instead. */
  deleteExpenseCategory: (id: number) => apiFetch<null>(`/api/finance/expense-categories/${id}/`, { method: "DELETE" }),

  // Reports (bursar and admin read; CSV with format=csv).
  cashbook: (params: CashbookParams = {}) => apiFetch<CashbookReport>(`/api/finance/reports/cashbook/${qs(params)}`),
  balances: (params: BalancesParams = {}) =>
    apiFetch<BalancesReport>(`/api/finance/reports/balances/${qs(params)}`),
  cashbookCsv: (params: CashbookParams = {}) =>
    apiDownload(`/api/finance/reports/cashbook/${qs({ ...params, format: "csv" })}`, "payments-expenses.csv"),
  balancesCsv: (params: BalancesParams = {}) =>
    apiDownload(`/api/finance/reports/balances/${qs({ ...params, format: "csv" })}`, "balances-arrears.csv"),

  // The signed-in student's own (students only; everyone else gets 403).
  myStatement: () => apiFetch<Statement>("/api/finance/me/statement/"),
  myReceipts: () => apiFetch<Receipt[]>("/api/finance/me/receipts/"),
  myReceipt: (id: number) => apiFetch<Receipt>(`/api/finance/me/receipts/${id}/`),
};
