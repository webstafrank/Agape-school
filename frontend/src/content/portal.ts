/**
 * Portal copy: sign-in page and dashboard placeholders.
 * Edit freely — no code changes needed.
 */
import type { PortalIconName } from "@/lib/portalIcons";
import type { Role } from "@/lib/api";

/** Roles whose portal uses the sidebar layout (admins have their own tabs). */
export type PortalRole = Exclude<Role, "admin">;

export const login = {
  title: "Portal sign in",
  lead: "Students, staff, and administrators sign in here.",
  usernameLabel: "Admission no. / Staff ID",
  usernameHint: "Students: your admission number. Staff: your staff ID.",
  passwordLabel: "Password",
  submit: "Sign in",
  submitting: "Signing in…",
  forgot:
    "Forgot your password? Please contact the school office and we'll reset it for you.",
  errors: {
    invalid: "That admission no. / staff ID and password don't match. Please try again.",
    throttled: "Too many sign-in attempts. Please wait a minute and try again.",
    network: "We couldn't reach the school server. Check your connection and try again.",
    unknown: "Something went wrong signing you in. Please try again.",
  },
  expired: "Your session has ended. Please sign in again.",
};

export const portals: Record<Role, { title: string; lead: string }> = {
  student: {
    title: "Student portal",
    lead: "Your results, timetable, and school news in one place.",
  },
  staff: {
    title: "Staff portal",
    lead: "Your classes, results entry, and class announcements.",
  },
  admin: {
    title: "Admin portal",
    lead: "Manage users, classes, terms, site content, and approvals.",
  },
  bursar: {
    title: "Bursar portal",
    lead: "School fees, payments, and spending, kept in one place.",
  },
};

export const portalShell = {
  checking: "Checking your sign-in…",
  signedInAs: "Signed in as",
  myProfile: "My profile",
  logout: "Log out",
  unavailable: "We couldn't reach the school server. Please check your connection and try again.",
  retry: "Try again",
  leaveUnsaved: "Some changes on this page aren't saved yet. Leave anyway?",
};

type SidebarLink = { href: string; label: string; icon: PortalIconName };
type SidebarGroup = { heading: string; links: SidebarLink[] };

/** One thing a user can do: the home tile and (with `navLabel`) the sidebar link come from this. */
export type PortalAction = { href: string; icon: PortalIconName; label: string; description: string; navLabel?: string };

const studentActions = {
  results: { href: "/portal/student/results", icon: "results", label: "My results", description: "Your scores and levels for every term." },
  timetable: { href: "/portal/student/timetable", icon: "calendar", label: "Timetable", description: "Which lessons you have, and when." },
  announcements: { href: "/portal/student/announcements", icon: "megaphone", label: "Announcements", description: "News from your teachers and the school." },
  fees: { href: "/portal/student/fees", icon: "wallet", label: "Fees", description: "What has been paid and what is still due." },
  profile: { href: "/portal/student/profile", icon: "user", label: "My profile", description: "Your class details and your password." },
} satisfies Record<string, PortalAction>;

const staffActions = {
  results: { href: "/portal/staff/results", icon: "pencil", label: "Enter results", description: "Pick a class and subject to record scores." },
  announcements: { href: "/portal/staff/announcements", icon: "megaphone", label: "Post an announcement", navLabel: "Announcements", description: "Send news to the classes you teach." },
  profile: { href: "/portal/staff/profile", icon: "user", label: "My profile & password", navLabel: "My profile", description: "Your contact details, classes, and password." },
} satisfies Record<string, PortalAction>;

const bursarActions = {
  feeItems: { href: "/portal/bursar/fee-items", icon: "tag", label: "Fee items", description: "What the school charges for: tuition, lunch, transport." },
  fees: { href: "/portal/bursar/fees", icon: "grid", label: "Term fees", description: "Price every fee item for every grade, or copy last term." },
  optIns: { href: "/portal/bursar/opt-ins", icon: "checklist", label: "Optional items", description: "Tick who takes lunch, transport and other extras, class by class." },
  generate: { href: "/portal/bursar/invoices/generate", icon: "sparkles", label: "Generate invoices", description: "Bill every eligible student for a term in one step." },
  invoices: { href: "/portal/bursar/invoices", icon: "receipt", label: "Invoices", description: "Find, print, adjust or void a student's invoice." },
  announcements: { href: "/portal/bursar/announcements", icon: "megaphone", label: "Announcements", description: "School-wide news from the office." },
  profile: { href: "/portal/bursar/profile", icon: "user", label: "My profile & password", navLabel: "My profile", description: "Your contact details and your password." },
} satisfies Record<string, PortalAction>;

const navLink = (a: PortalAction): SidebarLink => ({ href: a.href, icon: a.icon, label: a.navLabel ?? a.label });

/** Sidebar (desktop) / Menu (mobile) around every student and staff page. */
export const portalLayout = {
  menu: "Menu",
  closeMenu: "Close menu",
  areaLabel: "Your portal",
  navLabel: { student: "Student portal menu", staff: "Staff portal menu", bursar: "Bursar portal menu" } as Record<PortalRole, string>,
  roleLine: { student: "Student", staff: "Teacher", bursar: "Bursar" } as Record<PortalRole, string>,
  idLabel: { student: "Admission no.", staff: "Staff ID", bursar: "Staff ID" } as Record<PortalRole, string>,
  noClassShort: "Not placed in a class yet",
  classTeacherOf: (name: string) => `Class teacher, ${name}`,
  groups: {
    student: [
      { heading: "Start here", links: [{ href: "/portal/student", label: "Home", icon: "home" }] },
      { heading: "My learning", links: [navLink(studentActions.results), navLink(studentActions.timetable)] },
      { heading: "News & fees", links: [navLink(studentActions.announcements), navLink(studentActions.fees)] },
      { heading: "Me", links: [navLink(studentActions.profile)] },
    ],
    staff: [
      { heading: "Start here", links: [{ href: "/portal/staff", label: "Home", icon: "home" }] },
      { heading: "Teaching", links: [navLink(staffActions.results), navLink(staffActions.announcements)] },
      { heading: "Me", links: [navLink(staffActions.profile)] },
    ],
    bursar: [
      { heading: "Start here", links: [{ href: "/portal/bursar", label: "Home", icon: "home" }] },
      {
        heading: "Finance",
        links: [
          navLink(bursarActions.feeItems),
          navLink(bursarActions.fees),
          navLink(bursarActions.optIns),
          navLink(bursarActions.generate),
          navLink(bursarActions.invoices),
        ],
      },
      { heading: "School news", links: [navLink(bursarActions.announcements)] },
      { heading: "Me", links: [navLink(bursarActions.profile)] },
    ],
  } as Record<PortalRole, SidebarGroup[]>,
};

/** Shared by the student and staff home pages. */
export const portalHome = {
  welcome: (name: string) => `Welcome, ${name}`,
  myProfile: "My profile",
  actionsTitle: "What you can do",
  todayTitle: "Today at a glance",
  hintLoading: "Checking…",
  hintError: "Couldn't load",
  summary: {
    label: "Your details",
    section: "Section",
    classTeacher: "Class teacher",
    classTeacherOf: "Class teacher of",
  },
};

/** Student portal pages. */
export const studentPortal = {
  noClass: "You haven't been placed in a class yet. Please ask the school office.",
  actions: studentActions,
  hints: {
    average: (term: string, avg: number) => `${term} average: ${avg}`,
    noResults: "No results released yet",
    lessonsToday: (n: number) => (n === 0 ? "No lessons today" : `${n} lesson${n === 1 ? "" : "s"} today`),
    weekend: "It's the weekend",
    noTimetable: "Timetable not added yet",
    newThisWeek: (n: number) => (n === 0 ? "Nothing new this week" : `${n} new this week`),
    balance: (amount: string) => `Balance ${amount}`,
    paidUp: "Fully paid",
    noFees: "No fee records yet",
    inClass: (name: string) => `In ${name}`,
    changePassword: "Change your password here",
  },
  loading: "Loading…",
  error: "We couldn't load this right now.",
  retry: "Try again",
  results: {
    title: "My results",
    lead: "Your scores and performance levels for each term.",
    cardTitle: "Latest results",
    termLabel: "Term",
    average: "Average score",
    subject: "Subject",
    score: "Score",
    level: "Level",
    comment: "Teacher's comment",
    empty: "No results have been released yet. They appear here once the school publishes them.",
    viewAll: "All results",
    print: "Print or save as PDF",
    printedFor: (name: string, id: string) => `Results for ${name} (${id})`,
  },
  timetable: {
    title: "Timetable",
    lead: "Your weekly lessons.",
    cardTitle: "Today's lessons",
    today: "Today",
    weekend: "No lessons today — enjoy your weekend!",
    noLessonsToday: "No lessons scheduled today.",
    empty: "Your timetable hasn't been added yet.",
    viewAll: "Full week",
  },
  announcements: {
    title: "Announcements",
    lead: "News from your teachers and the school.",
    cardTitle: "Latest announcements",
    wholeSchool: "Whole school",
    empty: "No announcements yet.",
    viewAll: "All announcements",
  },
  fees: {
    title: "Fees",
    lead: "What has been paid and what is due, by term.",
    cardTitle: "Fee balance",
    due: "Amount due",
    paid: "Paid",
    balance: "Balance",
    fullyPaid: "Fully paid — thank you!",
    empty: "No fee records yet.",
    viewAll: "Fee details",
    note: "Questions about fees? Please contact the school office.",
  },
};

/** Staff portal pages. */
export const staffPortal = {
  actions: staffActions,
  hints: {
    teaching: (subjects: number, classes: number) =>
      `${subjects} subject${subjects === 1 ? "" : "s"} in ${classes} class${classes === 1 ? "" : "es"}`,
    noTeaching: "No classes assigned yet",
    posted: (n: number) => (n === 0 ? "You haven't posted yet" : `${n} posted by you`),
    classTeacherOf: (name: string) => `Class teacher of ${name}`,
    staffId: (id: string) => `Staff ID ${id}`,
    addPhone: "Add your phone number",
  },
  shortcutsHint: "Jump straight to a class and subject:",
  enterResultsFor: (subject: string, className: string) => `Enter results for ${subject}, ${className}`,
  classes: {
    cardTitle: "My classes",
    students: (n: number) => `${n} student${n === 1 ? "" : "s"}`,
    enterResults: "Enter results",
    classTeacher: "Class teacher",
    empty: "You haven't been assigned any classes yet. Please ask an administrator.",
  },
  today: {
    cardTitle: "My lessons today",
    weekend: "No lessons today — enjoy your weekend!",
    none: "No lessons for you today.",
    viewAll: "Timetable",
  },
  results: {
    title: "Enter results",
    lead: "Record scores for the classes and subjects you teach. Levels are worked out automatically.",
    classSubject: "Class & subject",
    term: "Term",
    current: "current",
    student: "Student",
    score: "Score (0–100)",
    level: "Level",
    comment: "Comment",
    save: "Save results",
    saving: "Saving…",
    saved: "Results saved.",
    noChanges: "No unsaved changes.",
    unsaved: "You have unsaved changes.",
    locked:
      "This term's results are published, so they're locked. Ask an administrator to unpublish the term if something needs correcting.",
    noStudents: "There are no students in this class yet.",
    noAssignments: "You haven't been assigned any classes or subjects yet. Please ask an administrator.",
    rowErrors: "Some rows need fixing — see the highlighted students.",
    saveFailed: "Your results weren't saved. Please try again.",
    sessionEnded:
      "Your session has ended, so nothing was saved. Your scores are still here: sign in again in a new tab, then press Save results.",
    blankHint: "Leave a score blank for no result. Clearing a score removes that result.",
  },
  grid: {
    viewLabel: "How to enter results",
    tableView: "Results table",
    commentsView: "Comments by subject",
    commentsHint: "Write a comment for each student, one subject at a time. Scores you change here also show in the results table.",
    classLabel: "Class",
    caption: (className: string, term: string) => `${className} · ${term}`,
    student: "Student",
    average: "Average",
    classAverage: "Class average",
    entered: (n: number, total: number) => `${n}/${total} entered`,
    cellLabel: (subject: string, student: string) => `${subject} score for ${student}`,
    keysTitle: "Keyboard",
    keys: [
      ["Enter", "next student (then next subject)"],
      ["↑ ↓", "up / down a subject"],
      ["Tab", "across the row"],
      ["Esc", "undo this cell"],
      ["Ctrl + S", "save"],
    ] as const,
    blankHint: "Scores are 0–100. Leave a cell blank for no result; clearing a saved score removes it.",
    legendTitle: "What the cells mean",
    legendSaved: "Saved, with level",
    legendChanged: "Changed, not saved yet",
    legendInvalid: "Needs fixing",
    changedMark: "Unsaved",
    // Visual markers next to cell states (the words above are what screen readers hear).
    glyphs: { invalid: "!", changed: "✎", empty: "—" },
    invalidScore: "Enter a number from 0 to 100.",
    save: "Save table",
    saving: "Saving…",
    savedCount: (n: number) => `Saved ${n} score${n === 1 ? "" : "s"}. Everything is up to date.`,
    savedButUnsaved: (n: number, left: number) =>
      `Saved ${n} score${n === 1 ? "" : "s"}. ${left} change${left === 1 ? "" : "s"} made while saving ${left === 1 ? "is" : "are"} not saved yet.`,
    noChanges: "No unsaved changes.",
    unsaved: (n: number) => `${n} unsaved change${n === 1 ? "" : "s"}.`,
    fixCount: (n: number) => `${n} score${n === 1 ? " needs" : "s need"} fixing before you can save.`,
    fixListTitle: "Fix these scores:",
    saveFailed: "Your scores weren't saved. They are still here: please try again.",
    conflict:
      "Someone else saved this class at the same moment, so nothing was saved. Your scores are still here: press Save table again.",
    savedNoRefresh:
      "Your scores were saved, but the table couldn't refresh to show the new levels. Reload the page to see them.",
    sessionEnded:
      "Your session has ended, so nothing was saved. Your scores are still here: sign in again in a new tab, then press Save table.",
    locked:
      "This term's results are published, so the table is read-only. Ask an administrator to unpublish the term if something needs correcting.",
    noStudents: "There are no students in this class yet.",
    noSubjects: "You don't teach any subjects in this class.",
    confirmLeave: "Some changes on this page aren't saved yet. Leave anyway?",
  },
  announcements: {
    title: "Class announcements",
    lead: "Post updates to the classes you teach. Students in that class will see them in their portal.",
    formTitle: "New announcement",
    editTitle: "Edit announcement",
    classLabel: "Class",
    titleLabel: "Title",
    bodyLabel: "Message",
    post: "Post announcement",
    posting: "Posting…",
    saveEdit: "Save changes",
    cancel: "Cancel",
    edit: "Edit",
    delete: "Delete",
    confirmDelete: "Delete this announcement? Students will no longer see it.",
    posted: "Announcement posted.",
    updated: "Announcement updated.",
    deleted: "Announcement deleted.",
    failed: "That didn't work. Please check the form and try again.",
    noClasses: "You need to be assigned to a class before you can post announcements.",
    listTitle: "Recent announcements",
    empty: "No announcements yet.",
  },
};

/** Bursar portal pages. Finance tools are added here as each one ships (PLAN Phase 5). */
export const bursarPortal = {
  actions: bursarActions,
  hints: {
    newThisWeek: (n: number) => (n === 0 ? "Nothing new this week" : `${n} new this week`),
    staffId: (id: string) => `Staff ID ${id}`,
    addPhone: "Add your phone number",
  },
  summary: {
    office: "Finance office",
    staffNumber: "Staff number",
    phone: "Phone",
  },
  announcements: {
    title: "Announcements",
    lead: "School-wide news from the office. Class notices go to the classes they are for.",
  },
};

/** Admin portal pages. */
const adminActions = {
  users: { href: "/portal/admin/users", icon: "users", label: "Add or manage users", description: "Create accounts, place students in classes, reset passwords." },
  gallery: { href: "/portal/admin/gallery", icon: "image", label: "Review photos & videos", description: "Approve media before it appears on the public site." },
  enquiries: { href: "/portal/admin/enquiries", icon: "inbox", label: "Admissions enquiries", description: "Follow up with families who asked about a place." },
  announcements: { href: "/portal/admin/announcements", icon: "megaphone", label: "Post a school-wide notice", description: "Announcements for every student and teacher." },
  terms: { href: "/portal/admin/terms", icon: "calendar", label: "Terms & results", description: "Set the current term and publish results." },
  classes: { href: "/portal/admin/classes", icon: "layers", label: "Classes & teachers", description: "Classes, class teachers, and who teaches what." },
} satisfies Record<string, PortalAction>;

export const adminPortal = {
  nav: [
    { href: "/portal/admin", label: "Overview" },
    { href: "/portal/admin/users", label: "Users" },
    { href: "/portal/admin/classes", label: "Classes" },
    { href: "/portal/admin/terms", label: "Terms" },
    { href: "/portal/admin/gallery", label: "Gallery" },
    { href: "/portal/admin/announcements", label: "Announcements" },
    { href: "/portal/admin/enquiries", label: "Enquiries" },
    { href: "/portal/admin/profile", label: "My profile" },
  ],
  actions: adminActions,
  actionHints: {
    pendingMedia: (n: number) => (n === 0 ? "Nothing waiting" : `${n} waiting for approval`),
    newEnquiries: (n: number) => (n === 0 ? "No new enquiries" : `${n} new`),
    people: (students: number, staff: number) => `${students} students · ${staff} staff`,
    unplaced: (n: number) => `${n} student${n === 1 ? "" : "s"} without a class`,
    classes: (n: number) => `${n} class${n === 1 ? "" : "es"}`,
    currentTerm: (label: string, published: boolean) => `${label}: ${published ? "results published" : "results not published"}`,
    noCurrentTerm: "No current term set",
    everyone: "Everyone in the school",
  },
  statsTitle: "At a glance",
  djangoAdmin: {
    text: "Subjects, timetables, fees, news posts, and adding gallery media are managed in the Django admin.",
    link: "Open Django admin",
  },
  overview: {
    students: "Active students",
    staff: "Active staff",
    classes: "Classes",
    pendingMedia: "Photos & videos awaiting approval",
    newEnquiries: "New admissions enquiries",
    unplaced: "Students without a class",
    currentTerm: "Current term",
    noCurrentTerm: "No current term set.",
    published: "Results published",
    notPublished: "Results not yet published",
    review: "Review",
  },
  users: {
    title: "Users",
    lead: "Add students, staff, bursars, and administrators, place students in classes, and reset passwords.",
    add: "Add user",
    addTitle: "Add a user",
    username: "Admission no. / Staff ID",
    usernameHint: "This is what they type to sign in.",
    firstName: "First name",
    lastName: "Last name",
    email: "Email (optional)",
    role: "Role",
    roles: { student: "Student", staff: "Staff", admin: "Administrator", bursar: "Bursar" } as Record<Role, string>,
    schoolClass: "Class",
    noClass: "No class yet",
    create: "Create account",
    creating: "Creating…",
    save: "Save",
    cancel: "Cancel",
    edit: "Edit",
    active: "Can sign in",
    inactive: "Deactivated",
    resetPassword: "Reset password",
    confirmReset: "Reset this user's password? Their current password will stop working immediately.",
    passwordTitle: "One-time password",
    passwordHelp:
      "Give this password to the user now — it won't be shown again. If it's lost, reset it again.",
    copy: "Copy",
    copied: "Copied",
    done: "Done",
    search: "Search by name or ID",
    filterRole: "Filter by role",
    allRoles: "All roles",
    empty: "No users match.",
    saved: "Changes saved.",
    failed: "That didn't work. Please check the form.",
    details: {
      dateOfBirth: "Date of birth",
      guardianName: "Parent / guardian name",
      guardianPhone: "Parent / guardian phone",
      staffNumber: "Staff number (TSC)",
      employeeNumber: "Staff number",
      phone: "Phone",
      phonePlaceholder: "e.g. 0712 345 678",
    },
  },
  classes: {
    title: "Classes",
    lead: "Create classes, choose class teachers, and assign teachers to subjects.",
    addTitle: "Add a class",
    name: "Class name",
    namePlaceholder: "e.g. Grade 4 Blue",
    grade: "Grade",
    year: "Year",
    classTeacher: "Class teacher",
    none: "None",
    create: "Add class",
    students: (n: number) => `${n} student${n === 1 ? "" : "s"}`,
    manage: "Manage",
    close: "Close",
    teaching: "Teachers & subjects",
    noTeaching: "No teachers assigned yet.",
    teacher: "Teacher",
    subject: "Subject",
    assign: "Assign",
    remove: "Remove",
    deleteClass: "Delete class",
    confirmDelete: "Delete this class? Only empty classes with no results can be deleted.",
    empty: "No classes yet.",
    saved: "Saved.",
    failed: "That didn't work.",
  },
  terms: {
    title: "Terms",
    lead: "Set the current term and decide when students can see each term's results.",
    addTitle: "Add a term",
    year: "Year",
    name: "Term",
    termNames: { "term-1": "Term 1", "term-2": "Term 2", "term-3": "Term 3" } as Record<string, string>,
    start: "Starts",
    end: "Ends",
    makeCurrent: "Make this the current term",
    create: "Add term",
    current: "Current term",
    setCurrent: "Set as current",
    publish: "Publish results",
    unpublish: "Unpublish results",
    published: "Results published — students can see them, teachers can't change them.",
    notPublished: "Results hidden from students — teachers can still enter and edit them.",
    confirmPublish: "Publish this term's results? Students will see them and teachers will no longer be able to change them.",
    confirmUnpublish: "Unpublish this term's results? Students will no longer see them, and teachers can edit them again.",
    empty: "No terms yet.",
    failed: "That didn't work.",
  },
  gallery: {
    title: "Gallery approvals",
    lead: "Nothing appears on the public Gallery until you approve it. Only approve media with parental consent for any identifiable child.",
    pending: "Awaiting approval",
    approved: "Approved",
    approve: "Approve",
    unapprove: "Hide",
    delete: "Delete",
    confirmDelete: "Delete this item permanently?",
    approvedBy: "Approved by",
    emptyPending: "Nothing waiting for approval.",
    emptyApproved: "Nothing approved yet.",
    addHint: "To add photos or videos, paste their hosted link in the Django admin (Gallery › Gallery items).",
    failed: "That didn't work.",
  },
  announcements: {
    title: "Announcements",
    lead: "Post school-wide announcements, or to a single class. Students see them in their portal.",
    wholeSchool: "Whole school",
  },
  enquiries: {
    title: "Admissions enquiries",
    lead: "Families who asked about joining. Update the status as you follow up.",
    status: "Status",
    statuses: { new: "New", contacted: "Contacted", closed: "Closed" } as Record<string, string>,
    all: "All",
    child: "Child",
    grade: "Grade",
    start: "Preferred start",
    received: "Received",
    empty: "No enquiries here.",
    saved: "Status updated.",
    failed: "That didn't work.",
  },
};

/** "My profile" page for students and staff (admins edit the details). */
export const profilePage = {
  title: "My profile",
  studentLead: "Your school details. If anything is wrong, please tell the school office.",
  staffLead: "Your contact details, classes, and subjects. Keep your phone and email up to date here.",
  adminLead: "Your account and contact details.",
  bursarLead: "Your contact details and staff number. Keep your phone and email up to date here.",
  headerLabel: "Profile summary",
  notSet: "Not recorded",
  officeNote: "Only the school office can change these details. Please contact them if anything is out of date.",
  officeNoteStaff: "Your name, staff ID, staff number, and classes are kept by the school office. Contact them if any of these are wrong.",
  officeNoteBursar: "Your name, staff ID, and staff number are kept by the school office. Contact them if any of these are wrong.",
  roleBadge: { student: "Student", staff: "Teacher", admin: "Administrator", bursar: "Bursar" } as Record<Role, string>,
  memberSince: (date: string) => `Member since ${date}`,
  contact: {
    title: "Contact details",
    lead: "The school uses these to reach you.",
    email: "Email",
    phone: "Phone",
    phoneHint: "Digits only, e.g. 0712 345 678 or +254 712 345 678.",
    edit: "Edit contact details",
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    saved: "Contact details saved.",
    unchanged: "Nothing to save: these are already your details.",
    failed: "Your contact details weren't saved. Please try again.",
    badEmail: "Enter a valid email address, e.g. name@example.com.",
    badPhone: "Enter a phone number using digits only, e.g. 0712 345 678 or +254 712 345 678.",
  },
  personal: {
    title: "Personal details",
    name: "Full name",
    admissionNo: "Admission no.",
    staffId: "Staff ID",
    username: "Username",
    email: "Email",
    dateOfBirth: "Date of birth",
    memberSince: "Account created",
  },
  school: {
    title: "Class",
    className: "Class",
    level: "Level",
    section: "Section",
    classTeacher: "Class teacher",
    noClass: "You haven't been placed in a class yet. Please ask the school office.",
    sections: { kindergarten: "Kindergarten", primary: "Primary", "junior-secondary": "Junior Secondary" } as Record<
      string,
      string
    >,
  },
  guardian: {
    title: "Parent / guardian",
    name: "Name",
    phone: "Phone",
  },
  staff: {
    title: "Contact",
    staffNumber: "Staff number (TSC)",
    phone: "Phone",
  },
  teaching: {
    title: "What I teach",
    classTeacherOf: "Class teacher of",
    none: "You haven't been assigned any classes or subjects yet. Please ask an administrator.",
  },
  password: {
    title: "Change password",
    lead: "Use at least 8 characters. A short phrase of three or four words is easy to remember and hard to guess.",
    current: "Current password",
    next: "New password",
    confirm: "Type the new password again",
    show: "Show passwords",
    submit: "Change password",
    submitting: "Changing…",
    done: "Password changed. Use your new password next time you sign in.",
    mismatch: "The two new passwords don't match.",
    tooShort: "The new password must be at least 8 characters.",
    required: "Enter your current password.",
    failed: "Your password wasn't changed. Please try again.",
  },
};
