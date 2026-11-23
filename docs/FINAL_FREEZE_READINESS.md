# Final freeze readiness — 2026-11-23

**READY TO FREEZE** for the existing local demo scope. No reproducible P0/P1 remains
in the checks below. This is not production SMTP/payment or unlimited capacity certification.

V6 reference: `a4637d2289031fd6bff9e4308fafdb8f541b92f2`. At takeover, fetch found
teammate commit `22301000b668b02ecc2b55f2279f71b82943c57f` on main. The clean local
branch fast-forwarded to it before edits. Its project cleanup is preserved, including
the removed historical handover/reports and unused Hotel modules; they are not restored.

| Acceptance area | Result | Evidence |
|---|---|---|
| UI A: Admin → Room → Customer | PASS | Actual Admin status selector sets MAINTENANCE, direct SQL probe confirms it, Customer reload excludes the room and disables booking. Restoring AVAILABLE persists and enables booking again. |
| UI B: Customer → Booking → Admin | PASS | Actual Customer checkout creates a SQL pending hold visible in Admin. After OTP, Admin sees CONFIRMED, cancels through its existing button, SQL journal retains all transitions, and Customer reload shows that same booking cancelled. |
| UI C: Payment → Booking → Notification | PASS | Real sandbox OTP yields one SUCCESS payment and a confirmed E-ticket before the Admin cancellation. OTP/BOOKING_CONFIRMED/PAYMENT_SUCCESS/BOOKING_CANCELLED records are SENT, owned by the booking account and visible in personal history. Raw OTP is hashed/masked. |
| Room Service | PASS | CRUD/type protection, batch atomicity, inventory counter, availability/capacity/overlap/expiry, ownership/auth and SQL concurrency regressions; UI status propagation above. |
| Notification Service | PASS | Real consumer and REST event identity, owner history/read/delete, escaped content, retry/failure/DLQ regressions; actual Payment event replay adds zero rows or mock emails. |
| Docker | PASS on supported host | Nine source images build with the documented recovered-base/legacy-builder path; changed Notification image rebuilt/deployed after the fix. Eleven long-running containers healthy; initializer exit 0. Six database table row counts and durable queue names survive isolated SQL/RabbitMQ restart. |
| Architecture Diagram | VERIFIED after minimal corrections | Existing diagram retains Gateway, six service/database ownership boundaries, RabbitMQ, HTTP dependencies and REST fallback. Room route label now includes hotel room-types; confirmation contract now documents Admin JWT as well as internal authentication. |

## Defects closed

1. **Missing Booking confirmation notification:** the producer sends Decimal strings
   such as `"2200000.00"` and `"1000000.00"`; the template called `int(string)`, raised
   ValueError and sent the valid event to DLQ before creating its notification.
   Both total and room-price formatting now parse Decimal directly without float
   conversion. Invalid/non-finite amounts still fail. A callback/SQL/mock-delivery
   regression verifies rendering and replay dedup; the real UI/event flow now passes.
2. **Expired regression fixtures:** five price-trust cases started failing at date
   validation because their fixed November 20 check-in was in the past. Fixtures now
   use future-relative dates with the same two/three-night stays. Price tampering,
   missing/wrong-hotel/unavailable rooms and total/tax assertions are unchanged.
3. **Stale architecture contract:** corrected the two documentation points above.
   No new business workflow, UI, service topology or messaging architecture was added.

## Transaction and concurrency evidence

| Real isolated test | Result |
|---|---|
| Two simultaneous room creates plus batch conflict | Counter equals seven physical rows; conflicting batch inserts no partial row |
| Two requests booking the same room/dates | Exactly one winner; no overbooking |
| Two payment retries with the same idempotency key | One transaction reused |
| Concurrent synthetic REST/broker event | One notification record and one mock email |
| Actual UI Payment event: two REST + two RabbitMQ replays | Same existing notification; zero additional rows/emails |

Bounded read probe: `GET /api/v1/rooms/available` through Gateway → Room → Booking,
using the new one-room fixture, future dates, one warmup and these measured batches:

| Concurrency | Requests | Success / failure | Server errors | Mean latency (ms) | p95 (ms) |
|---:|---:|---:|---:|---:|---:|
| 1 | 1 | 1 / 0 | 0 | 40.25 | 40.25 |
| 10 | 10 | 10 / 0 | 0 | 129.42 | 160.02 |
| 20 | 20 | 20 / 0 | 0 | 222.12 | 329.70 |

**31/31 succeeded**, zero transport/server errors. Room/type row counts and inventory
sum are unchanged. These are small-fixture observations, not a fabricated SLA,
long-running soak test or production throughput estimate.

## Final regression

| Check | PASS | FAIL |
|---|---:|---:|
| Python unittest cases (79 V6 + 2 new Notification cases) | 81 | 0 |
| Additional standalone Gateway contract script | 1 | 0 |
| Frontend API-client cases | 7 | 0 |
| Docker API/integration groups (24 baseline + 4 freeze evidence groups) | 28 | 0 |
| Chrome Golden Flow/navigation/cross-service checks | 14 | 0 |
| Existing lifecycle API groups | 8 | 0 |
| Existing Admin UI mutation checks | 9 | 0 |
| Measured read requests | 31 | 0 |

Python compilation, both frontend typechecks/lints, builds, and content/security checks
pass. Lint retains **7 Customer + 3 Admin image optimization warnings, zero errors**;
no checks are disabled. Counts mix unit cases, integration groups and requests, so
they are reported separately. No further feature/optimization work follows this gate.

## Reproduction, preservation and limits

Use the existing [Docker runbook](DOCKER_RUNBOOK.md) to start the isolated stack and
install the ignored Playwright dependency. Then:

```powershell
python test/run_offline_regressions.py
python test/run_isolated_acceptance.py --allow-test-writes --docker --browser --freeze
python test/check_freeze_evidence.py load
python test/run_functional_closure.py
node test/check_admin_actions.cjs
python test/check_isolated_persistence.py
```

SQL assertions/writes are guarded by acceptance port 11433 and the actual container
hostname; browser endpoints use 13000/13001/18080. Only newly created test fixtures
are mutated. Original booking **28 / BK-202611-68F1D3** and related records are not
accessed or changed. Existing databases, dotenv credentials and volumes are preserved.
No actual SMTP delivery, real payment, storage cleanup, force-push or official tag.

Remaining limits: clean Linux/default BuildKit **NOT VERIFIED**; this host uses its
documented legacy-builder recovery path. Images/fonts/media remain blocked in this
browser run (V6's separately authorized QR check remains historical evidence).
SMTP/SQL crash-window duplicates, lack of a transactional outbox, and operator
reconciliation of Payment `SYNC_FAILED` remain existing design limits. Previously
dead-lettered test messages are preserved; they are not silently deleted/replayed.

Runtime receipts and detailed evidence remain ignored under `logs/freeze-*`, plus
the existing runner result JSON files. Only reusable tests, the minimal source fix
and necessary documentation belong in Git. Main synchronization uses a normal
commit/push; exact post-push local/remote hashes and clean-tree status are recorded
in ignored `logs/freeze-release-receipt.json` and the final response, avoiding a
self-referential commit hash inside this document.

## Admin UI polish (2026-11-23)

**UI/UX acceptance: PASS** within the rendered routes/states below. Starting main
was clean at `cacfc5bdd59b6ac952db8dcc8c261b7da4559c88`; fetch confirmed no teammate
divergence and no existing tags to move. The original freeze evidence above remains
historical. Backend, API contracts, shared packages and Customer source are unchanged.

| Area | Result / verified scope |
|---|---|
| Admin Dashboard | PASS: `/login`, `/`, `/Users`, `/Hotels`, `/Rooms`, `/Bookings`, `/Payments`, `/Notifications` |
| Customer Web | PASS: unchanged homepage at three widths and actual booking/OTP/history Golden Flow |
| Responsive | PASS: 1440, 768 and 390 px; contained table scrolling, drawer navigation and all 11 existing dialog types at each width |
| Browser interactions | PASS: login/role rejection/logout; 422/duplicate/IPN errors; keyboard sort/focus/Escape; pagination, empty/loading/retry; existing mutations and direct SQL verification |

### Closed audit findings and implementation

- Notification's document overflow was **134 px at 768** and **512 px at 390**.
  The shell/page sizing and reusable labelled, keyboard-focusable table regions now
  contain horizontal scrolling. Sticky action columns remain available on small screens.
- Replaced the wrapping blue top navigation with a LuxeStay sidebar, clear active
  route, breadcrumb/header, account/logout and accessible mobile drawer. Added skip
  navigation and consistent page headings/actions to all management routes.
- Standardized Admin tokens, spacing, typography, indigo primary actions, neutral
  surfaces, control/focus styling and Vietnamese room-state labels. Critical numeric
  columns use aligned, tabular figures. Existing enums and handlers remain intact.
- Reused one Dialog for the existing 11 detail/create/confirmation views: labelled
  modal semantics, inert background, scroll bounds, focus trap, Escape and focus return.
  Controls/labels are associated; table sorting is keyboard-operable. Stale table
  actions are disabled during the existing search debounce/load, preserving context.
- **Reproduced functional defect:** short username submission returned a real HTTP
  422; rendering raw structured `detail` caused React error 31. User/Room/Booking/
  Payment feedback now uses the API-client's already-normalized `ApiError.message`.
  Failed forms retain entered values and show inline text; toast layering no longer
  covers modal actions. Real 422, duplicate 400 and unknown-IPN 404 cases pass.
- Overview prioritizes four actual API-backed KPIs, account/booking summaries and
  the existing chart. Unsupported analytics are one compact note; partial account
  distributions are identified. Series colours retain meaning, while legend text
  has separately measured readable contrast. No placeholder metrics were introduced.
- Login uses the existing LuxeStay identity, labelled/autocomplete inputs and readable
  errors. Removed the nonfunctional remember-me checkbox and visible seed credentials;
  the existing login/token/role rules are preserved.

### Evidence and reproduction

Final checks: **71 visual/responsive/interaction checks**, **9 actual Admin mutations**
with state verified directly in **six acceptance SQL databases**, **7 API-client cases**,
**28 Docker integration groups** and **14 browser Golden Flow/cross-service checks**.
Legend text measures **5.73:1** against its white card at all three widths. Admin typecheck,
lint, production build, Docker rebuild/start and final health pass: **11 healthy containers**
and initializer exit 0. Lint retains only the
**3 existing image optimization warnings**, zero errors and no disabled rules.

```powershell
node test/check_admin_visual.cjs
node test/check_admin_actions.cjs
python test/run_isolated_acceptance.py --allow-test-writes --docker --browser --freeze
```

The visual runner explicitly injects one read delay/failure to test loading/error/
retry; successful business responses and the negative 422/400/404 responses are real.
The mutation runner creates its own fixtures and calls `check_admin_ui_persistence.py`
to verify User/Hotel/Room/Booking/Payment/Notification rows. Original booking **28**
and its related records remain untouched; all writes use isolated acceptance data.

Before/after PNGs and receipts are intentionally local, ignored artifacts under
`logs/ui-polish/`. Representative pairs: `before-overview-1440.png` /
`after-overview-1440.png`, `before-Notifications-390.png` /
`after-Notifications-390.png`, and `before-login-390.png` / `after-login-390.png`.
All routes and dialog combinations have after screenshots. `visual-results.json`
records the checks; `accepted-actions.log` records actual mutations and SQL evidence.

Remaining verification limits: external images/fonts/media are blocked in browser
QA; this does not certify their network availability. Docker is verified on the
existing recovered-base/legacy-builder host; clean Linux/default BuildKit remains
NOT VERIFIED as above. No identified P0/P1 remains in the audited UI scope.

Changes are selectively committed and normally pushed to main after this gate.
Exact post-push commit/remote equality and clean working tree are recorded in the
final response and ignored `logs/ui-polish/release-receipt.json`. Historical tags,
databases, volumes and dotenv files are preserved.
