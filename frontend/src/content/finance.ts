/**
 * Copy for the bursar's finance screens: fee items, term fees, optional items,
 * invoice generation and invoices. Edit freely: no code changes needed.
 * Plain words for a first-time bursar; no jargon, no em dashes.
 */
import type { Grade, InvoiceLineKind, PaymentMethod, SkipReason } from "@/lib/api";
import type { MoneyProblem } from "@/lib/money";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const gradeLabels: Record<Grade, string> = {
  pp1: "PP1",
  pp2: "PP2",
  "grade-1": "Grade 1",
  "grade-2": "Grade 2",
  "grade-3": "Grade 3",
  "grade-4": "Grade 4",
  "grade-5": "Grade 5",
  "grade-6": "Grade 6",
  "grade-7": "Grade 7",
  "grade-8": "Grade 8",
  "grade-9": "Grade 9",
};

/** Shown next to any amount box that holds something the API would refuse. */
export const moneyProblems: Record<MoneyProblem, string> = {
  format: "Type an amount in shillings, like 18500 or 18,500.50.",
  zero: "The amount must be more than 0.",
  decimals: "Use at most 2 decimal places (cents).",
  tooBig: "That amount is too large (at most 10 digits before the decimal point).",
};

/** The four steps of setting up a term, shown at the top of every fee page. */
export const setupSteps = {
  title: "Setting up a term's fees",
  forTerm: (term: string) => `Progress for ${term}`,
  noTerm: "No terms yet. The school admin adds terms in the Admin portal.",
  youAreHere: "You are here",
  stepPrefix: (n: number) => `Step ${n}: `,
  /** Hint on the dashboard's Invoices tile. */
  invoicesFor: (term: string, n: number) => `${term}: ${plural(n, "open invoice")}`,
  next: "Next step",
  done: "Done",
  optional: "Optional",
  loading: "Checking…",
  steps: {
    items: {
      label: "Fee items",
      href: "/portal/bursar/fee-items",
      what: "Name what you charge for.",
      status: (active: number) => (active === 0 ? "No items yet" : `${plural(active, "item")} ready`),
    },
    fees: {
      label: "Term fees",
      href: "/portal/bursar/fees",
      what: "Price each item for each grade.",
      /** `needed` is the number of grades with students this year (0 when nobody is placed yet). */
      status: (priced: number, needed: number) =>
        needed > 0
          ? `${priced} of ${needed} grades with students priced`
          : priced === 0
            ? "No grade priced yet"
            : `${priced} of 11 grades priced`,
    },
    optIns: {
      label: "Optional items",
      href: "/portal/bursar/opt-ins",
      what: "Tick who takes lunch, transport and so on.",
      status: (ticks: number) => (ticks === 0 ? "If needed. Nobody ticked yet" : `If needed. ${plural(ticks, "tick")} so far`),
    },
    generate: {
      label: "Generate invoices",
      href: "/portal/bursar/invoices/generate",
      what: "Bill every student in one go.",
      status: (issued: number, waiting: number) =>
        issued === 0
          ? waiting > 0
            ? `Not generated yet. ${plural(waiting, "student")} to bill`
            : "Not generated yet"
          : waiting > 0
            ? `${plural(issued, "invoice")} issued, ${plural(waiting, "student")} still to bill`
            : `${plural(issued, "invoice")} issued`,
    },
  },
};

export const financePages = {
  feeItems: {
    title: "Fee items",
    lead: "Everything the school charges for, such as tuition, lunch or transport. You set the prices for each grade on the Term fees page.",
  },
  fees: {
    title: "Term fees",
    lead: "One table for the whole term: each fee item down the side, each grade across the top. Type the amount in shillings, then press Save changes.",
  },
  optIns: {
    title: "Optional items",
    lead: "Tick the students who take each optional item, class by class. Each tick saves straight away and stays in place from term to term until you untick it.",
  },
  invoices: {
    title: "Invoices",
    lead: "Every invoice issued, by term. Open one to see its lines, add an adjustment, print it or void it.",
  },
  generate: {
    title: "Generate invoices",
    lead: "Bill every eligible student for a term in one step. Nothing is ever billed twice, so you can run it again whenever new students join.",
  },
  invoice: {
    title: "Invoice",
  },
  payments: {
    title: "Payments",
    lead: "Every fee payment recorded, with its receipt. Filter by date to cash up for the day, open one to print or void it.",
  },
  newPayment: {
    title: "Record a payment",
    lead: "Find the student, check what they owe, then enter what was paid. A numbered receipt is issued straight away.",
  },
  payment: {
    title: "Receipt",
  },
};

export const termPicker = {
  label: "Term",
  current: "current",
};

export const feeItems = {
  listTitle: "Your fee items",
  empty: "No fee items yet. Start with the things every student pays, such as Tuition, then add extras like Lunch or Transport as optional items.",
  addTitle: "Add a fee item",
  name: "Name",
  namePlaceholder: "For example, Tuition",
  kindLegend: "Who pays it?",
  compulsory: "Every student",
  compulsoryHint: "Billed to every student in a priced grade, such as Tuition or Activity fee.",
  optional: "Only students who opt in",
  optionalHint: "Billed only to students you tick, such as Lunch or Transport.",
  add: "Add item",
  adding: "Adding…",
  added: (name: string) => `${name} added.`,
  nameRequired: "Give the item a name.",
  badgeCompulsory: "Every student",
  badgeOptional: "Opt-in",
  badgeInactive: "Inactive",
  rename: "Rename",
  renameLabel: (name: string) => `New name for ${name}`,
  saveName: "Save name",
  cancel: "Cancel",
  renamed: (name: string) => `Renamed to ${name}.`,
  deactivate: "Deactivate",
  reactivate: "Reactivate",
  deactivated: (name: string) => `${name} is inactive. It stays on old invoices but can't be given new prices.`,
  reactivated: (name: string) => `${name} is active again.`,
  remove: "Delete",
  removeConfirm: (name: string) => `Delete ${name}? It has never been used, so nothing else changes.`,
  removed: (name: string) => `${name} deleted.`,
  inUseNote: "In use, so it can't be deleted. Deactivate it instead.",
  inactiveNote: "Not offered for new prices.",
  failed: "That didn't work. Please try again.",
  actionsFor: (name: string) => `Actions for ${name}`,
};

export const feeGrid = {
  caption: (term: string) => `Fees for ${term}`,
  item: "Fee item",
  compulsoryGroup: "Every student pays",
  optionalGroup: "Optional: billed only to students who opt in",
  cellLabel: (item: string, grade: string) => `${item} for ${grade}`,
  howTo: "Leave a box empty if a grade doesn't pay that item. Clearing a saved amount removes it when you save.",
  keys: [
    ["Enter", "next item down"],
    ["Shift+Enter", "back up"],
    ["Esc", "undo this box"],
    ["Ctrl+S", "save"],
  ] as const,
  keysTitle: "Keyboard shortcuts",
  compulsoryTotal: "Every student pays",
  optionalTotal: "Optional items, if all are taken",
  optionalNone: "No optional prices",
  optionalNote: (list: string) => `Optional: ${list}`,
  perStudent: "per student",
  locked: "Invoiced: fees locked. Void this grade's invoices to change them, or add an adjustment on one invoice.",
  lockedShort: "Locked",
  /** Phone cards: a locked grade folds its read-only rows away behind this. */
  showLockedFees: "See this grade's fees",
  /** Phone cards: heading above the locked grades, which follow the ones still to edit. */
  lockedCardsTitle: (n: number) => `Invoiced grades (${n}): fees locked`,
  noFee: "no fee",
  lockedGrades: (grades: string) => `Locked: ${grades}.`,
  inactive: "Inactive",
  changed: "Changed",
  willRemove: "Will be removed",
  save: "Save changes",
  saving: "Saving…",
  noChanges: "No unsaved changes.",
  unsaved: (n: number) => `${plural(n, "unsaved change")}.`,
  savedAll: (n: number) => `Saved ${plural(n, "change")}.`,
  savedSome: (ok: number, failed: number) =>
    `Saved ${plural(ok, "change")}. ${plural(failed, "change")} didn't save and ${failed === 1 ? "is" : "are"} still on screen: see the notes in red.`,
  savedNone: (failed: number) => `Nothing was saved. ${plural(failed, "change")} need${failed === 1 ? "s" : ""} attention: see the notes in red.`,
  fixFirst: (n: number) => `Fix ${plural(n, "amount")} before saving.`,
  sessionEnded: "Your session has ended. Sign in again in a new tab, then save; your changes are still here.",
  failed: "This change didn't save. Please try again.",
  seeGradeNote: "Not saved: see the note for this grade.",
  noItems: "Add at least one fee item first, then come back to price it for each grade.",
  addItemsLink: "Go to Fee items",
  byGradeTitle: "Fees by grade",
  gradeCardLocked: "Locked",
  inactiveHint: "Inactive item: shown because it already has a price here. It can't be priced for more grades.",
  totalLabel: (grade: string) => `${grade} total`,
};

export const copyFees = {
  button: (term: string) => `Copy fees from ${term}`,
  buttonNoEarlier: "Copy fees from an earlier term",
  noEarlier: "There is no earlier term to copy from.",
  saveFirst: "Save or undo your changes before copying.",
  explainTitle: (from: string, to: string) => `Copy ${from} fees into ${to}?`,
  explain: [
    "Each grade's fees are copied across exactly as they were.",
    "Grades that already have fees in this term are left alone, so nothing you typed is overwritten.",
    "Locked (invoiced) grades are never changed.",
    "Inactive fee items are not copied.",
    "You can change any amount afterwards.",
  ],
  confirm: "Copy fees",
  copying: "Copying…",
  cancel: "Cancel",
  reportTitle: "What was copied",
  copiedTotal: (n: number) => (n === 0 ? "Nothing was copied." : `${plural(n, "fee")} copied.`),
  copied: (grade: string, n: number) => `${grade}: ${plural(n, "fee")} copied.`,
  skippedLocked: (grade: string) => `${grade}: skipped, its fees are locked because it has been invoiced.`,
  skippedHasFees: (grade: string) => `${grade}: skipped, it already has fees for this term.`,
  inactive: (grade: string, items: string[]) => `${grade}: ${items.join(", ")} not copied (inactive).`,
  failed: "The fees couldn't be copied. Please try again.",
  dismiss: "Close",
};

export const optIns = {
  classLabel: "Class",
  studentsCount: (n: number) => plural(n, "student"),
  student: "Student",
  tickLabel: (item: string, student: string) => `${item} for ${student}`,
  count: (n: number, total: number) => `${n} of ${total} ticked`,
  countsLabel: "Ticked in this class",
  noOptionalItems: "There are no active optional items yet. Add one on the Fee items page, choosing 'Only students who opt in'.",
  addItemsLink: "Go to Fee items",
  noClasses: "No students are in a class yet. Ask the school admin to place students in classes first.",
  noClassNote: (n: number) => `${plural(n, "student")} not in a class ${n === 1 ? "is" : "are"} not shown.`,
  howItWorks: "A tick is billed when invoices are generated, at the price set for the student's grade on the Term fees page. Ticks made after a student is invoiced go on next term's invoice.",
  saving: "Saving…",
  saved: (item: string, student: string, on: boolean) => (on ? `${item} ticked for ${student}.` : `${item} removed for ${student}.`),
  failed: (item: string, student: string) => `Couldn't save ${item} for ${student}. The box was put back.`,
};

export const skipReasons: Record<SkipReason, { label: string; fix: string }> = {
  inactive: { label: "Account is deactivated", fix: "If they are still at school, ask the admin to reactivate them." },
  no_class: { label: "Not in a class", fix: "Ask the admin to place them in a class, then generate again." },
  class_not_in_term_year: {
    label: "Class is not in this term's year",
    fix: "Ask the admin to move them to this year's class, then generate again.",
  },
  no_fee_table: { label: "No fee table for this grade and term", fix: "Set this grade's fees on Term fees, then generate again." },
  no_compulsory_fees: {
    label: "Fee table has no compulsory items",
    fix: "Add at least one fee that every student pays for this grade, then generate again.",
  },
};

export const generate = {
  readinessTitle: (term: string) => `Before you generate for ${term}`,
  readinessLoading: "Checking the fee table…",
  gradesPriced: (n: number) => `${n} of 11 grades have fees set.`,
  gradesMissing: (list: string) => `Not priced yet: ${list}. Students in these grades will be skipped until they are.`,
  allPriced: "Every grade has fees set.",
  whatHappensTitle: "What happens when you generate",
  whatHappens: (term: string) => [
    `Every active student in a class for ${term} whose grade has fees set gets one invoice.`,
    "Each invoice lists the grade's fees that every student pays, plus the optional items the student is ticked for.",
    "Students who already have an invoice for this term are left alone. Running it again is safe: nobody is billed twice.",
    "Once a grade is invoiced, its fees for this term lock. Correct a single invoice with an adjustment line.",
  ],
  start: (term: string) => `Generate invoices for ${term}`,
  confirmTitle: (term: string) => `Generate invoices for ${term} now?`,
  confirmBody: "This issues invoice numbers straight away. You can void an invoice later, but its number is never reused.",
  confirm: "Yes, generate",
  generating: "Generating…",
  cancel: "Cancel",
  failed: "Invoices couldn't be generated. Nothing was issued. Please try again.",
  reportTitle: (term: string) => `Done: ${term}`,
  created: "New invoices",
  already: "Already invoiced",
  skipped: "Skipped",
  nothingNew: "Nothing new to invoice: every eligible student already has an invoice for this term.",
  safeAgain: "Safe to run again: students who already have an invoice are never billed twice. Fix a skipped student, then generate again to bill just them.",
  byGradeTitle: "New invoices by grade",
  grade: "Grade",
  count: "Invoices",
  reasonsTitle: "Why students were skipped",
  reason: "Reason",
  students: "Students",
  whatToDo: "What to do",
  skippedListTitle: "Skipped students",
  student: "Student",
  unassigned: "No class",
  optInsNotPriced: (n: number) =>
    `${plural(n, "optional tick was", "optional ticks were")} not billed because that item has no price for the student's grade this term. Price it on Term fees, then void and regenerate those invoices or add an adjustment line.`,
  viewInvoices: (term: string) => `See invoices for ${term}`,
  runAgain: "Generate again",
};

export const invoiceList = {
  filtersTitle: "Find invoices",
  term: "Term",
  classLabel: "Class",
  allClasses: "All classes",
  status: "Status",
  statuses: { all: "All", open: "Open", voided: "Voided" } as const,
  search: "Search",
  searchPlaceholder: "Student name or admission no.",
  summary: (shown: number, total: number) => (shown === total ? `${plural(total, "invoice")}` : `Showing ${shown} of ${plural(total, "invoice")}`),
  billed: (amount: string) => `${amount} billed on open invoices shown`,
  number: "Invoice",
  student: "Student",
  className: "Class",
  total: "Total",
  statusCol: "Status",
  open: "Open",
  voided: "Voided",
  noneForTerm: (term: string) => `No invoices for ${term} yet. When the fees are set, generate them in one step.`,
  generateLink: "Generate invoices",
  noMatch: "No invoices match these filters.",
  clear: "Clear filters",
  view: (number: string, student: string) => `Invoice ${number} for ${student}`,
};

export const invoiceDetail = {
  back: "All invoices",
  notFound: "We couldn't find that invoice. It may have been typed wrongly.",
  billedTo: "Billed to",
  admission: "Admission no.",
  classLabel: "Class",
  term: "Term",
  issued: "Issued",
  issuedBy: (name: string) => `by ${name}`,
  linesTitle: "Charges and discounts",
  description: "Description",
  item: "Fee item",
  amount: "Amount",
  added: "Added",
  kind: { charge: "Charge", discount: "Discount" } as Record<InvoiceLineKind, string>,
  charges: "Charges",
  discounts: "Discounts",
  total: "Total due",
  print: "Print",
  printedHeading: "Agape Education Center",
  printedMotto: "Your future is here.",
  voidedTitle: "This invoice is void",
  voidedBy: (when: string, who: string) => `Voided on ${when} by ${who}.`,
  voidedReason: (why: string) => `Reason: ${why}`,
  voidedNote: "It stays on record but isn't owed. Its number is never reused.",
  adjustTitle: "Add an adjustment",
  adjustLead: "Invoices are never edited. To correct one, add a line: a charge adds to the total, a discount takes away from it.",
  kindLegend: "Type",
  kindHelp: { charge: "Adds to the total.", discount: "Takes away from the total." } as Record<InvoiceLineKind, string>,
  lineDescription: "Description",
  descriptionPlaceholder: "For example, Sibling discount",
  lineAmount: "Amount (KES)",
  lineItem: "Fee item (optional)",
  noItem: "None",
  inactiveItem: (name: string) => `${name} (inactive)`,
  addLine: "Add line",
  addingLine: "Adding…",
  lineAdded: "Line added. The total is updated.",
  descriptionRequired: "Describe this line, for example \"Sibling discount\".",
  amountRequired: "Type an amount.",
  lineFailed: "The line couldn't be added. Please try again.",
  voidTitle: "Void this invoice",
  voidLead: "Voiding cancels the whole invoice. It stays on record and its number is never reused. If it is the last open invoice for this grade and term, that grade's fees unlock so you can change them and generate again.",
  voidStart: "Void invoice…",
  voidReason: "Why is it being voided?",
  voidReasonHint: "Required. This is kept on the invoice for anyone who looks later.",
  reasonRequired: "Say why this invoice is being voided.",
  voidConfirm: (number: string) => `Void ${number}`,
  voiding: "Voiding…",
  voidCancel: "Keep invoice",
  voidFailed: "The invoice couldn't be voided. Please try again.",
  voided: "Invoice voided.",
  lineCount: (n: number) => plural(n, "line"),
};

/** How each payment method is named on screens and receipts. */
export const methodLabels: Record<PaymentMethod | "opening_balance", string> = {
  cash: "Cash",
  mpesa: "M-Pesa",
  bank: "Bank",
  cheque: "Cheque",
  opening_balance: "Opening balance",
};

/** Step 1 of recording a payment: find the student. */
export const studentSearch = {
  label: "Find the student",
  hint: "Type part of a name or the admission number.",
  placeholder: "For example, Amy Kamau or ADM-31",
  tooShort: "Type at least 2 letters.",
  searching: "Searching…",
  results: (n: number) => (n === 0 ? "No students match." : `${plural(n, "student")} found.`),
  more: (shown: number) => `Showing the first ${shown}. Type more of the name to narrow it down.`,
  noClass: "No class",
  /** The whole row is read out, so two pupils with one name can be told apart by ear. */
  pick: (name: string, admission: string, cls: string) => `Record a payment for ${name}, ${admission}, ${cls}`,
  failed: "The student search didn't work. Check your connection and try again.",
};

/** The selected student's account, shown before the amount is typed. */
export const accountSummary = {
  title: "Account",
  change: "Change student",
  admission: "Admission no.",
  classLabel: "Class",
  noClass: "Not placed in a class",
  owes: "Owes",
  inCredit: "In credit",
  settled: "Fully paid",
  creditNote: (amount: string) => `The school holds ${amount} for this student. It pays the next invoice issued.`,
  noInvoices: "No invoices yet. A payment now is kept as credit and pays the first invoice issued.",
  owingTitle: "Still owing, oldest first",
  termOwes: (term: string, amount: string) => `${term}: ${amount}`,
  statement: "Billed and paid so far",
  billed: "Billed",
  paid: "Paid",
  loading: "Loading the account…",
  loadFailed: "We couldn't load this student's account. You can still record the payment.",
};

/** Step 2: the payment itself. */
export const paymentForm = {
  title: "Payment details",
  amount: "Amount received (KES)",
  amountRequired: "Type the amount received.",
  method: "How was it paid?",
  methodHelp: {
    cash: "Notes and coins at the office.",
    mpesa: "Paybill or Send Money.",
    bank: "Deposit, transfer or standing order.",
    cheque: "A cheque handed in.",
  } as Record<PaymentMethod, string>,
  reference: {
    cash: "Reference (optional)",
    mpesa: "M-Pesa code",
    bank: "Bank reference",
    cheque: "Cheque number",
  } as Record<PaymentMethod, string>,
  referenceHint: {
    cash: "A cash book or slip number, if there is one.",
    mpesa: "The 10 letters and digits at the start of the M-Pesa message, for example SGK3H7Q2LX.",
    bank: "From the deposit slip or the bank statement.",
    cheque: "The number printed on the cheque.",
  } as Record<PaymentMethod, string>,
  referenceRequired: {
    cash: "",
    mpesa: "Type the M-Pesa code from the message.",
    bank: "Type the bank reference.",
    cheque: "Type the cheque number.",
  } as Record<PaymentMethod, string>,
  mpesaFormat: "An M-Pesa code is 10 letters and digits, for example SGK3H7Q2LX.",
  referenceTooLong: "That reference is too long (at most 60 characters). Type only the reference, not the whole message.",
  split: "This payment covers more than one child",
  splitHelp: "One M-Pesa or bank payment for brothers and sisters: record one receipt per child, each with its own amount and the same transaction total.",
  transactionTotal: "Whole transaction amount (KES)",
  transactionTotalHint: "The full amount on the M-Pesa message or bank slip.",
  transactionTotalRequired: "Type the full amount of the transaction.",
  transactionTotalBelow: "The whole transaction can't be less than this child's amount.",
  paidOn: "Date paid",
  paidOnHint: "Today unless the money arrived earlier.",
  paidOnRequired: "Choose the date it was paid.",
  paidOnFuture: "The date can't be in the future.",
  note: "Note (optional)",
  noteHint: "For the office only. Not printed on the receipt and never shown to the student.",
  pays: (amount: string) => `Pays ${amount} of what is owed.`,
  credit: (amount: string) => `${amount} more than is owed will be kept as credit for the next invoice.`,
  allCredit: (amount: string) => `Nothing is owed right now, so all ${amount} will be kept as credit for the next invoice.`,
  submit: (amount: string) => (amount ? `Record ${amount}` : "Record payment"),
  saving: "Recording…",
  fixErrors: (n: number) => `Please fix ${plural(n, "problem")} before recording.`,
  unknown: "We couldn't confirm the payment was saved (no answer from the server). Press Record again: it won't be recorded twice.",
  keyUsed: "A payment from this form was already saved, with different details, before the connection dropped. Check today's payments before recording again.",
  checkPayments: "Check today's payments",
  recordAsNew: "It's a different payment: record it",
  keyVoided: (receipt: string) =>
    `This form's earlier receipt${receipt ? ` ${receipt}` : ""} has since been voided. Press Record again to issue a new receipt.`,
  failed: "The payment couldn't be recorded. Please try again.",
};

/** The payments list. */
export const paymentList = {
  filtersTitle: "Find payments",
  newPayment: "Record a payment",
  from: "From",
  to: "To",
  today: "Today",
  thisMonth: "This month",
  method: "Method",
  allMethods: "All methods",
  status: "Status",
  statuses: { all: "All", open: "Open", voided: "Voided" } as const,
  search: "Search",
  searchPlaceholder: "Name, admission no., receipt or reference",
  badRange: "The From date is after the To date, so nothing can match.",
  summary: (shown: number, total: number) => (shown === total ? plural(total, "payment") : `Showing ${shown} of ${plural(total, "payment")}`),
  received: (amount: string) => `${amount} received`,
  voidedTotal: (amount: string) => `${amount} voided (not counted as received)`,
  oneStudent: (name: string | null) => (name ? `Only ${name}'s payments` : "Only one student's payments"),
  allStudents: "Show every student",
  byMethod: "By method",
  methodLine: (label: string, n: number, amount: string) => `${label}: ${amount} (${n})`,
  none: "No payments in these dates.",
  noMatch: "No payments match these filters.",
  clear: "Clear filters",
  receipt: "Receipt",
  date: "Date",
  student: "Student",
  methodCol: "Method",
  amount: "Amount",
  statusCol: "Status",
  open: "Open",
  voided: "Voided",
  /** `details` (date, amount, status) for cards, whose label replaces everything shown on them. */
  view: (receipt: string, student: string, details?: string) => `Receipt ${receipt} for ${student}${details ? `, ${details}` : ""}`,
};

/** The receipt, for the bursar and the student. */
export const receipt = {
  title: "Official receipt",
  number: "Receipt no.",
  date: "Date paid",
  receivedFrom: "Received for",
  admission: "Admission no.",
  amount: "Amount",
  inWords: "Amount in words",
  method: "Paid by",
  reference: "Reference",
  splitOf: (total: string) => `Part of one payment of ${total} shared between brothers and sisters.`,
  receivedBy: "Received by",
  paidTitle: "What this payment paid",
  paidInvoice: (invoice: string, term: string) => `${term} (invoice ${invoice})`,
  credit: "Kept as credit for the next invoice",
  nothingYet: "Nothing billed yet: kept as credit for the next invoice.",
  allocationNote: "Payments always clear the oldest balance first.",
  balanceTitle: "Account balance today",
  balanceOwes: (amount: string) => `${amount} still owing`,
  balanceCredit: (amount: string) => `${amount} in credit`,
  balanceSettled: "Fully paid",
  balanceUnavailable: "The account balance couldn't be loaded.",
  issued: (when: string) => `Issued ${when}`,
  thanks: "Thank you.",
  print: "Print receipt",
  back: "All payments",
  backStudent: "My receipts",
  another: "Record another payment",
  notFound: "We couldn't find that receipt. It may have been typed wrongly.",
  voidStamp: "VOID",
  voidedTitle: "This receipt is void",
  voidedBy: (when: string, who: string) => `Voided on ${when}${who ? ` by ${who}` : ""}.`,
  voidedReason: (why: string) => `Reason: ${why}`,
  voidedNote: "The money it recorded no longer counts towards the student's fees. Its number is never reused.",
  note: "Office note",
  voidTitle: "Void this receipt",
  voidLead: "Only void a receipt entered by mistake (wrong student, wrong amount, a cheque that bounced). It stays on record, its number is never reused, and the student's balance goes back up. Then record the payment again correctly.",
  voidStart: "Void receipt…",
  voidReason: "Why is it being voided?",
  voidReasonHint: "Required. Kept on the receipt for anyone who looks later. Never shown to the student.",
  reasonRequired: "Say why this receipt is being voided.",
  voidConfirm: (number: string) => `Void ${number}`,
  voiding: "Voiding…",
  voidCancel: "Keep receipt",
  voidFailed: "The receipt couldn't be voided. Please try again.",
  voided: "Receipt voided. The student's balance is updated.",
};

/** Student portal: My receipts. */
export const myReceipts = {
  title: "My receipts",
  lead: "A receipt for every fee payment the school has recorded for you. Open one to print it.",
  empty: "No receipts yet. When a payment is recorded at the office, its receipt appears here.",
  view: (receipt: string, date: string, amount: string) => `Open receipt ${receipt}, ${date}, ${amount}`,
  feesLink: "See my receipts",
};
