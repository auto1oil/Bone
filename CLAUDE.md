# Bone — working agreement

## Ship both halves, every time

A change is only done when **both** halves are delivered:

1. **Code** — committed and pushed.
2. **Database** — any schema/policy/function change applied in Supabase.

The assistant **cannot run SQL** against the database; only the user can, in
the Supabase SQL editor. So for anything that touches the DB:

- Put the change in `supabase-setup.sql` (idempotent: `if not exists`,
  `create or replace`, `drop policy if exists`). The whole file must stay safe
  to re-run — re-running it applies every accumulated change at once.
- **Also** paste the exact SQL into chat as a copy-paste block (mobile-friendly:
  no `<`/`>` tokens the editor mangles, no `alias.id` forms).
- One-off destructive changes (drops, backfills) go in `migrations/` as a
  numbered file, never into `supabase-setup.sql`.

### Verify the DB side — don't assume it ran

After giving SQL, give a one-line verification query and ask for the result.
Don't call the task done until the count proves it, e.g.
`select count(*) from public.work_orders;`

### When the user says "it didn't show up"

Check in this order and report which one it was:
1. Is the code actually pushed and deployed?
2. Is the SQL applied? (verification query — usually the gap.)
3. Is the PWA showing a cached bundle? (hard-refresh / reopen.)

## Repo facts

- This app is a sister of Stallion Tank, stood up from that codebase per
  `docs/new-app-clone-playbook.md`; the funding-app contract is in
  `docs/funding-app-connection-handoff.md`. Own repo, own Supabase, own Vercel,
  own QuickBooks; the funding app is the only shared service and this app's
  identity there is `BRAND.slug` in `lib/brand.ts`.
- `lib/brand.ts` — the company's name, legal name, address, phone, email,
  domain and funding `source`. Nothing else carries identity, except the
  logo: `public/brand/bone-logo.png` (screens), `bone-mark.png` (tab icon),
  `bone-icon.png` (home-screen icon) and `lib/brand-logo.ts` (the same logo
  inlined as a PNG for the ticket and invoice PDFs). Replace all four
  together.
- `lib/truck-types.ts` — the TYPE OF TRUCK list from the Bone paper pad and
  the 28-load-line limit (two columns of fourteen).
- `lib/ticket-pdf.ts` — the haul ticket PDF, laid out to mirror the Bone pad.
- The haul ticket follows the dispatch spec: one driver's day on one job,
  on one ticket. `components/WorkOrderForm.tsx` has two layouts. Crews
  (driver, mechanic, labor, hauler side) always get the **driver view**;
  office and admin get the full form with a toggle.
  - **Start now, pick the job later.** A ticket can be started, stamped and
    photographed with no job. The job picker (top of the ticket, amber when
    blank) lists orders running on the ticket's day (`runsOn`), refreshes when
    the driver returns to the app, and saves at once. The job is required to
    finish. Once a ticket is in, only the office moves it to another job.
  - **The server owns the job's facts** (`lib/ticket-rules.ts`): on a Bone
    crew ticket the job number, addresses, rate, rate unit, travel and
    minimum hours are written from the order (`jobFacts`), never from the
    request, and the pick is checked (`jobPickProblem`: open, date in range).
  - **One open ticket a day**: a Bone crew POST that finds their draft for
    that date returns it instead of making another.
  - **Quarter hours** (`lib/quarter.ts`): `arrived_at` rounds UP to the
    quarter (`ceilToQuarter`, owner's rule); `start_at`, `stop_at`,
    `driver_start_at`, `driver_end_at` round to the nearest. Both
    work-order routes round what they're sent. The time clock is exact
    (never rounded), and each load's four stamps stay to the minute.
  - **The time boxes** at the top of the driver view: Day start (the time
    clock, `SelfClock variant="box"`, Bone's own crew only, never on a
    ticket), Job start (Arrived at job), First load in, Last unload out.
  - **Arrived at job** (`work_orders.arrived_at` + lat/lng/accuracy): one
    tap in the driver view, saved at once with the fix after; typed when
    forgotten (no fix). It prints as START on the Bone ticket and as
    "Arrived at pit/job" on Custom Trucking's. **It is the ticket's start:**
    hours run from it to the last Unload out (the PATCH submit and the
    driver view both use `arrived_at ?? first Load in`). The time clock is
    the office's record and never prints on a ticket.
  - **From the order**: `jobFacts` also carries `dropoff_address` (a map pin
    on the driver view) and `dispatch_notes` (from `job_orders.driver_notes`:
    shown on the ticket screen, never printed; office-only to write). The
    ticket's `notes` are the driver's and print. A hauler load's notes go to
    `dispatch_notes`. The order's own `notes` are office-only and are not in
    the hauler's order window.
  - **Materials**: `material_types` (office/admin keep it on Tickets >
    Setup); `MaterialPicker` on the ticket and on every load, with "Other".
  - **Driver view also has**: Signed out (loaded/empty), the driver's own
    signature, and "Open the ticket PDF" (opens the PDF itself, no share
    sheet).
  - **Loads**: four taps each (time saved at once, GPS after), a BOL photo
    per load (`ScanButton` kind `bol` reads ticket number and net tons),
    Undo by tapping a stamp, **Edit times** to type them (marked ✎ in
    `work_order_loads.typed_stamps`, in order, no GPS).
  - **Paper copy** (`work_orders.paper`): photos of the paper ticket
    (`ticket_photo_path`, `short_ticket_path`) plus typed totals
    (`ticket_number`, `paper_hours`, `paper_loads`, `tonnage`) instead of
    stamps. Offered on the Start screen and while no load is stamped.
  - **Finish day** is refused (`finishProblem`, client and PATCH route)
    unless: a job is picked; at least one load with a Load in and an Unload
    out, or on paper one photo; every load has its BOL photo. The foreman's
    signature is optional to finish; the audit flags a ticket without one.
    On a crew submit the route re-derives start/stop from the loads.
  - **Hours**: `truckHours` (first Load in → last Unload out, or the paper's
    typed hours) − down time + travel + extra (`totalHours`); an hourly job
    bills at least the order's `min_hours` (`billableHours`).
  - **Ticket number**: `work_orders.ticket_no` from a sequence, shown as
    `HT-<n>` (`ticketLabel`) — the app's own reference. `ticket_number` is
    the paper pad's own number, typed on a paper copy.
  - **Form number** (`work_orders.form_no` + `form_no_format`, shown by
    `formNumber`, and by `ticketLabel` as `#n` — HT-n is only `htLabel`, the
    internal reference used by history and paper-clash links): each ticket
    form has its own run, continuing its paper pad (`ticket_form_counters`,
    seeded once). The `assign_form_no` trigger hands it out the moment a
    ticket exists (drafts too, so the driver sees it from the first tap), re-numbers on a change of form,
    never repeats a number on a form, skips a number a paper copy of that
    form was uploaded with, and discards any `form_no` a request sends. The
    office moves a counter on Tickets > Setup (Skip / Start here, to hold
    paper sheets back). A paper copy typed with a number another ticket on
    the form already has is never allowed to move that ticket: the trigger
    marks the copy (`paper_dup`, `paper_dup_of`) and `formNumber` shows it
    as `<sheet>-P`; the audit and both ticket pages flag it. It prints
    where the pad prints its number; `formNumberText` knows each pad's
    style (Bone six digits, Custom Trucking `2023-` + four).
  - **PDF**: the ticket page, then the BOL photos six to a page captioned
    "Load N – Ticket #…" (or the paper photos, one a page).
  - **Ticket forms** (`lib/ticket-formats.ts`, `lib/ticket-forms/`): a
    ticket prints on Bone's own layout or on a customer's form
    (`work_orders.ticket_format`: custom_trucking, arise, whitaker, uhb, osm,
    sunroc; null = Bone). The order names the job's form (`job_orders.ticket_format`)
    and it flows to the ticket on create, job pick and dispatch; the driver
    or office can change it. Each form is one file exporting `ROWS` and
    `draw(pen, data)` over the shared `kit.ts`; `drawCustomerForm` builds the
    data and paginates. The format changes only the PDF, never hours or
    billing. To add a form: a key in `TICKET_FORMATS`, a file, a line in
    `lib/ticket-forms/index.ts`.
  - **Audit** (`components/AuditQueue.tsx`): `loadFlags` marks loads missing
    a time or a BOL photo, and typed times.
  - **Approve only**: the audit and the ticket's office buttons can approve
    without invoicing (`/approve` with `invoice: false`); the ticket keeps a
    Send Invoice button (`/invoice` route) for later.
  - **History** (`lib/ticket-events.ts`, `work_order_events`): every route
    that changes a ticket logs a line (who, when, detail) with the service
    role, best-effort. Read-only to office/admin and the ticket's submitter;
    no client writes. Shown at `/work-orders/history` and on the ticket
    (`components/TicketHistory.tsx`). Add a `logTicketEvent` call to any new
    route that moves a ticket.
  - **Reminders** (`lib/ticket-reminders.ts`): `/api/cron/ticket-reminders`
    runs hourly; 6–11 PM yard time (America/Denver) every started open
    ticket gets a push, and at 6 AM the ones left overnight. The office's
    "Remind now" is `/api/work-orders/[id]/remind`. `FinishTicketReminder`
    is the full-screen prompt in the crew layouts.
  - **Orders stay open until the office closes them** — the owner's
    exception to the spec. Nothing auto-completes an order; don't add it.
- Audit and invoicing: the audit queue (`components/AuditQueue.tsx`) opens
  each ticket as order-on-the-left, haul-ticket-on-the-right, with **Send
  Invoice**. That is the office approval (`/approve` route, unchanged rules);
  what invoices is decided by `quickbooksConnected()` in `lib/invoices.ts`:
  connected → the QuickBooks path as before; not connected → Bone's own
  invoice (`createTicketInvoice`): a `ticket_invoices` row numbered from
  `ticket_invoice_seq` (INV-<n>), a PDF (`lib/invoice-pdf.ts`: invoice page +
  the ticket PDF) in `work-tickets/invoices/`, the ticket set to `invoiced`
  with `invoice_no`, and an email to `businesses.email` through Resend
  (`lib/email.ts`; needs `RESEND_API_KEY` and `INVOICE_FROM_EMAIL`). Both
  paths bill through `resolveTicketBilling` (the order's customer rate, unit
  and minimum — never a browser number). A failed email never undoes the
  invoice; a failed invoice never undoes the approval. `ticket_invoices` is
  written only by the server; office and admin read it. The **Invoices** tab
  (`app/work-orders/invoices`) lists, opens, re-sends and — admin only,
  `/api/invoices/[id]/void` — voids. The office may set a customer's billing
  email through `/api/businesses/[id]/email` (the record is otherwise admin).
- Order status: Open, Complete, Cancelled. "Active" was folded into Open;
  the value is still accepted on old rows and reads as Open.
- Dispatch to Bone's own drivers: the order page's "Send to Bone drivers"
  (`components/AssignDrivers.tsx`) posts to `/api/job-orders/[id]/assign`,
  office/admin only, which makes one draft ticket per driver from the order
  (`submitted_by` and `assigned_to` = the driver, so it's theirs), skips a
  driver already on that order that day, and sends a bell notification and a
  push. Only Bone's active driver/mechanic logins (no `hauler_id`) can be
  picked. Taking a job back deletes the untouched draft, so it is admin only.
  Lessors still get orders through hauler loads.
  The send carries a start time (`work_orders.report_time`, per driver or
  for the whole send, shown on the driver's home card, ticket and push) and
  the job's travel time, which is saved back to the order.
- Travel vs waiting: `travel_hours` is the office's number per job (order →
  ticket); a crew member can't change it on a ticket that has an order (both
  work-order routes enforce it). The driver's waiting time is `extra_hours`.
  `totalHours` = truck hours − down + travel + extra.
- Live progress to the funding app: `sendTicketProgress` in `lib/factoring.ts`
  posts an in-progress preview of a ticket to `{base}/progress` — only for a
  hauler whose link is `linked`, only while the ticket is open, only when
  something changed. Pinged from the form and the load lines, swept every
  five minutes by `/api/cron/factoring-progress`. Contract:
  `docs/funding-app-progress-spec.md`.
- Place check: `runPlaceCheck` in `lib/place-check.ts` measures every load
  stamp's GPS fix against the job's pit (order `pickup_address`) and site
  (`dropoff_address` or `job_address`), within 1,000 feet (the owner's
  number; `lib/place-radius.ts`, changed by an admin on Tickets > Setup,
  which stores app_settings `place_check_radius_m` in metres; shown in feet
  via `lib/distance.ts`), and stores the result
  in `work_orders.place_check`. Runs after each stamp and each save; the audit
  flags any `off` stamp and any ticket with no fixes. Addresses are geocoded
  once into `geocode_cache` by `lib/geocode.ts` (Nominatim, then US Census;
  keyless). A pasted map pin link is read for its coordinates
  (`resolveMapLink`): redirects are followed by hand and only across the
  `MAP_HOSTS` allowlist, because a pit address can be typed by any ticket
  filer — keep that list closed, and don't read the page body (Google's
  default map is centred on Kansas). It never blocks a save, submit or approval.
- Fleet tab (`app/fleet`): Bone's own fleet program, built in-app with its
  own tables (`fleet_vehicles`, `fleet_trips`, `fleet_fuel`,
  `fleet_maintenance`, `fleet_documents`; files in the `fleet-docs` bucket).
  Trucks → trips with odometer and miles by state → fuel by state → the IFTA
  quarter summary (`iftaSummary` in `lib/fleet.ts`). Bone staff only
  (`is_bone_staff()`): drivers log their own trips and fuel, office/admin
  edit everything, only admin deletes. Lessors' logins never see it.
  Scanning: `/api/fleet/scan` reads a photo already in `fleet-docs`
  (registration card, fuel receipt, shop bill) with Claude vision and returns
  the fields in `lib/fleet-scan.ts`; `components/ScanButton.tsx` uploads,
  calls it and hands the form the fields plus the photo's path. Needs
  `ANTHROPIC_API_KEY` on Vercel; without it the button explains and the
  forms still work by hand. The scan is a suggestion, never a save.
- The user guide is `public/user-guide.md`: served in-app at `/help` (the
  nav's ? links to the role's section by heading slug) and the source of the
  PDF. Keep it in step with features.
- `supabase-setup.sql` — the canonical, re-runnable schema.
- `migrations/` — one-off SQL for projects converted from the old Auto 1
  Dispatch schema. Never needed on a fresh project.
- After any deploy the user may need to hard-refresh / reopen the PWA.
- Before pushing: `npx tsc --noEmit && npm run build`.

## Screens fail closed — keep them that way

What a screen shows is decided from `/api/me` (the server's reading of the
sign-in cookie), never from the browser's Supabase client: on a phone whose
in-browser sign-in has stalled that client answers nothing, and "no answer"
once meant the full Bone tab bar and the office's ticket form for a hauling
company's driver.

- `NavBar`: a driver gets the two-tab hauler-driver nav until the server
  says they are Bone's own. `WorkOrderForm`: the full form only for a login
  the server names office/admin; no answer draws no ticket at all.
- The routes are the boundary, not the form: for anyone but the office,
  both work-order routes drop `TICKET_LINK_FIELDS` (customer, company, load
  link, dispatch time), a hauler-side login can never set `order_id`, and on
  a ticket tied to a job its `ORDER_LOCKED_FIELDS` (job, pit, rate) are
  dropped too. Bone crew's job facts are written from the order.
- The browser client runs without `navigator.locks` (`lib/supabase-browser.ts`)
  so a frozen tab can't strand every query; sign-out goes through
  `lib/sign-out.ts` and `/api/auth/sign-out`, which can't stall.
- A hauling company's people: role `hauler` (the company) or `driver` with a
  `hauler_id` (its driver). Either the company adds its drivers itself, or an
  admin sets "Drives for" on Users. `migrations/006` repairs logins that lost
  the link; Users shows them in a red box.

## Approvals are server-side — keep them that way

RLS decides **who** can write a `work_orders` row; it cannot decide **which
columns**. Every status move therefore goes through
`app/api/work-orders/[id]/approve/route.ts`, which checks the caller's role and
writes only that role's own approval columns with the service-role client.

When adding anything to the approval chain:
- Never let the browser set `status`, `*_approved_by`, `*_approved_at`, or the
  `qb_*` columns directly — `pickEditable()` in `lib/work-orders.ts` is the
  allowlist for what a client may write.
- Nobody approves a ticket they submitted; a contractor only touches their own
  crews' tickets.

## Admin-only boundaries (owner's rules — keep them)

"Admin" means `admin` or `master_admin` (`is_admin()`); `office` is not admin.
Each rule is enforced server-side (route check and/or RLS), never only in UI:

- **Invoices**: edit, void, re-attach PDFs — admin-only QuickBooks routes;
  voiding one of Bone's own invoices is admin only too.
  Field staff may update an `orders` row only in its delivery columns
  (`guard_order_columns` trigger); everything else on an order is admin.
- **Tickets**: office reviews, edits, approves, invoices; **deleting** a
  ticket is admin only (plus a crew member's own unsubmitted draft). An
  approved ticket stays editable by office/admin and each edit is logged
  (`edited`, with what changed). An **invoiced** ticket is refused by the
  PATCH route (photo attachments aside): an admin voids the invoice first
  (`/api/invoices/[id]/void`, also the ticket page's "Void invoice to edit"),
  which puts it back to Approved. The DELETE route takes a reason past a
  draft, voids a live Bone invoice with the ticket, logs `deleted`, and
  refuses a ticket invoiced in QuickBooks or already sent to the funding app.
- **Hauling companies' time clock**: their drivers clock in from My
  Tickets / the ticket like Bone's do, but they are kept off Bone's board
  (`/admin/hours` lists `hauler_id is null` only). The company sees its own
  people at `/hauler/time-clock` and saves PDF time cards through
  `/api/haulers/time-cards` (role `hauler` only, own company only, read with
  the service role). A company can add its own office login (role
  `hauler`) as well as drivers through `/api/haulers/drivers`.
- **Load offers** notify the company's `hauler` logins only; a driver hears
  when the company assigns them (`/assign`, which re-sends on a repeat).
- **Hours / time clock**: employees clock themselves via
  `/api/time-clock/self` and may log `hours` rows (Bone's own drivers from
  anywhere, position recorded; shop staff inside a work site once one
  exists, or when flagged remote); only an admin edits or
  deletes hours, edits or deletes clock sessions, or clocks someone else in
  or out (`time_clock own` is select-only).
- **Users**: adding users, setting roles, resetting passwords — admin routes.
  `profiles.hauler_id` is kept for role `hauler` (the company's login) and
  role `driver` (that company's driver: two tabs, no Bone data); a driver
  with no `hauler_id` is Bone's own. Any other role clears it.
  The one exception is a hauling company adding its own drivers via
  `/api/haulers/drivers`. Public sign-up must stay OFF in Supabase Auth.
- **Money**: customer rates and hauler pay rates are office + admin; haulers
  never read `job_orders` — nor do their drivers (role `driver` with a
  `hauler_id`); the read policy requires `my_hauler_id() is null`. The same
  goes for the customer directory (`businesses_staff_read`, and
  `/api/staff/customers`, which reads with the service role): Bone's own
  staff only. A hauler-side login gets the customer's name on its own ticket
  from the ticket routes (`lib/ticket-customer.ts`) and nothing else, and
  `/driver/*` turns a hauling company's driver back to `/tickets`. The one window is `/api/haulers/loads/[id]/order`,
  which hands a hauler its own load's job details with `rate` and
  `fuel_surcharge` left out (keep that column list closed). There is no
  employee pay data in this app.

## Money is recomputed, never trusted

Hours come from `start_at`/`stop_at` (or a paper copy's typed hours), less down
time, plus travel and time waited, with the job's minimum on an hourly job;
the amount is that (or tonnage, loads, or the day) × the ticket's rate. On a
Bone crew ticket the rate itself is written from the order by the server. The client shows the
math live, but `lib/work-orders.ts` recomputes it server-side before invoicing.
Don't add a code path that bills a number posted from the browser.

## QuickBooks

- `lib/quickbooks.ts` holds OAuth + the invoice primitives; `lib/work-orders.ts`
  builds the work-order invoice; `lib/quickbooks-invoice.ts` handles the
  customer-order (shop) invoice.
- The item every ticket bills against is an `app_settings` key
  (`work_order_qb_item_id`), picked on **Work Orders → Setup**.
- A failed QuickBooks call must never roll back an approval — leave the ticket
  approved and let the office retry the invoice.
