# Campus360 – Integrated Campus Classroom & Maintenance Management System
## Implementation Plan (v2 – revised after review)

---

## 1. Project Overview & Goals

**Campus360 (Smart Campus Management System)** is a centralized, role-based web platform for universities and colleges to manage classroom availability, room reservations, infrastructure issue reporting, and maintenance workflows in real time.

### Problem Statement Traceability
| Requirement from problem statement | Where it is covered |
| :--- | :--- |
| Classroom registration and management | §3 (`buildings`, `floors`, `classrooms`, `facilities`), §5 Classrooms API, Phase 3 |
| Floor-wise availability visualization | §3 availability rules, §5 Floor Map API, §6 Module 1, Phase 4 |
| Room search by capacity and facilities | §5 `GET /api/classrooms`, §6 Module 2, Phase 5 |
| Classroom booking and conflict detection | §3 booking rules & concurrency, §5 Bookings API, Phase 5 |
| Maintenance issue reporting with images | §3 `maintenance_issues`, `issue_images`, §5 Issues API, Phase 6 |
| Issue categorization and priority assignment | §3 priority & SLA rules, Phase 6 |
| Staff allocation | §3 `staff_assignments`, §5 Staff Allocation API, Phase 6 |
| Maintenance status tracking | §3 issue lifecycle & `issue_status_history`, tracker UI, Phase 6 |
| Admin dashboard | §5 Analytics API, §6 Module 5, Phase 7 |

### Core Objectives
- Provide a unified, responsive university-style interface with **light and dark mode** using a **Navy Blue, White, and Subtle Teal** design system.
- Deliver **role-specific dashboards** for **Admin**, **Faculty**, **Maintenance Staff**, and **Students**.
- Feature an **interactive visual floor-plan map** showing live classroom statuses (Available, Occupied, Reserved, Under Maintenance) with precisely defined rules (see §3).
- Prevent double bookings and race conditions with **server-side transactional overlap validation backed by a database-level exclusion constraint**.
- Support end-to-end **maintenance issue reporting** (classrooms *and* general campus areas), **staff allocation**, **workload monitoring**, **complaint ID tracking**, and **real-time notifications**.

---

## 2. System Architecture & Technology Stack

```mermaid
flowchart LR
    Client["React + TypeScript + Tailwind CSS\n(Recharts, Lucide Icons, Socket.IO Client)"]
    API["Node.js + Express.js REST API\n(JWT Auth, RBAC, Multer, Socket.IO Server, node-cron)"]
    DB["PostgreSQL Database\n(Prisma ORM + Transactional Locks + Exclusion Constraint)"]
    Storage["Cloudinary / Local Upload Storage\n(Classroom Photos & Issue Images)"]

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
| **Real-time Client** | `socket.io-client` | Live floor map & in-app notifications |
| **Backend** | Node.js, Express.js, TypeScript | Modular REST API & WebSocket server |
| **Database** | PostgreSQL 14+ + Prisma ORM (`btree_gist` extension enabled) | Normalized relational schema, migrations, custom SQL constraints |
| **Auth & Security** | JWT (`jsonwebtoken`), `bcryptjs`, `zod`, `helmet`, `cors` (allow-list), `express-rate-limit` | Stateless auth, password hashing, validation, hardening |
| **Scheduling** | `node-cron` | Booking completion, pending-request expiry, overdue-task alerts, time-based map updates |
| **Date/Time** | `date-fns` + `date-fns-tz` | Campus-timezone-safe date handling |
| **File Uploads** | `multer` + `file-type` (magic-byte validation) + local `/uploads` (optional Cloudinary) | Classroom photos & issue/repair images (max 5 MB each, JPEG/PNG/WebP) |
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
│   │   ├── config/             # Env, DB, Cloudinary, Socket.IO, business rules (hours, SLAs)
│   │   ├── controllers/        # Route handlers
│   │   ├── jobs/               # node-cron schedulers
│   │   ├── middleware/         # Auth, RBAC, error handler, upload, validation
│   │   ├── routes/             # Express route definitions
│   │   ├── services/           # Business logic (availability, booking, issues, analytics, notifications)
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
   - `id` (UUID, PK), `name` (VARCHAR, UNIQUE), `code` (VARCHAR, UNIQUE — e.g., `CSB`, `ENG`), `block_name` (VARCHAR, nullable), `description` (TEXT), `deleted_at` (TIMESTAMPTZ, nullable), `created_at`.
   - Note: the number of floors is **computed** from `floors` (no stored `total_floors`, which could drift).

3. **`floors`**
   - `id` (UUID, PK), `building_id` (UUID, FK -> `buildings.id` ON DELETE RESTRICT), `floor_number` (INT), `floor_name` (VARCHAR — e.g., `Ground Floor`, `1st Floor`), `layout_width` (INT), `layout_height` (INT), `layout_json` (JSONB, nullable — non-room map features such as corridors, stairs, elevators, washrooms: `{ "corridors": [{x,y,w,h}], "stairs": [...], "elevators": [...], "washrooms": [...] }`), `deleted_at` (TIMESTAMPTZ, nullable).
   - Unique Constraint: `(building_id, floor_number)`.

4. **`classrooms`**
   - `id` (UUID, PK), `room_code` (VARCHAR, UNIQUE — e.g., `CSB-101`), `room_number` (VARCHAR), `floor_id` (UUID, FK -> `floors.id` ON DELETE RESTRICT), `seating_capacity` (INT), `room_type` (ENUM: `LECTURE_HALL`, `LAB`, `SEMINAR_ROOM`, `AUDITORIUM`), `status` (ENUM: `ACTIVE`, `UNDER_MAINTENANCE`), `maintenance_until` (DATE, nullable — expected return to service), `photo_urls` (TEXT[] / `String[]` in Prisma), `map_x` (INT, nullable), `map_y` (INT, nullable), `map_width` (INT, nullable), `map_height` (INT, nullable), `deleted_at` (TIMESTAMPTZ, nullable), `created_at`, `updated_at`.
   - Note: `classrooms.status` stores only the room's operational state. Live availability (`AVAILABLE`, `OCCUPIED`, `RESERVED`) is **computed dynamically** (see *Availability Computation Rules* below). `map_*` columns are optional coordinates for the interactive floor map (unpositioned rooms fall back to a floor card grid).
   - Index: `(floor_id, status)`, `seating_capacity`.

5. **`facilities`** (lookup table — new facility types can be added without a code change)
   - `id` (UUID, PK), `name` (VARCHAR, UNIQUE — e.g., `Projector`, `AC`, `Smart Board`, `WiFi`, `Computers`, `Whiteboard`), `icon` (VARCHAR, nullable).

6. **`classroom_facilities`**
   - `id` (UUID, PK), `classroom_id` (UUID, FK -> `classrooms.id` ON DELETE CASCADE), `facility_id` (UUID, FK -> `facilities.id` ON DELETE RESTRICT), `quantity` (INT, default `1`), `is_operational` (BOOLEAN, default `true`).
   - Unique Constraint: `(classroom_id, facility_id)`.
   - Search rule: facility filters only match rows where `is_operational = true`.

7. **`bookings`**
   - `id` (UUID, PK), `classroom_id` (UUID, FK -> `classrooms.id` ON DELETE RESTRICT), `user_id` (UUID, FK -> `users.id` ON DELETE RESTRICT), `title` (VARCHAR — e.g., `CS301 Lecture`), `purpose` (TEXT), `expected_attendees` (INT, nullable; must be ≤ room capacity), `booking_date` (DATE), `start_time` (TIME), `end_time` (TIME), `status` (ENUM: `PENDING_APPROVAL`, `CONFIRMED`, `REJECTED`, `CANCELLED`, `COMPLETED`), `approved_by` (UUID, FK -> `users.id`, nullable), `rejection_reason` (TEXT, nullable), `cancelled_by` (UUID, FK -> `users.id`, nullable), `cancellation_reason` (TEXT, nullable), `created_at`, `updated_at`.
   - Constraint: `CHECK (end_time > start_time)`.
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
   - `id` (UUID, PK), `complaint_id` (VARCHAR, UNIQUE — e.g., `CMP-2026-0042`, see *Complaint ID Generation*), `reported_by` (UUID, FK -> `users.id` ON DELETE RESTRICT), `building_id` (UUID, FK -> `buildings.id`), `floor_id` (UUID, FK -> `floors.id`, nullable), `classroom_id` (UUID, FK -> `classrooms.id`, **nullable**), `location_type` (ENUM: `CLASSROOM`, `CORRIDOR`, `WASHROOM`, `STAIRS_LIFT`, `OUTDOOR`, `OTHER`), `location_description` (VARCHAR, nullable — e.g., "Near Gate 2 water cooler"), `facility_id` (UUID, FK -> `classroom_facilities.id` ON DELETE SET NULL, nullable — the equipment affected, e.g., the projector), `category` (ENUM: `ELECTRICAL`, `PLUMBING`, `FURNITURE`, `AIR_CONDITIONING`, `PROJECTOR_SMART_BOARD`, `INTERNET_NETWORK`, `CLEANING`, `OTHER`), `priority` (ENUM: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `is_safety_hazard` (BOOLEAN, default `false`), `makes_room_unusable` (BOOLEAN, default `false`), `status` (ENUM: `PENDING`, `ASSIGNED`, `IN_PROGRESS`, `ON_HOLD`, `RESOLVED`, `CLOSED`, `REJECTED`), `description` (TEXT), `resolution_notes` (TEXT, nullable), `resolved_at` (TIMESTAMPTZ, nullable), `closed_at` (TIMESTAMPTZ, nullable), `created_at`, `updated_at`.
   - Constraint: `CHECK (classroom_id IS NOT NULL OR location_description IS NOT NULL)`.
   - Location integrity: when `classroom_id` is supplied, the server **derives** `floor_id` and `building_id` from the classroom (client-supplied values are ignored), so they can never disagree. For non-classroom locations the reporter selects Building (required) and Floor (optional).
   - Indexes: `complaint_id`, `status`, `priority`, `category`, `created_at`, `classroom_id`.

9. **`issue_images`**
   - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `image_url` (VARCHAR), `image_type` (ENUM: `REPORTED`, `REPAIR_COMPLETED`), `uploaded_by` (UUID, FK -> `users.id`), `created_at`.
   - Limit: max 5 `REPORTED` and max 5 `REPAIR_COMPLETED` images per issue.

10. **`issue_status_history`** (powers the complaint tracking timeline and audit trail)
    - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `from_status` (ENUM, nullable for first entry), `to_status` (ENUM), `changed_by` (UUID, FK -> `users.id`), `note` (TEXT, nullable), `created_at`.
    - Index: `(issue_id, created_at)`.

11. **`maintenance_staff`**
    - `id` (UUID, PK), `user_id` (UUID, UNIQUE, FK -> `users.id` ON DELETE CASCADE), `specialization` (VARCHAR — e.g., `Electrical & HVAC`; matched against issue `category`), `is_available` (BOOLEAN, default `true`), `max_active_tasks` (INT, default `5`).

12. **`staff_assignments`**
    - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `staff_id` (UUID, FK -> `maintenance_staff.id` ON DELETE RESTRICT), `assigned_by` (UUID, FK -> `users.id`), `deadline` (TIMESTAMPTZ), `accepted_at` (TIMESTAMPTZ, nullable), `decline_reason` (TEXT, nullable), `overdue_notified_at` (TIMESTAMPTZ, nullable), `assignment_status` (ENUM: `ASSIGNED`, `ACCEPTED`, `ON_HOLD`, `COMPLETED`, `DECLINED`, `REASSIGNED`), `created_at`, `updated_at`.
    - Index: `(staff_id, assignment_status)`, `issue_id`.
    - Constraint: partial unique index `UNIQUE (issue_id) WHERE assignment_status IN ('ASSIGNED','ACCEPTED','ON_HOLD')` — at most one **active** assignment per issue.
    - **Workload definition:** a staff member's active workload = count of their assignments in `ASSIGNED`, `ACCEPTED` or `ON_HOLD`. Assigning is rejected (`422`) if workload ≥ `max_active_tasks` or `is_available = false` (Admin may override with a flag and reason).

13. **`notifications`**
    - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `type` (ENUM, see below), `title` (VARCHAR), `message` (TEXT), `reference_type` (ENUM: `BOOKING`, `ISSUE`, nullable), `reference_id` (UUID, nullable), `is_read` (BOOLEAN, default `false`), `created_at`.
    - Types: `BOOKING_REQUESTED` (to Admins), `BOOKING_CONFIRMED`, `BOOKING_REJECTED`, `BOOKING_CANCELLED`, `BOOKING_CONFLICT` (approval failed because the slot was taken meanwhile), `ISSUE_CREATED` (to Admins), `ISSUE_ASSIGNED` (to staff), `ASSIGNMENT_DECLINED` (to Admins), `ISSUE_STATUS_UPDATED` (to reporter), `ISSUE_RESOLVED` (to reporter), `ISSUE_REOPENED` (to Admins and assigned staff), `ISSUE_OVERDUE` (to Admins and assigned staff).
    - Admin-targeted events are fanned out as one row per active Admin user.
    - Index: `(user_id, is_read, created_at)`.

14. **`complaint_counters`**
    - `year` (INT, PK), `last_value` (INT).

### Availability Computation Rules
Availability is computed by an `availability.service` using the campus-timezone "now" and only `CONFIRMED` bookings (pending requests never block a room):

| Status | Rule |
| :--- | :--- |
| **Under Maintenance** | `classrooms.status = UNDER_MAINTENANCE` (always wins) |
| **Occupied** | A `CONFIRMED` booking overlaps the evaluated window **and** covers the current moment |
| **Reserved** | A `CONFIRMED` booking overlaps the evaluated window but does **not** cover the current moment (future slot preview) |
| **Available** | None of the above |

- **Live mode** (no date/time given): the window is "now"; a room is Occupied if a booking covers now, otherwise Available. The tooltip also shows "Next booking at HH:mm" so rooms with later bookings are not mislabeled.
- **Slot preview mode** (date + start/end given): rooms with an overlapping confirmed booking show **Reserved** (or **Occupied** if the slot includes the current moment).
- KPI counts on the Admin dashboard use live mode.

### Concurrency-Safe Booking Conflict Validation
To prevent double bookings even under simultaneous requests:
1. **Validate input first**: start is not in the past (campus time), within operating hours (`BOOKING_OPEN_TIME`–`BOOKING_CLOSE_TIME`, default 07:00–21:00), duration between 30 minutes and `MAX_BOOKING_HOURS` (default 4, Admin exempt), on a 15-minute grid, within `MAX_ADVANCE_DAYS` (default 90), and `expected_attendees` ≤ classroom capacity.
2. Execute booking creation (and `PATCH /api/bookings/:id/approve`) inside a **PostgreSQL transaction** (`prisma.$transaction`).
3. Acquire a row-level lock on the target classroom (`SELECT id FROM classrooms WHERE id = $1 FOR UPDATE`) so concurrent requests for the same room serialize cleanly.
4. Verify the classroom is not soft-deleted and its `status` is `ACTIVE` (not `UNDER_MAINTENANCE`).
5. Check for any overlapping `CONFIRMED` booking on the same `classroom_id` and `booking_date`:
   $$\text{existing.start\_time} < \text{new.end\_time} \quad \text{AND} \quad \text{existing.end\_time} > \text{new.start\_time}$$
   Back-to-back bookings (one ends exactly when the next starts) are **allowed**.
6. **Auto-Confirmation vs. Approval**: Faculty and Admin bookings are `CONFIRMED` immediately when no conflict exists. **Student requests** enter `PENDING_APPROVAL` (non-blocking until approved). `approve` re-runs steps 2–5; if the slot was taken meanwhile it returns `409` and the requester receives `BOOKING_CONFLICT`. After an approval, the Admin queue flags other pending requests that now overlap so they can be rejected with a reason.
7. If an overlap exists, roll back and return `409 Conflict` with the conflicting booking's time window. The database exclusion constraint is the final safety net; its violation is also mapped to `409`.
8. **Admin Override**: an Admin may pass `overrideConflicts: true` with a mandatory `reason`. Inside the same transaction the conflicting `CONFIRMED` booking(s) are set to `CANCELLED` (with `cancelled_by` and reason) and the displaced users get `BOOKING_CANCELLED` notifications; then the new booking is confirmed.
9. **Cancellation**: a requester may cancel their own booking until its start time; Admin may cancel any booking at any time with a reason.
10. **Maintenance Toggle Side Effect** (single, defined behavior): `PATCH /api/classrooms/:id/status` to `UNDER_MAINTENANCE` first returns `409 REQUIRES_CONFIRMATION` listing affected upcoming `CONFIRMED` bookings (all future ones, or only those up to `maintenance_until` if provided). The Admin resubmits with `confirmCancelBookings: true`; the bookings are then `CANCELLED` with reason "Room under maintenance" and `BOOKING_CANCELLED` notifications are sent. If no bookings are affected, the change applies directly.

### Maintenance Issue Rules

**Priority & SLA (configurable in `config/`):** the reporter selects a *category* and optionally ticks *Safety hazard* / *Room unusable*; they do **not** choose the priority. The system assigns a default; Admin can override it.

| Category | Default priority | Notes |
| :--- | :--- | :--- |
| Electrical, Plumbing | `HIGH` | |
| Air Conditioning, Projector/Smart Board, Internet/Network, Other | `MEDIUM` | |
| Furniture, Cleaning | `LOW` | |
| Any category with *Safety hazard* ticked | `CRITICAL` | Overrides the default |

| Priority | Default resolution deadline (from assignment) |
| :--- | :--- |
| `CRITICAL` | 4 hours |
| `HIGH` | 24 hours |
| `MEDIUM` | 72 hours |
| `LOW` | 7 days |

The Admin can edit the deadline in the assign modal.

**Issue lifecycle and allowed transitions:**

| From | To | Who |
| :--- | :--- | :--- |
| *(new)* | `PENDING` | Reporter (any role) |
| `PENDING` | `ASSIGNED` | Admin (assign) |
| `PENDING` | `REJECTED` | Admin (invalid / duplicate, reason required) |
| `ASSIGNED` | `IN_PROGRESS` | Assigned staff (accept) |
| `ASSIGNED` | `PENDING` | Staff declines (assignment `DECLINED`) or Admin reassigns |
| `IN_PROGRESS` | `ON_HOLD` / back to `IN_PROGRESS` | Assigned staff (reason required for hold) |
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
- In the assign modal, Admin can tick **"Mark room under maintenance"** (pre-ticked when the issue has `makes_room_unusable`); this runs the same confirmation flow as the classroom maintenance toggle above.
- When an issue with `facility_id` is assigned, that facility is set `is_operational = false`; when the issue becomes `RESOLVED`, it is set back to `true`.
- When the last open issue with `makes_room_unusable` for a classroom is `RESOLVED`, the classroom returns to `ACTIVE` automatically (and `maintenance_until` is cleared).

**Complaint ID Generation:** format `CMP-YYYY-XXXX` (year in campus timezone, 4-digit zero-padded counter that **resets each year**). Generated atomically inside the issue-creation transaction using the `complaint_counters` table:
```sql
INSERT INTO complaint_counters (year, last_value) VALUES ($1, 1)
ON CONFLICT (year) DO UPDATE SET last_value = complaint_counters.last_value + 1
RETURNING last_value;
```
The row lock serializes concurrent reports, and a rolled-back transaction leaves no gap. (Run via `prisma.$queryRaw` since Prisma cannot call this natively.)

### Background Scheduler (`node-cron`, runs every minute)
- Mark `CONFIRMED` bookings whose end time has passed as `COMPLETED`.
- Expire `PENDING_APPROVAL` requests whose start time has passed (set `REJECTED` with reason "Expired – start time passed") and notify the requester.
- Detect rooms whose computed status changed because a booking started or ended, and emit `classroom:statusUpdated` for them.
- For assignments past `deadline` with `overdue_notified_at IS NULL`, send `ISSUE_OVERDUE` once and set `overdue_notified_at`.

---

## 4. Authentication, Security & Role-Based Access Control (RBAC)

### Authentication Flow
- **Registration**: Validates email format and a strong password policy (min 8 chars, uppercase, lowercase, number, special character), hashes the password with `bcryptjs` (12 salt rounds). Public registration **always** creates a `STUDENT`; any `role` field in the request body is ignored. `FACULTY`, `MAINTENANCE_STAFF` and `ADMIN` accounts are created by an Admin (`POST /api/users`) or promoted via `PATCH /api/users/:id/role`.
- **Login**: Verifies credentials and `is_active`, then issues a signed JWT containing `{ userId, role, email, tv }` (`tv` = `token_version`) with an 8-hour expiry.
- **Token invalidation**: `authenticateJWT` checks that the user is still active and that `tv` matches the stored `token_version`. Role changes, deactivation and password changes increment `token_version`, instantly invalidating old tokens.
- **Logout**: Stateless — the client discards the token and disconnects Socket.IO. (`POST /api/auth/logout` exists only to disconnect the socket and write an audit entry; server-side revocation relies on `token_version`.)
- **Authorization Middleware**: `authenticateJWT` + `authorizeRoles(...allowedRoles)` on every protected endpoint, plus **ownership checks** (e.g., staff only on tasks assigned to them, users only on their own bookings/issues).

### Security & Operational Requirements
- `helmet`, CORS allow-list, and `express-rate-limit` (strict on `/api/auth/*`).
- All inputs validated with `zod`; Prisma parameterized queries (and parameters for any raw SQL).
- **Uploads:** validate real file type by magic bytes (`file-type`), enforce MIME allow-list (JPEG/PNG/WebP), 5 MB per file, max 5 files per request, rename files to random UUIDs, and send `X-Content-Type-Options: nosniff`. Classroom photos are served statically from `/uploads/classrooms`; **issue images are served via an authenticated route** that checks the requester may view that issue.
- **Socket.IO:** the JWT is verified in the connection handshake (same `is_active` and `token_version` checks); unauthenticated sockets are rejected.
- **Complaint tracking privacy:** any authenticated user can look up a complaint ID, but non-owners/non-Admins receive a limited view (status, category, location, timeline, photos) without reporter identity or staff contact details.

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
| Accept / Decline Task, Update Status, Upload Repair Photos | Yes | No | Assigned tasks only | No |
| Admin Analytics Dashboard | Full | No | No | No |
| User & Staff Management | Full | No | Own availability | No |

---

## 5. Backend REST API & Real-Time Events

Role tags in brackets show who may call each endpoint; ownership rules from §4 also apply. **Route order note:** register `GET /api/issues/track/:complaintId` **before** `GET /api/issues/:id`.

### REST API Endpoints
- **Auth**: `POST /api/auth/register` [public], `POST /api/auth/login` [public], `POST /api/auth/logout` [any], `GET /api/auth/me` [any], `PATCH /api/auth/password` [any]
- **Users & Staff**: `GET /api/users` [Admin], `POST /api/users` [Admin — create Faculty/Staff/Admin], `GET /api/users/:id` [Admin], `PATCH /api/users/:id` [Admin — profile, activate/deactivate], `PATCH /api/users/:id/role` [Admin], `GET /api/staff` [Admin — with active workload count], `GET /api/staff/suggestions?issueId=` [Admin — ranked by specialization match and lowest workload], `PATCH /api/staff/:id/availability` [Admin, or Staff for self]
- **Buildings & Floors**: `GET /api/buildings`, `POST /api/buildings` [Admin], `PUT /api/buildings/:id` [Admin], `DELETE /api/buildings/:id` [Admin — soft delete; rejected if active dependents], `GET /api/buildings/:id/floors`, `GET /api/floors/:id`, `POST /api/floors` [Admin], `PUT /api/floors/:id` [Admin — incl. `layout_json`], `DELETE /api/floors/:id` [Admin — soft delete]
- **Facilities**: `GET /api/facilities`, `POST /api/facilities` [Admin], `PUT /api/facilities/:id` [Admin], `DELETE /api/facilities/:id` [Admin — only if unused], `PUT /api/classrooms/:id/facilities` [Admin — replace a room's facility set], `PATCH /api/classrooms/:id/facilities/:facilityId` [Admin — toggle `is_operational`]
- **Classrooms**: `GET /api/classrooms` (search filters: `minCapacity`, `buildingId`, `floorId`, `roomType`, `date`, `startTime`, `endTime`, `facilities[]`, `availableOnly`), `GET /api/classrooms/:id`, `GET /api/classrooms/:id/schedule?date=YYYY-MM-DD` (that day's bookings for the Room Detail Drawer timeline), `POST /api/classrooms` [Admin], `PUT /api/classrooms/:id` [Admin], `DELETE /api/classrooms/:id` [Admin — soft delete], `PATCH /api/classrooms/:id/status` [Admin — confirmation flow, see §3], `POST /api/classrooms/:id/photos` [Admin — multipart], `DELETE /api/classrooms/:id/photos` [Admin — body: photo URL]
- **Interactive Floor Map**: `GET /api/floors/:floorId/map?date=YYYY-MM-DD&startTime=HH:mm&endTime=HH:mm` (returns floor dimensions, `layout_json`, room coordinates, computed status per the availability rules, next booking and active booking summary)
- **Bookings**: `GET /api/bookings` (filtered by user/role/status/date), `GET /api/bookings/:id`, `POST /api/bookings/check-availability`, `POST /api/bookings` [Admin, Faculty, Student(request)], `PATCH /api/bookings/:id/approve` [Admin], `PATCH /api/bookings/:id/reject` [Admin — reason required], `PATCH /api/bookings/:id/cancel` [owner or Admin — reason required for Admin]
- **Maintenance Issues**:
  - `GET /api/issues` (role-scoped: Admin sees all, Staff see assigned, Faculty/Students see own reported; filters: status, priority, category, building, search)
  - `POST /api/issues` (multipart, up to 5 images; generates `complaint_id`; assigns default priority; writes first history row)
  - `GET /api/issues/track/:complaintId` (limited view for non-owners)
  - `GET /api/issues/:id` (full detail incl. images, assignment and `issue_status_history`)
  - `PATCH /api/issues/:id/priority` [Admin]
  - `PATCH /api/issues/:id/status` [assigned Staff / Admin — allowed transitions only, with repair image upload & resolution notes]
  - `PATCH /api/issues/:id/reject`, `PATCH /api/issues/:id/close`, `PATCH /api/issues/:id/reopen` [Admin]
- **Staff Allocation**: `POST /api/issues/:id/assign` [Admin — assigns or reassigns; enforces workload/availability; sets deadline from priority SLA unless provided], `PATCH /api/assignments/:id/accept` [assigned Staff], `PATCH /api/assignments/:id/decline` [assigned Staff — reason required]
- **Analytics (Admin)**: `GET /api/analytics/overview` (KPIs), `GET /api/analytics/utilization`, `GET /api/analytics/maintenance-trends`, `GET /api/analytics/staff-performance`
  - *Utilization* = confirmed booked hours ÷ available operating hours per room, aggregated by day/week/building.
  - *Staff performance* = assigned vs. resolved counts, average resolution time, and on-time (before deadline) rate.
- **Notifications**: `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`

### Socket.IO Real-Time Channels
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
   - Interactive SVG floor plan rendering corridors, stairs/elevators (from `layout_json`) and clickable classroom blocks positioned via `(map_x, map_y, map_width, map_height)`; zoom/pan supported.
   - Hover tooltips showing room code, capacity, current status and next booking; clicking opens a **Room Detail Drawer** with classroom photos, facility badges (non-operational ones flagged), the day's booking timeline (`/classrooms/:id/schedule`), and quick actions: **"Book Room"** (Faculty/Admin), **"Request Room"** (Student), and **"Report Issue"** (all users).
   - Subscribes to `floor:<id>` socket updates; falls back to a 60-second poll if the socket disconnects.
2. **Classroom Search & Booking Engine**
   - Multi-criteria filter panel (seating capacity slider/input, building, floor, room type, date, start/end time, multi-select facility chips).
   - Instant availability check before submission, clear conflict alert banner showing the conflicting window, booking confirmation modal, cancellation flow, and Admin approval queue (with conflict flags and an Override modal that requires a reason).
   - Students see the same flow labeled "Request", with a status badge (`Pending approval` / `Confirmed` / `Rejected` + reason).
3. **Maintenance Reporting & Complaint Tracker**
   - Guided complaint form: location type selector (Classroom with cascading Building -> Floor -> Classroom dropdowns, **or** other campus area with Building/Floor + free-text location), affected facility (when a classroom is chosen), category selector, *Safety hazard* and *Room unusable* checkboxes, drag-and-drop multi-image uploader (max 5), and an instant **Complaint ID** receipt modal. Priority is shown as the system-assigned default (read-only for non-Admins).
   - Dedicated "Track Complaint" search bar/page showing a timeline built from `issue_status_history` (`Reported` -> `Assigned` -> `In Progress` -> `Resolved` -> `Closed`), an **On Hold** banner with reason when applicable, and before/after photos.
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

Each phase ends with its own tests passing (Definition of Done); testing is not deferred to the end.

### Phase 1: Project Scaffolding, Database & Test Harness
- Initialize `client/` (Vite + React + TS + Tailwind CSS) and `server/` (Express + TS + Prisma).
- Configure PostgreSQL connection, environment variables (`.env.example`: DB URL, JWT secret, `CAMPUS_TIMEZONE`, booking rules, SLA config, upload settings), and Prisma schema with all **14 tables**, constraints, and indexes.
- Add the custom SQL migration (`btree_gist`, booking exclusion constraint, issue location CHECK, partial unique index on active assignments).
- Create the initial `seed.ts` (users for all 4 roles, 1 building, a few rooms) so every later phase has data; expand it phase by phase.
- Set up Jest + Supertest and Vitest. **Done when:** migration applies cleanly and a test proves the exclusion constraint rejects overlapping confirmed bookings.

### Phase 2: Authentication, RBAC, Core Layout & Realtime/Notification Infrastructure
- Implement `/api/auth/*`, password validation, JWT middleware with `token_version` checks, role guards, ownership checks, helmet/CORS/rate limiting.
- Set up Socket.IO (authenticated handshake, rooms) and the **notification service** (`createNotification` with Admin fan-out + `notification:new` emit) plus `/api/notifications/*`, so later phases can simply call it.
- Build frontend `AuthContext`, `ThemeContext` (Light/Dark), `SocketContext`, login/register pages, responsive sidebar/header shell with role-based navigation, and the Notification Bell.
- **Done when:** table-driven RBAC tests pass and a deactivated/role-changed user's old token is rejected.

### Phase 3: Campus & Classroom Management
- Build CRUD (soft delete) APIs for Buildings, Floors (incl. `layout_json`), Classrooms, Facilities, classroom facility sets, and photo uploads with validation.
- Build Admin Classroom Management UI (table/card view, add/edit modal with facility toggles, photo uploads, optional floor-map coordinates/grid placement, and archive confirmation).
- Expand seed to 3 buildings and 15–20 classrooms with coordinates and facilities.

### Phase 4: Availability Engine, Interactive Floor Map & Real-Time Sync
- Implement `availability.service` (rules from §3) and `GET /api/floors/:floorId/map` and `GET /api/classrooms/:id/schedule`.
- Implement the `node-cron` scheduler (booking completion, status-change emission).
- Build the interactive SVG floor map (building/floor switching, legend, zoom/pan, slot preview, Room Detail Drawer) and integrate Socket.IO floor rooms.
- **Done when:** unit tests cover all four statuses, back-to-back bookings, midnight/timezone boundaries and time-based flips.

### Phase 5: Classroom Search & Concurrency-Safe Booking Engine
- Implement search/filter API and the transactional booking service (validation rules, `FOR UPDATE` locking, overlap check, exclusion-constraint error mapping, Admin override, cancellation, pending expiry, approve/reject flow, maintenance-toggle confirmation flow).
- Build Faculty/Admin booking UI, Student request UI, conflict alert handling, booking history, and the Admin approval queue.
- **Done when:** a concurrency test fires ≥10 parallel overlapping requests and exactly one succeeds.

### Phase 6: Maintenance Reporting, Staff Allocation & Tracking
- Implement issue reporting API with multi-image upload (max 5 images, 5 MB each, magic-byte validated), atomic `complaint_counters`-based `CMP-YYYY-XXXX` generator, default priority/SLA rules, and `issue_status_history`.
- Implement assignment flow (workload/availability enforcement, suggestions, reassign, decline), full lifecycle transitions (hold, resolve, close, reject, reopen), facility/room operational-state linkage, and the overdue job.
- Build issue reporting form (classroom or general area), Complaint ID tracker, Admin allocation & workload view, and Maintenance Staff task workbench.
- **Done when:** transition-table tests pass and parallel issue creation yields unique, gap-free IDs.

### Phase 7: Admin Analytics Dashboard
- Implement `/api/analytics/*` aggregation queries (definitions in §5).
- Build Admin Analytics Dashboard with Recharts and KPI cards.

### Phase 8: Hardening, E2E Testing & Documentation
- Finalize `prisma/seed.ts` with realistic university data (3+ buildings, multiple floors, 15–20 classrooms with coordinates & facilities, users for all 4 roles, sample bookings in every status, and issues across the full lifecycle).
- Run end-to-end role flows (Playwright), responsive/dark-mode checks, and accessibility checks.
- Write comprehensive `README.md` with setup, environment, migration (including the custom SQL), seed, test and run instructions.

---

## 8. Verification & Testing Plan

- **Booking & Concurrency**
  - Simultaneous overlapping requests for the same room → exactly one `201 Created`, the rest `409 Conflict`.
  - A direct SQL insert of an overlapping `CONFIRMED` booking is rejected by the exclusion constraint.
  - Back-to-back bookings succeed; past dates, out-of-hours, over-long and over-capacity bookings are rejected.
  - Admin override cancels the displaced booking and notifies its owner; maintenance toggle returns the affected-bookings preview before cancelling.
  - Student request → `PENDING_APPROVAL` → approve (success) and approve-after-slot-taken (`409` + `BOOKING_CONFLICT`).
- **Availability & Scheduler**: status rules for Available/Occupied/Reserved/Under Maintenance in live and slot-preview modes; bookings flip to `COMPLETED` and map updates are emitted at start/end times; campus-timezone boundaries.
- **Maintenance Workflow**: every allowed transition succeeds and every disallowed one is rejected (e.g., staff cannot set `PENDING`); assignment ↔ issue status sync; workload limit enforced; only one active assignment per issue; complaint IDs unique under parallel creation and reset on a new year; facility/room state restored when the last blocking issue is resolved; non-classroom issues can be reported.
- **RBAC Security Checks** (table-driven from the §4 matrix): Students can create only `PENDING_APPROVAL` booking requests and cannot access Admin analytics or approve anything; Faculty cannot approve bookings; Maintenance Staff can only update tasks assigned to them; non-owners get only the limited complaint tracking view; the role field in public registration is ignored.
- **Auth & Sockets**: expired/deactivated/role-changed tokens are rejected (REST and Socket.IO handshake); auth endpoints are rate-limited.
- **Uploads**: fake extensions, files over 5 MB, and more than 5 files are rejected; issue images are not reachable without authorization.
- **UI/UX & Responsiveness**: Light/Dark mode contrast, interactive floor map clicks/filters across desktop/tablet/mobile viewports, status legibility without color, and loading/empty/error states on every view.

---

## 9. Out of Scope (Future Enhancements)
- Recurring/weekly timetable bookings and semester timetable import.
- Email/SMS/push notifications (in-app only for now).
- QR code on each room that opens a pre-filled issue report.
- Calendar (ICS) export and booking reminders.
- Bulk user import via CSV.
