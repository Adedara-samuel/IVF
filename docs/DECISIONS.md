# Decisions

Choices made while building, including where the build deliberately differs from the original brief.

## Scope and data

1. **Server and database.** Data lives in PostgreSQL behind `app/api/*` (see ARCHITECTURE.md). The Zustand stores stay as the client's working copy, and a sync layer persists them. This kept every screen and business rule unchanged while moving storage, authentication and authorisation to the server. Each record is a `jsonb` row validated by the shared Zod schemas, which avoids maintaining a second relational schema.
2. **Lazy, deterministic seed.** `lib/seed/build.ts` uses a fixed PRNG (mulberry32, seed `20261008`). The same day always produces identical data, which is tested. Dates are relative to _today_. The seed module loads only on first visit or reset.
3. **Couple 2's embryo timeline.** The brief says "OCR done today-2d" but also lists D5 blastocysts and a transfer tomorrow. Those can't both be true biologically, so OCR is placed at today-5. The blastocysts are graded today, two are frozen today, and the single 4AA transfer is planned for tomorrow.
4. **Couple 12 has no episode yet.** Tonye and Preye Cookey are registered and on today's waiting list for a first visit. The front desk opens their episode from the patient file. Trying to register Tonye again triggers duplicate detection.
5. **Low stock is guaranteed.** Opening stock follows the brief. Seeded dispensing reduces it, and a quarterly count adjustment takes three drugs (Ovitrelle, Cabergoline, Leuprorelin) below reorder level so the alerts always have data. One Doxycycline batch is already expired; three batches expire within 60 days.
6. **Charges carry `paid`.** `chargeSchema` gains a `paid` amount so aging buckets and part-payments are exact. Payments are allocated oldest-charge-first, and surplus becomes account credit.
7. **Extended schemas.** No field was removed. Additions include: `allergies`, `branchId`; cycle `trigger`, `ocr`, `transferPlan`, `lutealSupport`, `betaHcg`, `plan`, `cancelReason`; procedure `addenda`; storage `label`, `ownerPersonId`; donor/surrogate `history`; request kinds `refund` and `file-reopen`; audit actions `approve`, `reject`, `dispense`, `sign`, `access-denied`, `break-glass`.
8. **Schema files.** Consent, request, staff, audit, notification, waiting-list and document schemas are grouped in `lib/schemas/admin.ts` rather than four tiny files. Everything is re-exported from `lib/schemas/index.ts`.

## UI

9. **shadcn/ui throughout.** Components are installed with the shadcn CLI into `components/ui` and imported everywhere: Form, Select, Dialog, Sheet, AlertDialog, Command, Popover, Calendar, Tabs, Table, Tooltip, Sonner and others. There are no native `<select>`, date, time or datalist controls.
10. **Date and time entry.** Dates use a shadcn `DatePicker`: type `DD/MM/YYYY` or pick from a `Calendar` popover with month/year dropdowns, and the value is stored as ISO `YYYY-MM-DD`. Times use a `TimePicker`: type `HH:mm` or choose from an hour/minute popover. Typing stays fast for clinical data entry; the popovers suit mouse users.
11. **Tailwind v4.** Tailwind 4 configures themes in CSS, so design tokens live in `app/globals.css` (`:root`/`.dark` variables mapped with `@theme inline`) instead of `tailwind.config.ts`. Token values follow Part 6 of the brief.
12. **Pointer cursor.** A global base-layer rule gives every interactive element (links, buttons, tabs, options, menu items, checkboxes, switches, selects) `cursor: pointer`, and disabled controls `not-allowed`.
13. **Status chips** pair colour with a dot and a text label, so meaning is never carried by colour alone.

## Tooling and versions

14. **Pinned to stable majors with good tooling support:** Next 16.4, React 19.3, TypeScript 5.9 (TS 7 lacked typescript-eslint support), TanStack Table 8.21 (v9's API is new), Zod 4, Zustand 5, Tailwind 4.3, framer-motion 12, Vitest 4.1, ESLint 9.
15. **Git.** The brief asked for a commit after each step. A local repository was initialised and two local commits were made before the product owner asked for no git use; there have been no further commits and nothing has been pushed. Husky + lint-staged are configured for whoever adopts the repository.

## Security

16. Security measures:
    - Passwords are hashed with scrypt and checked on the server.
    - Sessions use httpOnly cookies.
    - An account locks for 15 minutes after 5 failed sign-ins.
    - Every API write is checked against the user's role and re-validated.
    - Temporary passwords issued by an administrator are one-time and must be changed at the next sign-in.

    Still to do before clinical use: per-embryologist witness PINs (currently a fixed `4321`) and a real SMS or e-mail OTP provider for 2-step verification (currently an optional fixed code, `TWO_FACTOR_CODE`).

## Accounts

17. **Profile and passwords.** `/profile` is open to every signed-in user and shows their details read-only, so staff can't edit their own name, role, email or branch; that stays with Admin → Users. Password changes go through `lib/services/auth.ts`: Zod strength rules, a matching confirmation, and the new password must differ from the current one. The current password is not asked for, because the user is already signed in (client decision). The store keeps only a SHA-256 hash salted with the user ID (`rhv-ivf:credentials`), and that store is excluded from data export. Every change, failed attempt and admin reset is audited.
18. **Single site at Redemption City.** The clinic is Overcare IVF Centre, Redemption City, KM 46 Lagos–Ibadan Expressway, Mowe, Ogun State (`lib/config.ts`). The brief's second "Warri" branch was removed at the client's request. Branch support stays in the data model (`branchId` on people, episodes and visits), and the branch switcher and filters reappear automatically once more than one branch is configured. Patient home addresses are spread around Redemption City and the Lagos–Ibadan corridor.
19. **Branding.** The product is named **Overcare IVF** via `APP_CONFIG.name` and uses an inline Overcare wordmark. The existing `rhv-ivf:` browser storage prefix is retained to preserve data already saved in users' browsers.

## Platform, accounts and AI

21. **Tenancy in the browser.** Each hospital's stores are persisted under their own key prefix, resolved at read/write time by a scoped storage adapter (`lib/stores/core.ts`). Switching hospital is a full page load (`/h/<slug>`), so no store can carry one hospital's data into another. The default hospital keeps the original keys, so data already saved in browsers is preserved.
22. **Data version.** `DATA_VERSION` in `lib/stores/index.ts`: when saved demo data predates a change in what the seed contains (here, accounts), all data stores are reset together, so billing and accounts can never disagree. The settings store migrates its permission matrix instead of resetting it.
23. **Accounts reuse billing.** An automatic deduction is recorded as a normal episode payment with method `wallet`, plus an append-only ledger entry in the account. Every existing balance, aging report, receipt and statement keeps working unchanged. Returns of cancelled items are approved refunds with `destination: "wallet"`.
24. **Charge time = billing time.** Charges are raised when an item is ordered or prescribed (as before), so the deduction happens then. The pharmacy queue shows whether a prescription is already paid before dispensing.
25. **Fees never touch the patient.** A gateway payment credits the account with the full amount; Paystack and platform fees are recorded on a settlement row that reduces only what reaches the hospital's bank.
26. **Super admin on the same login page.** At the client's request, the platform owner signs in on the normal login form and is never listed among the demo users. The credential is checked against a SHA-256 hash, so the password is not in the source.
27. **Demo AI is rule-based.** The client chose a built-in, offline assistant for the demo. It is deterministic (safe in front of an audience), uses the same selectors as the screens, respects role permissions and refuses clinical decisions. The answer format (text, list, table, draft, links) is the contract a live LLM backend would return.
28. **Subscription status is derived, not stored.** Only the paid-up date and a manual-suspension flag are stored; active, grace, read-only and suspended are computed. Nothing has to be switched on or off by hand.

## Performance

20. **Lighthouse vs real measurement.** In a production build, Lighthouse (desktop, simulated throttling) scores accessibility 96–97 and best practices 100. Performance scores in the 40s–60s, held down by an estimated total blocking time of 2–5 s. Direct measurement in Chrome with a long-task observer shows real blocking time of **13–190 ms per page on a desktop CPU**, and 0.3–1.3 s under 4× CPU throttling. The remaining cost is React rendering the client-rendered pages after hydration; a client-only, localStorage-backed design can't paint server-rendered content.

    Done so far: charts lazy-loaded, seed code-split and only built on first visit, tables virtualised above 200 rows. The next step, if needed, is server components for static chrome and deferring below-the-fold panels.
