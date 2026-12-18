# Campus360 – Integrated Campus Classroom & Maintenance Management System
## Implementation Plan (v3 – MVP-first, revised after second review)

---

## 1. Project Overview & Goals

**Campus360 (Smart Campus Management System)** is a centralized, role-based web platform for universities and colleges to manage classroom availability, room reservations, infrastructure issue reporting, and maintenance workflows in real time.

### Problem Statement Traceability
| Requirement from problem statement | Where it is covered |
| :--- | :--- |
| Classroom registration and management | §3 (`buildings`, `floors`, `classrooms`, `facilities`), §5 Classrooms API, M3 |
| Floor-wise availability visualization | §3 availability rules, §5 Floor Map API, §6 Module 1, M3 (card grid) / S4 (SVG map) |
| Room search by capacity and facilities | §5 `GET /api/classrooms`, §6 Module 2, M3 |
| Classroom booking and conflict detection | §3 booking rules & concurrency, §5 Bookings API, M4 |
| Maintenance issue reporting with images | §3 `maintenance_issues`, `issue_images`, §5 Issues API, M5 |
| Issue categorization and priority assignment | §3 priority & SLA rules, M5 |
| Staff allocation | §3 `staff_assignments`, §5 Staff Allocation API, M5 (basic) / S3 (full) |
| Maintenance status tracking | §3 issue lifecycle & `issue_status_history`, tracker UI, M5 |
| Admin dashboard | §5 Analytics API, §6 Module 5, M6 |

### Core Objectives
- Provide a unified, responsive university-style interface with **light and dark mode** using a **Navy Blue, White, and Subtle Teal** design system.
- Deliver **role-specific dashboards** for **Admin**, **Faculty**, **Maintenance Staff**, and **Students**.
- Feature an **interactive visual floor-plan map** showing live classroom statuses (Available, Occupied, Reserved, Under Maintenance) with precisely defined rules (see §3).
- Prevent double bookings and race conditions with **server-side transactional overlap validation backed by a database-level exclusion constraint**.
- Support end-to-end **maintenance issue reporting** (classrooms *and* general campus areas), **staff allocation**, **workload monitoring**, **complaint ID tracking**, and **notifications** (real-time push is a stretch goal).

---

## 1A. Scope Strategy: MVP vs Stretch

Sections 3-6 describe the **full target design**. For the hackathon, build the MVP first and stop adding features at roughly 75% of the available time (the rest is for bug fixing, deployment, seed data and demo rehearsal). Every MVP item maps to a requirement in the problem statement; Stretch items are bonus depth and can be shown on a "designed, not built" roadmap slide if time runs out. The full 14-table schema is created in M1 so no mid-hackathon migrations are needed.

| Area | MVP (must work in the demo) | Stretch (only after MVP works) |
| :--- | :--- | :--- |
| Auth & roles | JWT login, 4 seeded roles, role guards, ownership checks, public registration creates Students, per-request `is_active` check | `token_version` invalidation, forced Socket.IO disconnect, tuned rate limits |
| Floor visualization | Per-floor card grid with 4 statuses, legend, date/time slot preview, room detail drawer, 30 s polling | SVG plan with coordinates, zoom/pan, drag-and-drop layout editor, Socket.IO live updates |
| Search & booking | Capacity/facility/date/time search, `check-availability`, transactional booking + exclusion constraint, Faculty/Admin instant booking, own cancellation, conflict banner | Student request/approval queue, Admin override, maintenance-toggle confirm-and-cancel flow, pending-request expiry |
| Maintenance | Report (classroom or general area) with up to 5 images, AI problem detection & classification (context + photo), auto priority, complaint ID tracker with history timeline, assign staff (workload check), staff status updates, repair photo, Admin close | Decline/reassign/hold/reopen/reject flows, ranked staff suggestions, facility and room auto-state, overdue and critical-unassigned alerts |
| Admin dashboard | KPI cards + 3 charts (utilization, issues by category, status/priority) | Monthly trends and staff-performance charts |
| Notifications | Rows created for assignment and status changes, shown in a bell (polled every 30 s) | Socket.IO push, Admin fan-out for every event type |
| Testing | Exclusion-constraint test, 10-way concurrent booking test, availability unit tests, core RBAC tests | Full table-driven RBAC suite, Playwright E2E, accessibility audit |

---

## 2. System Architecture & Technology Stack

```mermaid
flowchart LR
    Client["React + TypeScript + Tailwind CSS\n(Recharts, Lucide Icons, Socket.IO Client)"]
    API["Node.js + Express.js REST API\n(JWT Auth, RBAC, Multer, Socket.IO Server, node-cron)"]
    DB["PostgreSQL Database\n(Prisma ORM + Transactional Locks + Exclusion Constraint)"]
    Storage["Persistent Local Volume / Private Bucket\n(Classroom Photos & Issue Images)"]

    Client <-->|"HTTPS / REST + WebSockets"| API
    API <-->|"SQL / Transactions"| DB
    API <-->|"Image Upload / URLs"| Storage
```

### Technology Stack
| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Frontend** | React 18+, TypeScript, Vite | Component-based SPA with strict typing |
| **Styling** | Tailwind CSS (class-based dark mode) | Responsive layout, Navy/White/Teal theme |
| **Charts & Icons** | Recharts, Lucide React | Interactive analytics & consistent iconography |
| **HTTP Client** | Axios | API modules with auth interceptor |
| **Real-time Client** | `socket.io-client` | Live floor map & in-app notifications *(Stretch; MVP polls)* |
| **Backend** | Node.js, Express.js, TypeScript | Modular REST API & WebSocket server |
| **Database** | PostgreSQL 14+ + Prisma ORM (`btree_gist` extension enabled) | Normalized relational schema, migrations, custom SQL constraints |
| **Auth & Security** | JWT (`jsonwebtoken`), `bcryptjs`, `zod`, `helmet`, `cors` (allow-list), `express-rate-limit` | Stateless auth, password hashing, validation, hardening |
| **Scheduling** | `node-cron` | Booking completion, pending-request expiry, overdue-task alerts, time-based map updates |
| **Date/Time** | `date-fns` + `date-fns-tz` | Campus-timezone-safe date handling |
| **File Uploads** | `multer` + `file-type` (magic-byte validation) + local `/uploads` on a persistent volume (or a private bucket with signed URLs) | Classroom photos & issue/repair images (max 5 MB each, JPEG/PNG/WebP). Issue images are never placed on public URLs (see §4) |
| **AI Classification** | Multimodal Vision LLM API (e.g., Gemini Vision) via `aiClassifier.service` | Analyzes issue context + uploaded image(s) to detect the problem and classify into 6 categories (with manual fallback) |
| **Testing** | Jest + Supertest (server), Vitest + React Testing Library (client), Playwright (optional E2E) | Unit, API, concurrency and UI tests |

### Repository Structure
```text
campus360/
├── client/                     # React + TypeScript frontend
│   ├── src/
│   │   ├── api/                # Axios clients & API modules
│   │   ├── components/         # Reusable UI (modals, tables, badges, floor map)
│   │   ├── context/            # AuthContext, ThemeContext, SocketContext
│   │   ├── hooks/              # Custom hooks (useAuth, useNotifications, useDebounce)
│   │   ├── layouts/            # Sidebar + Header role-aware shell
│   │   ├── pages/              # Role dashboards, FloorMap, Bookings, Maintenance, Admin
│   │   ├── types/              # Shared TypeScript interfaces
│   │   └── utils/              # Date/time helpers, status colors, formatters
│   └── package.json
├── server/                     # Node.js + Express + TypeScript backend
│   ├── prisma/
│   │   ├── schema.prisma       # Database schema
│   │   ├── migrations/         # SQL migrations (incl. custom SQL: exclusion constraint, CHECKs)
│   │   └── seed.ts             # Realistic sample campus dataset
│   ├── src/
│   │   ├── config/             # Env, DB, storage, Socket.IO, business rules (hours, SLAs, algorithms.ts weights)
│   │   ├── controllers/        # Route handlers
│   │   ├── jobs/               # node-cron schedulers
│   │   ├── middleware/         # Auth, RBAC, error handler, upload, validation
│   │   ├── routes/             # Express route definitions
│   │   ├── services/           # Business logic (availability, booking, issues, aiClassifier, analytics, notifications)
│   │   └── utils/              # Complaint ID generator, JWT helpers, timezone helpers
│   ├── tests/                  # Jest + Supertest suites
│   └── package.json
├── .env.example
└── README.md
```

---

## 3. Database Design (PostgreSQL)

All tables use **UUID primary keys** (`gen_random_uuid()`), explicit foreign keys, unique constraints, and performance indexes.

**Deletion policy:** History must never be lost silently. Foreign keys to `users`, `classrooms`, `floors` and `buildings` use `ON DELETE RESTRICT`. Master data (`buildings`, `floors`, `classrooms`) uses **soft delete** (`deleted_at`); users are deactivated (`is_active = false`). A hard delete is only allowed through the API when the record has no dependent rows. `ON DELETE CASCADE` is used only for pure child rows (e.g. `classroom_facilities`, `issue_images`).

**Uniqueness with soft delete:** plain `UNIQUE` constraints would block reusing the code of an archived record. Therefore `buildings.name`, `buildings.code`, `classrooms.room_code` and `(floors.building_id, floors.floor_number)` are enforced with **partial unique indexes** `... WHERE deleted_at IS NULL` (added in the custom SQL migration, since Prisma cannot express them).

**Time policy:** `created_at`/`updated_at` and all event timestamps are `TIMESTAMPTZ` (UTC). Booking `booking_date`, `start_time`, `end_time` are **campus-local** values interpreted in `CAMPUS_TIMEZONE` (env, default `Asia/Kolkata`). "Now" is always evaluated in campus time.

### Entity-Relationship Overview
```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : creates
    USERS ||--o{ BOOKINGS : approves
    USERS ||--o{ MAINTENANCE_ISSUES : reports
    USERS ||--o| MAINTENANCE_STAFF : "profile for"
    USERS ||--o{ NOTIFICATIONS : receives
    USERS ||--o{ STAFF_ASSIGNMENTS : "assigns"
    USERS ||--o{ ISSUE_IMAGES : uploads
    USERS ||--o{ ISSUE_STATUS_HISTORY : "changes status"
    BUILDINGS ||--o{ FLOORS : contains
    BUILDINGS ||--o{ MAINTENANCE_ISSUES : "located in"
    FLOORS ||--o{ CLASSROOMS : contains
    FLOORS ||--o{ MAINTENANCE_ISSUES : "located on"
    FACILITIES ||--o{ CLASSROOM_FACILITIES : "typed as"
    CLASSROOMS ||--o{ CLASSROOM_FACILITIES : has
    CLASSROOMS ||--o{ BOOKINGS : "reserved in"
    CLASSROOMS ||--o{ MAINTENANCE_ISSUES : "has issues"
    CLASSROOM_FACILITIES ||--o{ MAINTENANCE_ISSUES : "affected by"
    MAINTENANCE_ISSUES ||--o{ ISSUE_IMAGES : attaches
    MAINTENANCE_ISSUES ||--o{ ISSUE_STATUS_HISTORY : tracks
    MAINTENANCE_ISSUES ||--o{ STAFF_ASSIGNMENTS : "assigned via"
    MAINTENANCE_STAFF ||--o{ STAFF_ASSIGNMENTS : handles
```

### Table Specifications

1. **`users`**
   - `id` (UUID, PK), `full_name` (VARCHAR), `email` (VARCHAR, UNIQUE), `password_hash` (VARCHAR), `role` (ENUM: `ADMIN`, `FACULTY`, `MAINTENANCE_STAFF`, `STUDENT`), `department` (VARCHAR, nullable), `phone` (VARCHAR, nullable), `is_active` (BOOLEAN, default `true`), `token_version` (INT, default `0` — incremented on role change, deactivation or password change to invalidate old JWTs), `created_at`, `updated_at`.
   - Index: `email`, `role`.

2. **`buildings`**
   - `id` (UUID, PK), `name` (VARCHAR), `code` (VARCHAR — e.g., `CSB`, `ENG`); both unique among non-deleted rows (partial unique index), `block_name` (VARCHAR, nullable), `description` (TEXT), `deleted_at` (TIMESTAMPTZ, nullable), `created_at`.
   - Note: the number of floors is **computed** from `floors` (no stored `total_floors`, which could drift).

3. **`floors`**
   - `id` (UUID, PK), `building_id` (UUID, FK -> `buildings.id` ON DELETE RESTRICT), `floor_number` (INT), `floor_name` (VARCHAR — e.g., `Ground Floor`, `1st Floor`), `layout_width` (INT), `layout_height` (INT), `layout_json` (JSONB, nullable — non-room map features such as corridors, stairs, elevators, washrooms: `{ "corridors": [{x,y,w,h}], "stairs": [...], "elevators": [...], "washrooms": [...] }`), `deleted_at` (TIMESTAMPTZ, nullable).
   - Unique (partial index): `(building_id, floor_number) WHERE deleted_at IS NULL`.

4. **`classrooms`**
   - `id` (UUID, PK), `room_code` (VARCHAR, unique among non-deleted rows — e.g., `CSB-101`), `room_number` (VARCHAR), `floor_id` (UUID, FK -> `floors.id` ON DELETE RESTRICT), `seating_capacity` (INT), `room_type` (ENUM: `LECTURE_HALL`, `LAB`, `SEMINAR_ROOM`, `AUDITORIUM`), `status` (ENUM: `ACTIVE`, `UNDER_MAINTENANCE`), `maintenance_source` (ENUM: `MANUAL`, `ISSUE`, nullable — who put the room under maintenance; only `ISSUE` is auto-cleared), `maintenance_until` (DATE, nullable — expected return to service), `photo_urls` (TEXT[] / `String[]` in Prisma), `map_x` (INT, nullable), `map_y` (INT, nullable), `map_width` (INT, nullable), `map_height` (INT, nullable), `deleted_at` (TIMESTAMPTZ, nullable), `created_at`, `updated_at`.
   - Note: `classrooms.status` stores only the room's operational state. Live availability (`AVAILABLE`, `OCCUPIED`, `RESERVED`) is **computed dynamically** (see *Availability Computation Rules* below). `map_*` columns are optional coordinates for the interactive floor map (unpositioned rooms fall back to a floor card grid).
   - Index: `(floor_id, status)`, `seating_capacity`.

5. **`facilities`** (lookup table — new facility types can be added without a code change)
   - `id` (UUID, PK), `name` (VARCHAR, UNIQUE — e.g., `Projector`, `AC`, `Smart Board`, `WiFi`, `Computers`, `Whiteboard`), `icon` (VARCHAR, nullable).

6. **`classroom_facilities`**
   - `id` (UUID, PK), `classroom_id` (UUID, FK -> `classrooms.id` ON DELETE CASCADE), `facility_id` (UUID, FK -> `facilities.id` ON DELETE RESTRICT), `quantity` (INT, default `1`), `is_operational` (BOOLEAN, default `true`).
   - Unique Constraint: `(classroom_id, facility_id)`.
   - Search rule: facility filters only match rows where `is_operational = true`.
   - Removal rule: a row referenced by any issue is never deleted (`ON DELETE RESTRICT` from `maintenance_issues`); it can only be set `is_operational = false`.

7. **`bookings`**
   - `id` (UUID, PK), `classroom_id` (UUID, FK -> `classrooms.id` ON DELETE RESTRICT), `user_id` (UUID, FK -> `users.id` ON DELETE RESTRICT), `title` (VARCHAR — e.g., `CS301 Lecture`), `purpose` (TEXT), `expected_attendees` (INT, nullable; must be ≤ room capacity), `booking_date` (DATE), `start_time` (TIME), `end_time` (TIME), `status` (ENUM: `PENDING_APPROVAL`, `CONFIRMED`, `REJECTED`, `CANCELLED`, `COMPLETED`), `idempotency_key` (VARCHAR, nullable — prevents duplicate submits on double-click/retry), `approved_by` (UUID, FK -> `users.id`, nullable), `rejection_reason` (TEXT, nullable), `cancelled_by` (UUID, FK -> `users.id`, nullable), `cancellation_reason` (TEXT, nullable), `created_at`, `updated_at`.
   - Constraint: `CHECK (end_time > start_time)` and `UNIQUE (user_id, idempotency_key)`.
   - **Database-level overlap guard** (custom SQL migration, not expressible in Prisma):
     ```sql
     CREATE EXTENSION IF NOT EXISTS btree_gist;
     ALTER TABLE bookings ADD CONSTRAINT no_overlapping_confirmed_bookings
       EXCLUDE USING gist (
         classroom_id WITH =,
         tsrange(booking_date + start_time, booking_date + end_time, '[)') WITH &&
       ) WHERE (status = 'CONFIRMED');
     ```
     This guarantees no two `CONFIRMED` bookings overlap, even if application logic has a bug. A violation (`23P01`) is mapped to `409 Conflict`.
   - Indexes: `(classroom_id, booking_date, status)`, `(user_id, booking_date)`.

8. **`maintenance_issues`**
   - `id` (UUID, PK), `complaint_id` (VARCHAR, UNIQUE — e.g., `CMP-2026-0042`, see *Complaint ID Generation*), `reported_by` (UUID, FK -> `users.id` ON DELETE RESTRICT), `building_id` (UUID, FK -> `buildings.id`), `floor_id` (UUID, FK -> `floors.id`, nullable), `classroom_id` (UUID, FK -> `classrooms.id`, **nullable**), `location_type` (ENUM: `CLASSROOM`, `CORRIDOR`, `WASHROOM`, `STAIRS_LIFT`, `OUTDOOR`, `OTHER`), `location_description` (VARCHAR, nullable — e.g., "Near Gate 2 water cooler"), `classroom_facility_id` (UUID, FK -> `classroom_facilities.id` ON DELETE RESTRICT, nullable — the equipment affected, e.g., the projector; named this way because it does **not** reference `facilities.id`), `duplicate_of` (UUID, FK -> `maintenance_issues.id`, nullable — links a duplicate report to an existing open complaint), `category` (ENUM: `PROJECTOR_SMART_BOARD`, `ELECTRICAL`, `FURNITURE_SHORTAGE`, `FURNITURE_DEFECT`, `CLEANING`, `OTHER`, plus optional manual-only `PLUMBING`, `AIR_CONDITIONING`, `INTERNET_NETWORK`), `ai_predicted_category` (ENUM, nullable — raw AI classification before any user/Admin override), `ai_confidence` (FLOAT, nullable — `0.0`–`1.0`), `ai_summary` (TEXT, nullable — brief AI-detected problem summary), `priority` (ENUM: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `is_safety_hazard` (BOOLEAN, default `false`), `makes_room_unusable` (BOOLEAN, default `false`), `room_blocked` (BOOLEAN, default `false` — true while this issue is the reason the room is Under Maintenance), `unassigned_alert_at` (TIMESTAMPTZ, nullable — set when the critical-unassigned alert fires; reset when the issue re-enters `PENDING`), `status` (ENUM: `PENDING`, `ASSIGNED`, `IN_PROGRESS`, `ON_HOLD`, `RESOLVED`, `CLOSED`, `REJECTED`), `description` (TEXT), `resolution_notes` (TEXT, nullable), `resolved_at` (TIMESTAMPTZ, nullable), `closed_at` (TIMESTAMPTZ, nullable), `created_at`, `updated_at`.
   - Constraints: `CHECK ((location_type = 'CLASSROOM') = (classroom_id IS NOT NULL))`, `CHECK (classroom_id IS NOT NULL OR location_description IS NOT NULL)` and `CHECK (classroom_facility_id IS NULL OR classroom_id IS NOT NULL)`.
   - Location integrity: when `classroom_id` is supplied, the server **derives** `floor_id` and `building_id` from the classroom (client-supplied values are ignored), so they can never disagree. For non-classroom locations the reporter selects Building (required) and Floor (optional).
   - Indexes: `complaint_id`, `status`, `priority`, `category`, `created_at`, `classroom_id`, `(classroom_id, category, created_at)` (for duplicate pre-filtering with `pg_trgm`).

9. **`issue_images`**
   - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `image_url` (VARCHAR), `image_type` (ENUM: `REPORTED`, `REPAIR_COMPLETED`), `uploaded_by` (UUID, FK -> `users.id`), `created_at`.
   - Limit: max 5 `REPORTED` and max 5 `REPAIR_COMPLETED` images per issue.

10. **`issue_status_history`** (powers the complaint tracking timeline and audit trail)
    - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `from_status` (ENUM, nullable for first entry), `to_status` (ENUM), `changed_by` (UUID, FK -> `users.id`), `note` (TEXT, nullable), `created_at`.
    - Index: `(issue_id, created_at)`.

11. **`maintenance_staff`**
    - `id` (UUID, PK), `user_id` (UUID, UNIQUE, FK -> `users.id` ON DELETE CASCADE), `specializations` (issue-`category` ENUM array, e.g., `{ELECTRICAL, AIR_CONDITIONING}`; matched directly against the issue `category`, no free-text matching), `is_available` (BOOLEAN, default `true`), `max_active_tasks` (INT, default `5`).
    - **Profile lifecycle:** `POST /api/users` with role `MAINTENANCE_STAFF` (or a role change to it) creates the `maintenance_staff` row in the same transaction with defaults. Deactivating a staff user, or changing their role away from `MAINTENANCE_STAFF`, is rejected with `422` while they hold active assignments (Admin must reassign first); deactivation also sets `is_available = false`.

12. **`staff_assignments`**
    - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `staff_id` (UUID, FK -> `maintenance_staff.id` ON DELETE RESTRICT), `assigned_by` (UUID, FK -> `users.id`), `deadline` (TIMESTAMPTZ), `accepted_at` (TIMESTAMPTZ, nullable), `decline_reason` (TEXT, nullable), `overdue_notified_at` (TIMESTAMPTZ, nullable), `assignment_status` (ENUM: `ASSIGNED`, `ACCEPTED`, `ON_HOLD`, `COMPLETED`, `DECLINED`, `REASSIGNED`), `created_at`, `updated_at`.
    - Index: `(staff_id, assignment_status)`, `issue_id`.
    - Constraint: partial unique index `UNIQUE (issue_id) WHERE assignment_status IN ('ASSIGNED','ACCEPTED','ON_HOLD')` — at most one **active** assignment per issue.
    - **Workload definition:** a staff member's active workload = count of their assignments in `ASSIGNED`, `ACCEPTED` or `ON_HOLD`. Assigning is rejected (`422`) if workload ≥ `max_active_tasks` or `is_available = false` (Admin may override with a flag and reason).

13. **`notifications`**
    - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `type` (ENUM, see below), `title` (VARCHAR), `message` (TEXT), `reference_type` (ENUM: `BOOKING`, `ISSUE`, nullable), `reference_id` (UUID, nullable), `is_read` (BOOLEAN, default `false`), `created_at`.
    - Types: `BOOKING_REQUESTED` (to Admins), `BOOKING_CONFIRMED`, `BOOKING_REJECTED`, `BOOKING_CANCELLED`, `BOOKING_CONFLICT` (approval failed because the slot was taken meanwhile), `ISSUE_CREATED` (to Admins), `ISSUE_ASSIGNED` (to staff), `ASSIGNMENT_DECLINED` (to Admins), `ISSUE_STATUS_UPDATED` (to reporter), `ISSUE_RESOLVED` (to reporter), `ISSUE_REOPENED` (to Admins and assigned staff), `ISSUE_OVERDUE` (to Admins and assigned staff), `ISSUE_UNASSIGNED_ALERT` (to Admins — a `CRITICAL` issue is still `PENDING`).
    - Admin-targeted events are fanned out as one row per active Admin user.
    - Index: `(user_id, is_read, created_at)`.

14. **`complaint_counters`**
    - `year` (INT, PK), `last_value` (INT).

### Availability Computation Rules
Availability is computed by an `availability.service` using the campus-timezone "now" and only `CONFIRMED` bookings (pending requests never block a room). Config: `RESERVED_LOOKAHEAD_MINUTES` (default `60`).

| Status | Live mode (no date/time given) | Slot-preview mode (date + start/end given) |
| :--- | :--- | :--- |
| **Under Maintenance** | `classrooms.status = UNDER_MAINTENANCE` (always wins) | Same |
| **Occupied** | A `CONFIRMED` booking covers the current moment | **Never used** — an arbitrary future or past slot cannot be "occupied" |
| **Reserved** | No booking covers now, but a `CONFIRMED` booking starts later today within the next `RESERVED_LOOKAHEAD_MINUTES` | A `CONFIRMED` booking overlaps the selected window |
| **Available** | None of the above | No overlapping `CONFIRMED` booking |

- Overlap test for the window (both modes): `existing.start < window.end AND existing.end > window.start`.
- In live mode the tooltip always shows "Next booking at HH:mm", so a room with a booking later today but outside the lookahead window is Available but not mislabeled.
- A slot-preview window that happens to contain the current moment still returns only Reserved/Available; the room's live status (Occupied/Available) is shown separately in the Room Detail Drawer.
- **KPI counts on the Admin dashboard use live mode**, so the Reserved count is meaningful.

### Concurrency-Safe Booking Conflict Validation
To prevent double bookings even under simultaneous requests:
1. **Validate input first**: start is not in the past (campus time), within operating hours (`BOOKING_OPEN_TIME`–`BOOKING_CLOSE_TIME`, default 07:00–21:00), duration between 30 minutes and `MAX_BOOKING_HOURS` (default 4, Admin exempt), on a 15-minute grid, within `MAX_ADVANCE_DAYS` (default 90), and `expected_attendees` ≤ classroom capacity.
2. Execute booking creation (and `PATCH /api/bookings/:id/approve`) inside a **PostgreSQL transaction** (`prisma.$transaction`, `READ COMMITTED` isolation with bounded retry once on `40001`/`40P01`/`P2034`). Honor `Idempotency-Key` so repeated submits return the original booking.
3. Acquire a row-level lock on the target classroom (`SELECT id FROM classrooms WHERE id = $1 FOR UPDATE`) so concurrent requests for the same room serialize cleanly.
4. Verify the classroom is not soft-deleted and its `status` is `ACTIVE` (not `UNDER_MAINTENANCE`).
5. Check for any overlapping `CONFIRMED` booking on the same `classroom_id` and `booking_date`:
   $$\text{existing.start\_time} < \text{new.end\_time} \quad \text{AND} \quad \text{existing.end\_time} > \text{new.start\_time}$$
   Back-to-back bookings (one ends exactly when the next starts) are **allowed**.
6. **Auto-Confirmation vs. Approval**: Faculty and Admin bookings are `CONFIRMED` immediately when no conflict exists. **Student requests** enter `PENDING_APPROVAL` (non-blocking until approved). `approve` re-runs steps 1–5; if the slot was taken meanwhile it returns `409` and the requester receives `BOOKING_CONFLICT`. After an approval, the Admin queue flags other pending requests that now overlap so they can be rejected with a reason.
7. If an overlap exists, roll back and return `409 Conflict` with the conflicting booking's time window **plus `alternatives: { sameRoom, otherRooms }`** (nearest free slots on the 15-minute grid in the same room + best-fit available rooms for the same slot). The database exclusion constraint is the final safety net; its violation is also mapped to `409`.
8. **Admin Override**: an Admin may pass `overrideConflicts: true` with a mandatory `reason`. Inside the same transaction the conflicting `CONFIRMED` booking(s) are set to `CANCELLED` (with `cancelled_by` and reason) and the displaced users get `BOOKING_CANCELLED` notifications; then the new booking is confirmed.
9. **Cancellation**: a requester may cancel their own booking until its start time; Admin may cancel any booking at any time with a reason.
10. **Maintenance Toggle Side Effect** (single, defined behavior): `PATCH /api/classrooms/:id/status` to `UNDER_MAINTENANCE` first returns `409 REQUIRES_CONFIRMATION` listing affected upcoming `CONFIRMED` bookings (all future ones, or only those up to `maintenance_until` if provided). The Admin resubmits with `confirmCancelBookings: true`; the bookings are then `CANCELLED` with reason "Room under maintenance" and `BOOKING_CANCELLED` notifications are sent. If no bookings are affected, the change applies directly. The second call re-computes the affected set inside a transaction holding the classroom row lock, so a booking created between the two calls is not missed. A manual toggle sets `maintenance_source = MANUAL`. *(Stretch: in the MVP the toggle simply returns `409` with the affected bookings and the Admin cancels them first.)*

### Maintenance Issue Rules

**AI Problem Detection & Classification:**
- Given the reporter's text context (description, location type, optional facility) and uploaded image(s), `aiClassifier.service` calls a multimodal vision model to detect the underlying problem and classify it into one of six standardized categories:
  1. **Smart Board / Projector** (`PROJECTOR_SMART_BOARD`)
  2. **Electrical** (`ELECTRICAL`)
  3. **Furniture Shortage** (`FURNITURE_SHORTAGE` — e.g., missing desks/chairs for room capacity)
  4. **Furniture Defect** (`FURNITURE_DEFECT` — e.g., broken chair, damaged desk/podium)
  5. **Cleaning** (`CLEANING`)
  6. **Miscellaneous (Other)** (`OTHER`)
- **Workflow & Fallback:** The UI calls `POST /api/issues/classify` as soon as the user provides context/photos to pre-fill `category` (showing confidence and a short AI problem summary), or `POST /api/issues` runs it automatically if `category` is omitted. Reporters can override the suggested category before submitting, and Admins can re-categorize if needed. If the AI provider times out or fails, the form degrades gracefully to manual category selection (never blocking issue submission).

**Priority & SLA (configurable in `config/`):** the category (AI-detected or manually selected) plus optional *Safety hazard* / *Room unusable* flags determine the default priority; reporters do **not** choose the priority directly. Admin can override it.

| Category | Default priority | Notes |
| :--- | :--- | :--- |
| Electrical (`ELECTRICAL`), Plumbing | `HIGH` | |
| Smart Board / Projector (`PROJECTOR_SMART_BOARD`), Air Conditioning, Internet/Network, Miscellaneous (`OTHER`) | `MEDIUM` | |
| Furniture Shortage (`FURNITURE_SHORTAGE`), Furniture Defect (`FURNITURE_DEFECT`), Cleaning (`CLEANING`) | `LOW` | |
| Any category with *Safety hazard* ticked | `CRITICAL` | Overrides the default |

| Priority | Default resolution deadline (from assignment) |
| :--- | :--- |
| `CRITICAL` | 4 hours |
| `HIGH` | 24 hours |
| `MEDIUM` | 72 hours |
| `LOW` | 7 days |

The Admin can edit the deadline in the assign modal.

**SLA clock rules:** the deadline clock starts at assignment, so `CRITICAL` issues that nobody has assigned are covered by a separate *critical-unassigned alert* (see Background Scheduler). `ON_HOLD` pauses overdue alerts (the Admin can extend the deadline when a hold is approved).

**Issue Queue Ordering (Earliest-Deadline-First) & Duplicate Detection:**
- **EDF queue:** Open issues are ordered by `due_at ASC` (using assignment `deadline` or `created_at + SLA`), then `is_safety_hazard DESC, created_at ASC`. This gives natural priority ordering plus anti-starvation (an aging `LOW` issue eventually surfaces before a brand-new `CRITICAL` one).
- **Duplicate report detection (warn, never block):** Before submitting, `GET /api/issues/duplicates` pre-filters open issues in the same classroom (or building + location type) and category within the last 48 hours and checks `pg_trgm` text similarity (threshold `~0.35`) or matching `classroom_facility_id`. If matches exist, the reporter is warned and may link via `duplicate_of` instead of creating a duplicate.

**Issue lifecycle and allowed transitions:**

| From | To | Who |
| :--- | :--- | :--- |
| *(new)* | `PENDING` | Reporter (any role) |
| `PENDING` | `ASSIGNED` | Admin (assign) |
| `PENDING` | `REJECTED` | Admin (invalid / duplicate, reason required) |
| `ASSIGNED` | `IN_PROGRESS` | Assigned staff (accept) |
| `ASSIGNED` | `PENDING` | Staff declines (assignment `DECLINED`) or Admin reassigns |
| `IN_PROGRESS` | `ON_HOLD` | Assigned staff (reason required) |
| `ON_HOLD` | `IN_PROGRESS` | Assigned staff (resume; assignment goes back to `ACCEPTED`) |
| `IN_PROGRESS` / `ON_HOLD` | `PENDING` | Admin reassigns (reason required; previous assignment becomes `REASSIGNED`) |
| `IN_PROGRESS` | `RESOLVED` | Assigned staff (resolution notes + repair photo) |
| `RESOLVED` | `CLOSED` | Admin (verifies the fix) |
| `RESOLVED` / `CLOSED` | `PENDING` (reopen) | Admin |

Staff cannot move an issue back to `PENDING`. Every transition writes a row to `issue_status_history` and emits a socket event.

**Assignment ↔ issue status sync (inside one transaction):**

| Assignment status | Issue status |
| :--- | :--- |
| `ASSIGNED` | `ASSIGNED` |
| `ACCEPTED` | `IN_PROGRESS` |
| `ON_HOLD` | `ON_HOLD` |
| `COMPLETED` | `RESOLVED` |
| `DECLINED` / `REASSIGNED` | `PENDING` (until a new assignment is created) |

Reassigning marks the previous active assignment `REASSIGNED` and creates a new one, so only one active assignment exists per issue.

**Maintenance ↔ room/facility linkage:**
- **Room blocking:** in the assign modal, Admin can tick **"Mark room under maintenance"** (pre-ticked when the issue has `makes_room_unusable`); this runs the same confirmation flow as the classroom maintenance toggle. On confirmation the classroom becomes `UNDER_MAINTENANCE` with `maintenance_source = ISSUE` and the issue gets `room_blocked = true`. This works for *any* issue the Admin chooses to tick, not only `makes_room_unusable` ones.
- **Room restore:** when an issue with `room_blocked = true` becomes `RESOLVED` (or leaves the open states in any other way), its `room_blocked` is cleared. If **no other issue** for that classroom still has `room_blocked = true` **and** `classrooms.maintenance_source = ISSUE`, the classroom returns to `ACTIVE` and `maintenance_until`/`maintenance_source` are cleared. A room set manually (`MANUAL`) is never auto-restored.
- **Facility state:** when an issue with `classroom_facility_id` is assigned, that facility is set `is_operational = false`. It stays false through decline, reassignment and hold. It is set back to `true` when the issue becomes `RESOLVED`, **only if no other open issue references the same `classroom_facility_id`**.
- **Reopen:** reopening sets the facility `is_operational = false` again immediately; the issue returns to `PENDING` with `room_blocked = false`, and the assign modal re-ticks "Mark room under maintenance" for `makes_room_unusable` issues, so the room is re-blocked through the normal confirmation flow.
- Every room or facility state change emits `classroom:statusUpdated` (Stretch) or is picked up by the next poll (MVP).

**Complaint ID Generation:** format `CMP-YYYY-XXXX` (year in campus timezone, 4-digit zero-padded counter that **resets each year**). Generated atomically inside the issue-creation transaction using the `complaint_counters` table:
```sql
INSERT INTO complaint_counters (year, last_value) VALUES ($1, 1)
ON CONFLICT (year) DO UPDATE SET last_value = complaint_counters.last_value + 1
RETURNING last_value;
```
The row lock serializes concurrent reports, and a rolled-back transaction leaves no gap. (Run via `prisma.$queryRaw` since Prisma cannot call this natively.)

### Background Scheduler (`node-cron`, runs every minute)
- **[MVP]** Mark `CONFIRMED` bookings whose end time has passed as `COMPLETED`.
- **[Stretch] Overdue alerts:** select assignments with `assignment_status IN ('ASSIGNED','ACCEPTED')`, `deadline < now()` and `overdue_notified_at IS NULL`, whose issue is not `RESOLVED`/`CLOSED`/`REJECTED`; send `ISSUE_OVERDUE` once and set `overdue_notified_at`. `COMPLETED`, `DECLINED`, `REASSIGNED` and `ON_HOLD` assignments are never selected.
- **[Stretch] Critical-unassigned alert:** for issues with `status = PENDING`, `priority = CRITICAL`, `unassigned_alert_at IS NULL` and the latest transition into `PENDING` older than `CRITICAL_UNASSIGNED_ALERT_MINUTES` (default `30`), send `ISSUE_UNASSIGNED_ALERT` to every active Admin once and set `unassigned_alert_at`.
- **[Stretch]** Expire `PENDING_APPROVAL` requests whose start time has passed (set `REJECTED` with reason "Expired – start time passed") and notify the requester.
- **[Stretch]** Keep an in-memory snapshot `roomId -> computed status`; each run recompute rooms whose bookings start or end within the last minute or enter/leave the `RESERVED_LOOKAHEAD_MINUTES` window, and emit `classroom:statusUpdated` only for rooms whose status actually changed.

---

## 4. Authentication, Security & Role-Based Access Control (RBAC)

### Authentication Flow
- **Registration**: Validates email format and a strong password policy (min 8 chars, uppercase, lowercase, number, special character), hashes the password with `bcryptjs` (12 salt rounds). Public registration **always** creates a `STUDENT`; any `role` field in the request body is ignored. `FACULTY`, `MAINTENANCE_STAFF` and `ADMIN` accounts are created by an Admin (`POST /api/users`) or promoted via `PATCH /api/users/:id/role`.
- **Login**: Verifies credentials and `is_active`, then issues a signed JWT containing `{ userId, role, email, tv }` (`tv` = `token_version`) with an 8-hour expiry.
- **Token invalidation**: `authenticateJWT` checks that the user is still active and that `tv` matches the stored `token_version`. Role changes, deactivation and password changes increment `token_version`, instantly invalidating old tokens. `PATCH /api/auth/password` returns a fresh JWT (new `tv`) so the user's own session survives the change. *(Stretch: the MVP checks `is_active` on every request; the `token_version` column exists from M1.)*
- **Logout**: Stateless — the client discards the token and disconnects Socket.IO. (`POST /api/auth/logout` exists only to disconnect the socket and write an audit entry; server-side revocation relies on `token_version`.)
- **Authorization Middleware**: `authenticateJWT` + `authorizeRoles(...allowedRoles)` on every protected endpoint, plus **ownership checks** (e.g., staff only on tasks assigned to them, users only on their own bookings/issues).

### Security & Operational Requirements
- `helmet`, CORS allow-list, and `express-rate-limit` (on `/api/auth/*`: failed-login limiter keyed by `IP + email` with `skipSuccessfulRequests: true`, plus a broader IP-only limiter to blunt email rotation).
- All inputs validated with `zod`; Prisma parameterized queries (and parameters for any raw SQL).
- **Uploads:** validate real file type by magic bytes (`file-type`), enforce MIME allow-list (JPEG/PNG/WebP), 5 MB per file, max 5 files per request, rename files to random UUIDs, and send `X-Content-Type-Options: nosniff`. Classroom photos are served statically from `/uploads/classrooms`; **issue images are served via an authenticated route** that checks the requester may view that issue. Consequently issue images must never live on a public CDN/bucket URL (a public Cloudinary or S3 URL would bypass the check): keep them on local disk or in a private bucket with short-lived signed URLs. On hosts with ephemeral disks (e.g., Render/Heroku free tiers) mount a persistent volume or use private object storage, otherwise uploads vanish on redeploy.
- **Socket.IO** *(Stretch)*: the JWT is verified in the connection handshake (same `is_active` and `token_version` checks); unauthenticated sockets are rejected. A handshake check alone is not enough: whenever a user's `token_version` changes (role change, deactivation, password change), the server also calls `io.in('user:<id>').disconnectSockets(true)` so a demoted Admin stops receiving `role:ADMIN` events immediately.
- **Complaint tracking privacy:** any authenticated user can look up a complaint ID, but non-owners/non-Admins receive a limited view (status, category, location, timeline) without reporter identity, staff contact details **or photos**; photos are visible only to the reporter, Admins and the assigned staff member.

### Role Permissions Matrix
| Feature / Module | Admin | Faculty | Maintenance Staff | Student |
| :--- | :---: | :---: | :---: | :---: |
| Interactive Floor Map & Availability | Full | Full | Full | Full |
| Search Classrooms | Yes | Yes | Yes | Yes |
| Create Booking | Yes (Instant) | Yes (Instant) | No | Request (`PENDING_APPROVAL`) |
| View Booking History | All | Own | No | Own |
| View Public Room Schedule | Yes | Yes | Yes | Yes |
| Cancel Booking | Any | Own (until start) | No | Own (until start) |
| Approve / Reject Booking Requests | Yes | No | No | No |
| Override Conflicting Bookings | Yes (reason required) | No | No | No |
| Manage Classrooms, Buildings, Floors, Facilities | CRUD (soft delete) | Read | Read | Read |
| Toggle Classroom Maintenance Status | Yes | No | No | No |
| Report Maintenance Issues | Yes | Yes | Yes | Yes |
| Track Issue by Complaint ID | Full | Limited / Own full | Limited / Assigned full | Limited / Own full |
| Assign / Reassign Staff, Set Deadlines & Override Priority | Yes | No | No | No |
| Reject / Close / Reopen Issues | Yes | No | No | No |
| Accept / Decline Task | No | No | Assigned tasks only | No |
| Update Status, Upload Repair Photos | Yes (on behalf of staff) | No | Assigned tasks only | No |
| Admin Analytics Dashboard | Full | No | No | No |
| User & Staff Management | Full | No | Own availability | No |

---

## 5. Backend REST API & Real-Time Events

Role tags in brackets show who may call each endpoint; ownership rules from §4 also apply. **Route order note:** register `GET /api/issues/track/:complaintId` **before** `GET /api/issues/:id`.

### REST API Endpoints
- **Auth**: `POST /api/auth/register` [public], `POST /api/auth/login` [public], `POST /api/auth/logout` [any], `GET /api/auth/me` [any], `PATCH /api/auth/password` [any]
- **Users & Staff**: `GET /api/users` [Admin], `POST /api/users` [Admin — create Faculty/Staff/Admin; creating Staff also creates the `maintenance_staff` row with its specializations], `GET /api/users/:id` [Admin], `PATCH /api/users/:id` [Admin — profile, activate/deactivate; deactivation rejected with `422` while a staff user has active assignments], `PATCH /api/users/:id/role` [Admin — rejected with `422` while a staff user has active assignments; changing to Staff creates the profile row], `GET /api/staff` [Admin — with active workload count], `GET /api/staff/suggestions?issueId=` [Admin — hard-filters `is_available = true` and `activeTasks < max_active_tasks` (at-limit shown flagged for Admin override), then ranks by `0.6 * specializationMatch + 0.4 * (1 - activeTasks / maxActiveTasks)` with ties broken by fewer active tasks then least recently assigned], `PATCH /api/staff/:id/availability` [Admin, or Staff for self]
- **Buildings & Floors**: `GET /api/buildings`, `POST /api/buildings` [Admin], `PUT /api/buildings/:id` [Admin], `DELETE /api/buildings/:id` [Admin — soft delete; rejected if active dependents], `GET /api/buildings/:id/floors`, `GET /api/floors/:id`, `POST /api/floors` [Admin], `PUT /api/floors/:id` [Admin — incl. `layout_json`], `DELETE /api/floors/:id` [Admin — soft delete]
- **Facilities**: `GET /api/facilities`, `POST /api/facilities` [Admin], `PUT /api/facilities/:id` [Admin], `DELETE /api/facilities/:id` [Admin — only if unused], `PUT /api/classrooms/:id/facilities` [Admin — sets a room's facility set by diff/upsert on `(classroom_id, facility_id)`; rows referenced by issues are never deleted, only set non-operational], `PATCH /api/classrooms/:id/facilities/:facilityId` [Admin — toggle `is_operational`]
- **Classrooms**: `GET /api/classrooms` (SQL hard filters: `minCapacity`, `buildingId`, `floorId`, `roomType`, `date`, `startTime`, `endTime`, `facilities[]`, `availableOnly`; ranked by weighted best-fit score: `capacityFit`, optional facilities, and building/floor proximity), `GET /api/classrooms/:id`, `GET /api/classrooms/:id/schedule?date=YYYY-MM-DD` (that day's bookings for the Room Detail Drawer timeline), `POST /api/classrooms` [Admin], `PUT /api/classrooms/:id` [Admin], `DELETE /api/classrooms/:id` [Admin — soft delete], `PATCH /api/classrooms/:id/status` [Admin — confirmation flow, see §3], `POST /api/classrooms/:id/photos` [Admin — multipart], `DELETE /api/classrooms/:id/photos` [Admin — body: photo URL]
- **Interactive Floor Map**: `GET /api/floors/:floorId/map?date=YYYY-MM-DD&startTime=HH:mm&endTime=HH:mm` (returns floor dimensions, `layout_json`, room coordinates, computed status per the availability rules, next booking and active booking summary)
- **Bookings**: `GET /api/bookings` (filtered by user/role/status/date), `GET /api/bookings/:id`, `POST /api/bookings/check-availability`, `POST /api/bookings` [Admin, Faculty, Student(request) — honors `Idempotency-Key`; `409` includes `alternatives: { sameRoom, otherRooms }`], `PATCH /api/bookings/:id/approve` [Admin], `PATCH /api/bookings/:id/reject` [Admin — reason required], `PATCH /api/bookings/:id/cancel` [owner or Admin — reason required for Admin]
- **Maintenance Issues**:
  - `POST /api/issues/classify` [any authenticated user — multipart: text context + up to 5 images; returns `{ predictedCategory, confidence, aiSummary, suggestedPriority }` across the 6 AI categories]
  - `GET /api/issues/duplicates` [any authenticated user — pre-submit check for similar open issues in the last 48h]
  - `GET /api/issues` (role-scoped: Admin sees all, Staff see assigned, Faculty/Students see own reported; EDF `due_at` ordering + cursor pagination; filters: status, priority, category, building, search)
  - `POST /api/issues` (multipart, up to 5 images; runs AI classification if `category` is omitted; generates `complaint_id`; assigns default priority; writes first history row)
  - `GET /api/issues/track/:complaintId` (limited view for non-owners)
  - `GET /api/issues/:id` (full detail incl. images, assignment and `issue_status_history`)
  - `PATCH /api/issues/:id/priority` [Admin]
  - `PATCH /api/issues/:id/status` [assigned Staff / Admin — allowed transitions only, with repair image upload & resolution notes]
  - `PATCH /api/issues/:id/reject`, `PATCH /api/issues/:id/close`, `PATCH /api/issues/:id/reopen` [Admin]
- **Staff Allocation**: `POST /api/issues/:id/assign` [Admin — assigns or reassigns; enforces workload/availability; sets deadline from priority SLA unless provided], `PATCH /api/assignments/:id/accept` [assigned Staff], `PATCH /api/assignments/:id/decline` [assigned Staff — reason required]
- **Analytics (Admin)**: `GET /api/analytics/overview` (KPIs), `GET /api/analytics/utilization`, `GET /api/analytics/maintenance-trends`, `GET /api/analytics/staff-performance`
  - *Utilization* = (`CONFIRMED` + `COMPLETED`) booked hours ÷ available operating hours per room, aggregated by day/week/building. Both statuses must be counted because the scheduler flips finished bookings to `COMPLETED`; cancelled, rejected and displaced bookings are excluded.
  - *Staff performance* = assigned vs. resolved counts, average resolution time, and on-time (before deadline) rate.
- **Notifications**: `GET /api/notifications` (cursor pagination on `(created_at, id)`), `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`

### Socket.IO Real-Time Channels *(Stretch — the MVP polls: floor map every 30 s, lists on focus)*
- The JWT is verified in the handshake. On connection a user joins `user:<userId>` and `role:<role>`; the client joins/leaves `floor:<floorId>` via `floor:join` / `floor:leave` while viewing a map.
- Events emitted by server:
  - `classroom:statusUpdated` -> room `floor:<floorId>`; updates floor map nodes (triggered by booking changes, maintenance changes **and** the scheduler's time-based changes).
  - `booking:updated` -> `user:<ownerId>` and `role:ADMIN`; refreshes booking lists and room schedules.
  - `issue:updated` -> reporter's `user:` room, assigned staff's `user:` room and `role:ADMIN`; refreshes maintenance boards.
  - `notification:new` -> `user:<userId>`; pushes toast + increments unread bell count.

---

## 6. Frontend Architecture & UI/UX Plan

### Design System
- **Color Palette**:
  - Primary Navy: `#0F172A` (dark surface/sidebar), `#1E3A5F` (headers/primary accents)
  - Accent Teal: `#0D9488` / `#14B8A6` (interactive CTAs, active nav indicators, highlights)
  - Neutral Surfaces: `#FFFFFF` / `#F8FAFC` (light mode), `#0B1120` / `#1E293B` (dark mode)
  - Semantic Status Colors:
    - Available: Emerald Green (`#10B981`)
    - Occupied: Crimson Red (`#EF4444`)
    - Reserved: Amber Yellow (`#F59E0B`)
    - Under Maintenance: Slate Grey (`#64748B`)
  - Status is never conveyed by color alone: each state also has an icon/label (accessibility).
- **Typography & Layout**: Clean sans-serif (`Inter` / `Plus Jakarta Sans`), collapsible sidebar, sticky top bar (global complaint tracker search, dark/light toggle, notification dropdown, user profile), responsive breakpoints for desktop, tablet, and mobile.

### Key Interactive Modules
1. **Interactive Floor-Wise Availability Map**
   - Building selector tabs + Floor switcher pills + Date/Time-slot preview bar + color legend explaining the status rules from §3.
   - **MVP:** a responsive per-floor card grid (ordered by room number) using the same status colors, icons, tooltip and drawer; rooms without coordinates always fall back to this grid.
   - **Stretch:** interactive SVG floor plan rendering corridors, stairs/elevators (from `layout_json`) and clickable classroom blocks positioned via `(map_x, map_y, map_width, map_height)`; zoom/pan supported.
   - Hover tooltips showing room code, capacity, current status and next booking; clicking opens a **Room Detail Drawer** with classroom photos, facility badges (non-operational ones flagged), the day's booking timeline (`/classrooms/:id/schedule`), and quick actions: **"Book Room"** (Faculty/Admin), **"Request Room"** (Student), and **"Report Issue"** (all users).
   - MVP: polls the floor map every 30 s. Stretch: subscribes to `floor:<id>` socket updates and falls back to a 60-second poll if the socket disconnects.
   - **Stretch layout editor:** Admin drags classroom blocks on a snap-to-grid canvas; the editor writes `map_x/map_y/map_width/map_height` (no hand-typed coordinates) and validates AABB bounds and non-overlap against other rooms and `layout_json` features on save.
2. **Classroom Search & Booking Engine**
   - Multi-criteria filter panel (seating capacity slider/input, building, floor, room type, date, start/end time, multi-select facility chips) with weighted best-fit ranking.
   - Instant availability check before submission, clear conflict alert banner showing the conflicting window **and one-click alternative slots/rooms**, booking confirmation modal, cancellation flow, and Admin approval queue (with conflict flags and an Override modal that requires a reason).
   - Students see the same flow labeled "Request", with a status badge (`Pending approval` / `Confirmed` / `Rejected` + reason).
3. **Maintenance Reporting & Complaint Tracker**
   - Guided complaint form: location type selector (Classroom with cascading Building -> Floor -> Classroom dropdowns, **or** other campus area with Building/Floor + free-text location), affected facility (when a classroom is chosen), description/context input, drag-and-drop multi-image uploader (max 5), **AI Auto-Detection** that analyzes the context + photo(s) to classify the issue into **Smart Board / Projector**, **Electrical**, **Furniture Shortage**, **Furniture Defect**, **Cleaning**, or **Miscellaneous (Other)** (showing a confidence badge + detected summary with manual override allowed), a **non-blocking duplicate warning banner** (allowing the user to link to an existing open complaint), *Safety hazard* and *Room unusable* checkboxes, and an instant **Complaint ID** receipt modal. Priority is shown as the system-assigned default (read-only for non-Admins).
   - Dedicated "Track Complaint" search bar/page showing a timeline built from `issue_status_history` (`Reported` -> `Assigned` -> `In Progress` -> `Resolved` -> `Closed`), an **On Hold** banner with reason when applicable, and before/after photos (shown only to the reporter, Admins and the assigned staff member).
4. **Maintenance Staff Workbench & Admin Allocation**
   - Admin view: Issue queue with filters, staff workload bars (active tasks vs. `max_active_tasks`), assign-staff modal (ranked suggestions, deadline picker pre-filled from SLA, priority override, "Mark room under maintenance" checkbox), reject/close/reopen actions, and overdue highlighting.
   - Staff view: "My Assigned Tasks" cards, **Accept** / **Decline (with reason)**, status updater (`In Progress`, `On Hold`, `Resolved` only — never back to Pending), repair photo uploader, and resolution notes.
5. **Admin Analytical Dashboard**
   - Top KPI stat cards (Total/Available/Occupied/Reserved/Maintenance rooms; Total/Pending/In-Progress/On-Hold/Resolved issues; Overdue tasks; Active staff).
   - Recharts visualizations:
     - Classroom Utilization (Bar/Area chart)
     - Maintenance Issues by Category (Donut/Pie chart)
     - Monthly Complaint Trends (Line/Area chart)
     - Issue Priority Distribution (Stacked/Horizontal Bar chart)
     - Staff Performance Overview (Bar chart comparing assigned vs. resolved tasks, plus on-time rate)

---

## 7. Phased Implementation Roadmap

**M1-M7 are the MVP and the demo; S1-S4 are Stretch phases.** Percentages are the suggested share of total hackathon time. Each phase ends with its own checks passing; testing is not deferred to the end. With two or more people, agree the §5 API contract first, then run one backend lane and one frontend lane per phase. Freeze features at about 75% of the time.

### M1: Scaffolding, Schema, Seed & Constraint Test (~10%)
- Initialize `client/` (Vite + React + TS + Tailwind) and `server/` (Express + TS + Prisma); `.env.example` (DB URL, JWT secret, `CAMPUS_TIMEZONE`, booking rules, SLA config, `RESERVED_LOOKAHEAD_MINUTES`, upload settings).
- Prisma schema with all **14 tables** (including `token_version`, `maintenance_source`, `room_blocked`, `unassigned_alert_at`) so no mid-hackathon migrations are needed.
- Custom SQL migration: `btree_gist`, booking exclusion constraint, issue CHECK constraints, partial unique index on active assignments, partial unique indexes for soft-delete uniqueness.
- `seed.ts`: users for all 4 roles, 2 buildings, 12-15 rooms with facilities, a few bookings and issues.
- **Done when:** the migration applies cleanly and a test proves the exclusion constraint rejects overlapping `CONFIRMED` bookings.

### M2: Authentication & App Shell (~10%)
- `/api/auth/*` (registration always creates a Student), JWT middleware with per-request `is_active` check, `authorizeRoles`, ownership checks, helmet/CORS/zod.
- Frontend `AuthContext`, `ThemeContext`, login/register pages, responsive sidebar/header shell with role-based navigation.
- **Done when:** core RBAC tests pass (Student cannot reach Admin routes, staff only see assigned tasks).

### M3: Classrooms, Availability, Floor View & Search (~20%)
- CRUD (soft delete) for Buildings, Floors, Classrooms, Facilities, classroom facility sets (diff/upsert) and classroom photo uploads.
- `availability.service` (§3 rules incl. Reserved lookahead), `GET /api/floors/:floorId/map`, `GET /api/classrooms/:id/schedule`, `GET /api/classrooms` search/filters.
- UI: Admin classroom management; floor card-grid view with building/floor switcher, legend, date/time slot preview and Room Detail Drawer; search page with capacity, facility chips, date and time.
- **Done when:** unit tests cover all four statuses, Reserved lookahead, slot preview never returning Occupied, back-to-back bookings and midnight/timezone boundaries.

### M4: Concurrency-Safe Booking Engine (~15%)
- Transactional booking service (validation rules, `FOR UPDATE` lock, bounded retry, overlap check, `23P01` -> `409` mapping, `Idempotency-Key`, free-slot sweep & `409` conflict alternatives), `check-availability`, own cancellation, Admin cancellation with reason, maintenance toggle that returns `409` with affected bookings, `COMPLETED` cron job.
- UI: Faculty/Admin booking flow, conflict alert banner showing the conflicting window, booking history.
- **Done when:** a concurrency test fires at least 10 parallel overlapping requests and exactly one succeeds.

### M5: Maintenance Reporting, Allocation & Tracking (~25%)
- Issue API with multi-image upload (max 5 images, 5 MB each, magic-byte validated), authenticated image route, AI problem detection & 6-category classification (`POST /api/issues/classify` + `aiClassifier.service` with manual fallback), duplicate report check (`pg_trgm` + `duplicate_of`), EDF issue queue ordering, atomic `complaint_counters` ID generator, default priority rules, `issue_status_history`.
- Core flow: `PENDING` -> `ASSIGNED` -> `IN_PROGRESS` -> `RESOLVED` -> `CLOSED`, with assignment workload/availability enforcement and staff status updates with repair photos and resolution notes.
- Basic in-app notifications (rows + polled bell) for assignment and status changes.
- UI: report form (classroom or general area), complaint ID tracker, Admin queue and assign modal, staff task workbench.
- **Done when:** transition tests for the core path pass and parallel issue creation yields unique, gap-free IDs.

### M6: Admin Dashboard (~5%)
- `/api/analytics/overview` and `/utilization` (counting `CONFIRMED` + `COMPLETED`), issues by category, status/priority distribution; KPI cards plus three Recharts charts.

### M7: Demo, Deployment & Submission (~10%, start before the freeze)
- Deploy with managed PostgreSQL and persistent/private upload storage; load demo seed data; README with setup, custom SQL migration, seed, test and run steps.
- Rehearse a 3-5 minute demo: (1) open the floor map and search a room with a projector for 60 people; (2) book it, then try a second overlapping booking as another user and show the conflict banner; (3) report a broken projector with a photo and show the complaint ID; (4) Admin assigns staff, staff updates status, tracker timeline updates; (5) Admin dashboard. Add a roadmap slide listing the Stretch items.

### S1: Real-Time & Full Notifications (Stretch)
- Socket.IO (authenticated handshake, rooms), notification service with Admin fan-out and `notification:new`, `classroom:statusUpdated` driven by the scheduler snapshot diff.

### S2: Advanced Booking Workflows (Stretch)
- Student request -> approval queue (conflict flags, `BOOKING_CONFLICT`), Admin override with reason, maintenance toggle confirm-and-cancel flow, pending-request expiry.

### S3: Advanced Maintenance (Stretch)
- Full lifecycle (decline, reassign, hold/resume, reject, close, reopen), ranked staff suggestions, facility/room auto-state linkage (§3), overdue and critical-unassigned alerts, monthly trend and staff-performance charts.

### S4: Map, Security Hardening & QA (Stretch)
- SVG floor plan with coordinates, zoom/pan and drag-and-drop layout editor; `token_version` invalidation and forced socket disconnects; rate-limit tuning; Playwright E2E, accessibility and dark-mode checks.

---

## 8. Verification & Testing Plan

- **Booking & Concurrency**
  - Simultaneous overlapping requests for the same room → exactly one `201 Created`, the rest `409 Conflict` (and each `409` includes `alternatives: { sameRoom, otherRooms }`).
  - A direct SQL insert of an overlapping `CONFIRMED` booking is rejected by the exclusion constraint.
  - Back-to-back bookings succeed; past dates, out-of-hours, over-long and over-capacity bookings are rejected; repeated submits with the same `Idempotency-Key` return the original booking.
  - Free-slot finder clips gaps to operating hours, snaps to the 15-minute grid, and drops gaps under 30 minutes.
  - Admin override cancels the displaced booking and notifies its owner; maintenance toggle returns the affected-bookings preview before cancelling.
  - Student request → `PENDING_APPROVAL` → approve (success) and approve-after-slot-taken (`409` + `BOOKING_CONFLICT`).
- **Availability & Scheduler**: live mode returns Occupied/Reserved/Available/Under Maintenance, with Reserved only inside the `RESERVED_LOOKAHEAD_MINUTES` window; slot-preview mode never returns Occupied; bookings flip to `COMPLETED`; *(Stretch)* map updates are emitted when a booking enters the lookahead window, starts and ends; campus-timezone boundaries.
- **Maintenance Workflow**: every allowed transition succeeds and every disallowed one is rejected (e.g., staff cannot set `PENDING`); assignment ↔ issue status sync; workload limit enforced; only one active assignment per issue; EDF queue orders by `due_at` (an aging `LOW` issue overtakes a new `CRITICAL` one); duplicate detection flags similar open issues or matching `classroom_facility_id` within 48h without blocking; complaint IDs unique under parallel creation and reset on a new year; facility/room state restored when the last blocking issue is resolved; non-classroom issues can be reported; AI classification maps context + image(s) into one of the 6 target categories (`PROJECTOR_SMART_BOARD`, `ELECTRICAL`, `FURNITURE_SHORTAGE`, `FURNITURE_DEFECT`, `CLEANING`, `OTHER`) and falls back cleanly to manual selection on timeout/error.
- **Data Integrity**: an archived `room_code`/building code can be reused (partial unique indexes); issue CHECK constraints reject a `CLASSROOM` issue without a room and a facility without a room; replacing a room's facility set does not null or delete facility links referenced by issues; a staff user with active assignments cannot be deactivated or role-changed; utilization counts `CONFIRMED` + `COMPLETED` bookings.
- **Maintenance Edge Cases** *(Stretch)*: overdue job ignores completed/declined/reassigned/on-hold assignments and fires once; a `CRITICAL` issue left `PENDING` triggers exactly one unassigned alert; reassign from `IN_PROGRESS`/`ON_HOLD` returns the issue to `PENDING`; a room with `maintenance_source = MANUAL` is never auto-restored; a room blocked by two issues returns to `ACTIVE` only after both are resolved; a facility with two open issues stays non-operational until both are resolved; reopen re-applies the facility state.
- **RBAC Security Checks** (table-driven from the §4 matrix): Students can create only `PENDING_APPROVAL` booking requests and cannot access Admin analytics or approve anything; Faculty cannot approve bookings; Maintenance Staff can only update tasks assigned to them; non-owners get only the limited complaint tracking view; the role field in public registration is ignored.
- **Auth & Sockets**: expired/deactivated/role-changed tokens are rejected on REST; *(Stretch)* the same on the Socket.IO handshake, **and already-connected sockets of a demoted/deactivated user are force-disconnected**; a password change returns a fresh working token; auth endpoints block the 11th failed login per `IP + email` window while ignoring successful logins.
- **Uploads**: fake extensions, files over 5 MB, and more than 5 files are rejected; issue images are not reachable without authorization; the limited complaint-tracking view returns no image URLs.
- **UI/UX & Responsiveness**: Light/Dark mode contrast, interactive floor map clicks/filters across desktop/tablet/mobile viewports, status legibility without color, loading/empty/error states on every view, and *(Stretch)* AABB layout validation rejecting overlapping or out-of-bounds rooms while allowing touching edges.

---

## 9. Out of Scope (Future Enhancements)
- Recurring/weekly timetable bookings and semester timetable import.
- Email/SMS/push notifications (in-app only for now).
- QR code on each room that opens a pre-filled issue report.
- Calendar (ICS) export and booking reminders.
- Bulk user import via CSV.

---

## 10. Change Log (v2 -> v3)

**Logic fixes**
1. Live mode now has a defined Reserved state (lookahead window), so the map and the Reserved KPI are no longer always empty/zero.
2. Occupied vs. Reserved contradiction removed: Occupied is live-only; slot preview returns only Reserved/Available.
3. Overdue job restricted to active (`ASSIGNED`/`ACCEPTED`) assignments; completed, declined, reassigned and on-hold ones are ignored.
4. Utilization counts `CONFIRMED` + `COMPLETED` bookings.
5. Lifecycle completed: reassign from `IN_PROGRESS`/`ON_HOLD`, explicit resume from hold, reopen re-applies facility state.
6. Room auto-restore tracks its cause (`maintenance_source`, `room_blocked`), so rooms can no longer get stuck or be restored wrongly; shared facility/room blockers are handled.
7. Added the critical-unassigned alert so urgent unassigned issues escalate before the SLA clock starts.

**Schema and design fixes**
8. Partial unique indexes make soft-deleted codes reusable.
9. `facility_id` renamed to `classroom_facility_id` with `ON DELETE RESTRICT`; facility-set replacement is a diff/upsert.
10. `specializations` is now an enum array matching issue categories.
11. Stronger issue CHECK constraints.
12. Staff profile lifecycle (creation, deactivation and role-change guards).

**Security fixes**
13. Already-connected sockets are force-disconnected when `token_version` changes; password change returns a fresh token.
14. Photos removed from the limited tracking view; issue images may not use public storage URLs; persistent storage guidance added.

**Process fixes**
15. MVP vs. Stretch split, time budget, freeze point, and a demo/deployment phase (§1A, §7).
16. Floor map uses a card grid in the MVP; coordinates and a drag-and-drop layout editor moved to Stretch.

**Extra consistency fixes found while editing:** RBAC matrix no longer lets Admin "accept/decline" tasks (the API never allowed it; Admin can update status on behalf of staff); `approve` now re-runs validation step 1 too; the maintenance-toggle confirm step recomputes affected bookings under the room lock.

**v3.1 additions (AI issue classification & `algo.md` sync):**
17. Added AI problem detection & 6-category classification (`PROJECTOR_SMART_BOARD`, `ELECTRICAL`, `FURNITURE_SHORTAGE`, `FURNITURE_DEFECT`, `CLEANING`, `OTHER`) via `POST /api/issues/classify` and `aiClassifier.service` with manual fallback.
18. Integrated `algo.md` features: booking `Idempotency-Key`, bounded retry + `READ COMMITTED` note, `409` conflict alternatives (`sameRoom` / `otherRooms`), weighted best-fit room & staff ranking, EDF issue queue ordering, `pg_trgm` duplicate report detection (`duplicate_of`), dual auth rate limiting, cursor pagination, `config/algorithms.ts`, and Stretch AABB map validation.
