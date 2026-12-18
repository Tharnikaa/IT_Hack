# Campus360 – Integrated Campus Classroom & Maintenance Management System
## Implementation Plan

---

## 1. Project Overview & Goals

**Campus360 (Smart Campus Management System)** is a centralized, role-based web platform for universities and colleges to manage classroom availability, room reservations, infrastructure issue reporting, and maintenance workflows in real time.

### Core Objectives
- Provide a unified, responsive university-style interface with **light and dark mode** using a **Navy Blue, White, and Subtle Teal** design system.
- Deliver **role-specific dashboards** for **Admin**, **Faculty**, **Maintenance Staff**, and **Students**.
- Feature an **interactive visual floor-plan map** showing live classroom statuses (Available, Occupied, Reserved, Under Maintenance).
- Prevent double bookings and race conditions with **server-side transactional overlap validation**.
- Support end-to-end **maintenance issue reporting**, **staff allocation**, **workload monitoring**, **complaint ID tracking**, and **real-time notifications**.

---

## 2. System Architecture & Technology Stack

```mermaid
flowchart LR
    Client["React + TypeScript + Tailwind CSS\n(Recharts, Lucide Icons, Socket.IO Client)"]
    API["Node.js + Express.js REST API\n(JWT Auth, RBAC, Multer, Socket.IO Server)"]
    DB["PostgreSQL Database\n(Prisma ORM + Transactional Locks)"]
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
| **Real-time Client** | `socket.io-client` | Live floor map & in-app notifications |
| **Backend** | Node.js, Express.js, TypeScript | Modular REST API & WebSocket server |
| **Database** | PostgreSQL + Prisma ORM | Normalized relational schema & migrations |
| **Auth & Security** | JWT (`jsonwebtoken`), `bcryptjs`, `zod` | Stateless auth, password hashing, input validation |
| **File Uploads** | `multer` + local `/uploads` static serving (optional Cloudinary) | Classroom photos & maintenance issue/repair images (max 5 MB, JPEG/PNG/WebP) |

### Repository Structure
```text
campus360/
├── client/                     # React + TypeScript frontend
│   ├── src/
│   │   ├── api/                # Axios/fetch clients & API modules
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
│   │   ├── migrations/         # SQL migrations
│   │   └── seed.ts             # Realistic sample campus dataset
│   ├── src/
│   │   ├── config/             # Env, DB, Cloudinary, Socket.IO setup
│   │   ├── controllers/        # Route handlers
│   │   ├── middleware/         # Auth, RBAC, error handler, upload, validation
│   │   ├── routes/             # Express route definitions
│   │   ├── services/           # Business logic (booking conflict, analytics, notifications)
│   │   └── utils/              # Complaint ID generator, JWT helpers
│   └── package.json
├── .env.example
└── README.md
```

---

## 3. Database Design (PostgreSQL)

All tables use UUID or auto-increment primary keys, explicit foreign keys with appropriate `ON DELETE` rules, unique constraints, and performance indexes.

### Entity-Relationship Overview
```mermaid
erDiagram
    USERS ||--o{ BOOKINGS : creates
    USERS ||--o{ MAINTENANCE_ISSUES : reports
    USERS ||--o| MAINTENANCE_STAFF : "profile for"
    USERS ||--o{ NOTIFICATIONS : receives
    BUILDINGS ||--o{ FLOORS : contains
    FLOORS ||--o{ CLASSROOMS : contains
    CLASSROOMS ||--o{ CLASSROOM_FACILITIES : has
    CLASSROOMS ||--o{ BOOKINGS : "reserved in"
    CLASSROOMS ||--o{ MAINTENANCE_ISSUES : "has issues"
    MAINTENANCE_ISSUES ||--o{ ISSUE_IMAGES : attaches
    MAINTENANCE_ISSUES ||--o{ STAFF_ASSIGNMENTS : "assigned via"
    MAINTENANCE_STAFF ||--o{ STAFF_ASSIGNMENTS : handles
```

### Table Specifications

1. **`users`**
   - `id` (UUID, PK), `full_name` (VARCHAR), `email` (VARCHAR, UNIQUE), `password_hash` (VARCHAR), `role` (ENUM: `ADMIN`, `FACULTY`, `MAINTENANCE_STAFF`, `STUDENT`), `department` (VARCHAR, nullable), `phone` (VARCHAR, nullable), `is_active` (BOOLEAN, default `true`), `created_at`, `updated_at`.
   - Index: `email`, `role`.

2. **`buildings`**
   - `id` (UUID, PK), `name` (VARCHAR, UNIQUE), `code` (VARCHAR, UNIQUE — e.g., `CSB`, `ENG`), `block_name` (VARCHAR), `description` (TEXT), `total_floors` (INT), `created_at`.

3. **`floors`**
   - `id` (UUID, PK), `building_id` (UUID, FK -> `buildings.id` ON DELETE CASCADE), `floor_number` (INT), `floor_name` (VARCHAR — e.g., `Ground Floor`, `1st Floor`), `layout_width` (INT), `layout_height` (INT).
   - Unique Constraint: `(building_id, floor_number)`.

4. **`classrooms`**
   - `id` (UUID, PK), `room_code` (VARCHAR, UNIQUE — e.g., `CSB-101`), `room_number` (VARCHAR), `floor_id` (UUID, FK -> `floors.id` ON DELETE CASCADE), `seating_capacity` (INT), `room_type` (ENUM: `LECTURE_HALL`, `LAB`, `SEMINAR_ROOM`, `AUDITORIUM`), `status` (ENUM: `ACTIVE`, `UNDER_MAINTENANCE`), `photo_urls` (TEXT[] / `String[]` in Prisma), `map_x` (INT, nullable), `map_y` (INT, nullable), `map_width` (INT, nullable), `map_height` (INT, nullable), `created_at`, `updated_at`.
   - Note: `classrooms.status` stores only the room's operational state (`ACTIVE` vs `UNDER_MAINTENANCE`). Live availability (`AVAILABLE`, `OCCUPIED`, `RESERVED`) is **computed dynamically** from `bookings` for the current time or requested time slot. `map_x`, `map_y`, `map_width`, `map_height` store optional coordinates for the interactive floor map (unpositioned rooms fall back to a floor card grid).
   - Index: `(floor_id, status)`, `seating_capacity`.

5. **`classroom_facilities`**
   - `id` (UUID, PK), `classroom_id` (UUID, FK -> `classrooms.id` ON DELETE CASCADE), `facility_name` (ENUM/VARCHAR: `PROJECTOR`, `AC`, `SMART_BOARD`, `WIFI`, `COMPUTERS`, `WHITEBOARD`), `quantity` (INT, default `1`), `is_operational` (BOOLEAN, default `true`).
   - Unique Constraint: `(classroom_id, facility_name)`.

6. **`bookings`**
   - `id` (UUID, PK), `classroom_id` (UUID, FK -> `classrooms.id` ON DELETE CASCADE), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `title` (VARCHAR — e.g., `CS301 Lecture`), `purpose` (TEXT), `booking_date` (DATE), `start_time` (TIME), `end_time` (TIME), `status` (ENUM: `PENDING_APPROVAL`, `CONFIRMED`, `REJECTED`, `CANCELLED`, `COMPLETED`), `approved_by` (UUID, FK -> `users.id`, nullable), `rejection_reason` (TEXT, nullable), `created_at`, `updated_at`.
   - Constraint: `CHECK (end_time > start_time)`.
   - Indexes: `(classroom_id, booking_date, status)`, `(user_id, booking_date)`.

7. **`maintenance_issues`**
   - `id` (UUID, PK), `complaint_id` (VARCHAR, UNIQUE — e.g., `CMP-2026-0042`, generated via a PostgreSQL `SEQUENCE`), `reported_by` (UUID, FK -> `users.id`), `building_id` (UUID, FK -> `buildings.id`), `floor_id` (UUID, FK -> `floors.id`), `classroom_id` (UUID, FK -> `classrooms.id`), `category` (ENUM: `ELECTRICAL`, `PLUMBING`, `FURNITURE`, `AIR_CONDITIONING`, `PROJECTOR_SMART_BOARD`, `INTERNET_NETWORK`, `CLEANING`, `OTHER`), `priority` (ENUM: `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), `status` (ENUM: `PENDING`, `ASSIGNED`, `IN_PROGRESS`, `ON_HOLD`, `RESOLVED`), `description` (TEXT), `resolution_notes` (TEXT, nullable), `resolved_at` (TIMESTAMP, nullable), `created_at`, `updated_at`.
   - Indexes: `complaint_id`, `status`, `priority`, `category`, `created_at`.

8. **`issue_images`**
   - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `image_url` (VARCHAR), `image_type` (ENUM: `REPORTED`, `REPAIR_COMPLETED`), `uploaded_by` (UUID, FK -> `users.id`), `created_at`.

9. **`maintenance_staff`**
   - `id` (UUID, PK), `user_id` (UUID, UNIQUE, FK -> `users.id` ON DELETE CASCADE), `specialization` (VARCHAR — e.g., `Electrical & HVAC`), `is_available` (BOOLEAN, default `true`), `max_active_tasks` (INT, default `5`).

10. **`staff_assignments`**
    - `id` (UUID, PK), `issue_id` (UUID, FK -> `maintenance_issues.id` ON DELETE CASCADE), `staff_id` (UUID, FK -> `maintenance_staff.id` ON DELETE CASCADE), `assigned_by` (UUID, FK -> `users.id`), `deadline` (TIMESTAMP), `accepted_at` (TIMESTAMP, nullable), `assignment_status` (ENUM: `ASSIGNED`, `ACCEPTED`, `COMPLETED`, `REASSIGNED`), `created_at`, `updated_at`.
    - Index: `(staff_id, assignment_status)`, `issue_id`.
    - Note: State transitions are synced with `maintenance_issues.status` inside a transaction (`ASSIGNED` -> issue `ASSIGNED`; `ACCEPTED` -> issue `IN_PROGRESS`; `COMPLETED` -> issue `RESOLVED`). Reassigning marks the previous assignment `REASSIGNED` so only one active assignment exists per issue.

11. **`notifications`**
    - `id` (UUID, PK), `user_id` (UUID, FK -> `users.id` ON DELETE CASCADE), `type` (ENUM: `BOOKING_CONFIRMED`, `BOOKING_CONFLICT`, `BOOKING_CANCELLED`, `BOOKING_APPROVAL`, `ISSUE_ASSIGNED`, `ISSUE_STATUS_UPDATED`, `ISSUE_RESOLVED`), `title` (VARCHAR), `message` (TEXT), `reference_id` (UUID, nullable), `is_read` (BOOLEAN, default `false`), `created_at`.
    - Index: `(user_id, is_read, created_at)`.

### Concurrency-Safe Booking Conflict Validation
To prevent double bookings even under simultaneous requests:
1. Execute booking creation (and `PATCH /api/bookings/:id/approve`) inside a **PostgreSQL transaction** (`prisma.$transaction`).
2. Acquire a row-level lock on the target classroom (`SELECT id FROM classrooms WHERE id = $1 FOR UPDATE`) so concurrent requests for the same room serialize cleanly.
3. Check for any overlapping `CONFIRMED` booking on the same `classroom_id` and `booking_date`:
   $$\text{existing.start\_time} < \text{new.end\_time} \quad \text{AND} \quad \text{existing.end\_time} > \text{new.start\_time}$$
   - **Auto-Confirmation vs. Approval**: Faculty and Admin bookings are `CONFIRMED` immediately when no conflict exists. Student/event requests enter `PENDING_APPROVAL` (non-blocking until approved; `approve` re-runs the `FOR UPDATE` conflict check).
4. Also verify the classroom's `status` is `ACTIVE` (not `UNDER_MAINTENANCE`).
5. If an overlap exists, roll back, return `409 Conflict` with the conflicting booking time window, and optionally emit a `BOOKING_CONFLICT` notification.
6. **Maintenance Toggle Side Effect**: When an Admin sets a classroom to `UNDER_MAINTENANCE`, the system checks for upcoming `CONFIRMED` bookings and either prompts for confirmation or auto-cancels them with `BOOKING_CANCELLED` notifications.

---

## 4. Authentication & Role-Based Access Control (RBAC)

### Authentication Flow
- **Registration**: Validates email format, strong password policy (min 8 chars, uppercase, lowercase, number, special character), hashes password with `bcryptjs` (salt rounds: 10–12). Public registration defaults to `STUDENT` (or `FACULTY` with domain/admin verification); `ADMIN` and `MAINTENANCE_STAFF` accounts are provisioned or promoted by an Admin.
- **Login**: Verifies credentials and issues a signed JWT containing `{ userId, role, email }`.
- **Logout**: Clears client token/session and disconnects Socket.IO authenticated room.
- **Authorization Middleware**: `authenticateJWT` + `authorizeRoles(...allowedRoles)` on every protected endpoint.

### Role Permissions Matrix
| Feature / Module | Admin | Faculty | Maintenance Staff | Student |
| :--- | :---: | :---: | :---: | :---: |
| Interactive Floor Map & Availability | Full | Full | Full | Full |
| Search Classrooms | Yes | Yes | Yes | Yes |
| Book Classrooms / View History | Yes (Instant) | Yes (Instant) | No | Request (`PENDING_APPROVAL`) & View Public Schedule |
| Approve / Reject / Override Bookings | Yes | No | No | No |
| Manage Classrooms, Buildings, Floors | CRUD | Read | Read | Read |
| Report Maintenance Issues | Yes | Yes | Yes | Yes |
| Track Issue by Complaint ID | Yes | Yes | Yes | Yes |
| Assign Staff, Set Deadlines & Priority | Yes | No | No | No |
| Accept Tasks, Update Status, Upload Repair Photos | Yes | No | Assigned Tasks | No |
| Admin Analytics Dashboard | Full | No | No | No |
| User & Staff Management | Full | No | Own Availability | No |

---

## 5. Backend REST API & Real-Time Events

### REST API Endpoints
- **Auth**: `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`
- **Users & Staff**: `GET /api/users`, `PATCH /api/users/:id/role`, `GET /api/staff` (with active workload count), `PATCH /api/staff/:id/availability`
- **Buildings & Floors**: `GET /api/buildings`, `POST /api/buildings`, `PUT /api/buildings/:id`, `DELETE /api/buildings/:id`, `GET /api/buildings/:id/floors`, `POST /api/floors`, `PUT /api/floors/:id`, `DELETE /api/floors/:id`
- **Classrooms**: `GET /api/classrooms` (supports search filters: capacity, building, floor, date, time slot, facilities), `GET /api/classrooms/:id`, `POST /api/classrooms`, `PUT /api/classrooms/:id`, `DELETE /api/classrooms/:id`, `PATCH /api/classrooms/:id/status`
- **Interactive Floor Map**: `GET /api/floors/:floorId/map?date=YYYY-MM-DD&startTime=HH:mm&endTime=HH:mm` (returns floor dimensions, room coordinates, live/time-slot status, and active booking summary)
- **Bookings**: `GET /api/bookings` (filtered by user/role/status), `POST /api/bookings/check-availability`, `POST /api/bookings`, `PATCH /api/bookings/:id/approve`, `PATCH /api/bookings/:id/reject`, `PATCH /api/bookings/:id/cancel`
- **Maintenance Issues**: `GET /api/issues` (role-scoped: Admin sees all, Staff see assigned, Faculty/Students see own reported; filters: status, priority, category, building, search), `POST /api/issues` (multipart upload up to 5 images + PostgreSQL sequence `complaint_id`), `GET /api/issues/track/:complaintId`, `PATCH /api/issues/:id/priority`, `PATCH /api/issues/:id/status` (with repair image upload & resolution notes)
- **Staff Allocation**: `POST /api/issues/:id/assign`, `PATCH /api/assignments/:id/accept`
- **Analytics (Admin)**: `GET /api/analytics/overview` (KPIs), `GET /api/analytics/utilization`, `GET /api/analytics/maintenance-trends`, `GET /api/analytics/staff-performance`
- **Notifications**: `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`

### Socket.IO Real-Time Channels
- Users join a personal room `user:<userId>` and role room `role:<role>` upon connection.
- Events emitted by server:
  - `classroom:statusUpdated` -> updates floor map nodes in real time.
  - `booking:updated` -> refreshes room schedules and booking lists.
  - `issue:updated` -> refreshes maintenance boards.
  - `notification:new` -> pushes toast + increments unread bell count.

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
- **Typography & Layout**: Clean sans-serif (`Inter` / `Plus Jakarta Sans`), collapsible sidebar, sticky top bar (global complaint tracker search, dark/light toggle, notification dropdown, user profile), responsive breakpoints for desktop, tablet, and mobile.

### Key Interactive Modules
1. **Interactive Floor-Wise Availability Map**
   - Building selector tabs + Floor switcher pills + Date/Time-slot preview bar.
   - Interactive SVG floor plan rendering corridors, stairs/elevators, and clickable classroom polygons/blocks positioned via `(map_x, map_y, map_width, map_height)`.
   - Hover tooltips showing room code, capacity, and current status; clicking opens a **Room Detail Drawer** with classroom photos, facility badges, today's booking timeline, and quick actions ("Book Room" for Faculty/Admin or "Report Issue" for all users).
2. **Classroom Search & Booking Engine**
   - Multi-criteria filter panel (seating capacity slider/input, building, floor, date, start/end time, multi-select facility chips).
   - Instant availability check before submission, clear conflict alert banner if overlapping, booking confirmation modal, and cancellation/approval workflows.
3. **Maintenance Reporting & Complaint Tracker**
   - Guided complaint form with cascading Building -> Floor -> Classroom dropdowns, category & priority selectors, drag-and-drop multi-image uploader, and instant **Complaint ID** receipt modal.
   - Dedicated "Track Complaint" search bar/page showing timeline steps (`Reported` -> `Assigned` -> `In Progress` -> `Resolved`) plus before/after photos.
4. **Maintenance Staff Workbench & Admin Allocation**
   - Admin view: Issue queue, staff workload bars, assign-staff modal with deadline picker and priority override.
   - Staff view: "My Assigned Tasks" cards, one-click "Accept Task", status updater (`Pending`, `In Progress`, `On Hold`, `Resolved`), repair photo uploader, and resolution notes.
5. **Admin Analytical Dashboard**
   - Top KPI stat cards (Total/Available/Occupied/Reserved/Maintenance rooms; Total/Pending/In-Progress/Resolved issues; Active staff).
   - Recharts visualizations:
     - Classroom Utilization (Bar/Area chart)
     - Maintenance Issues by Category (Donut/Pie chart)
     - Monthly Complaint Trends (Line/Area chart)
     - Issue Priority Distribution (Stacked/Horizontal Bar chart)
     - Staff Performance Overview (Bar chart comparing assigned vs. resolved tasks)

---

## 7. Phased Implementation Roadmap

### Phase 1: Project Scaffolding & Database Setup
- Initialize `client/` (Vite + React + TS + Tailwind CSS) and `server/` (Express + TS + Prisma).
- Configure PostgreSQL connection, environment variables (`.env.example`), and Prisma schema with all 11 tables, constraints, and indexes.
- Run initial migration and verify schema integrity.

### Phase 2: Authentication, RBAC & Core Layout
- Implement `/api/auth/*` endpoints, password validation, JWT middleware, and role guards.
- Build frontend `AuthContext`, `ThemeContext` (Light/Dark), login/register pages, and responsive sidebar/header shell with role-based navigation.

### Phase 3: Campus & Classroom Management
- Build CRUD APIs for Buildings, Floors, Classrooms, Facilities, and image uploads.
- Build Admin Classroom Management UI (table/card view, add/edit modal with facility toggles, photo uploads, and optional floor-map coordinates/grid placement, plus delete confirmation).

### Phase 4: Interactive Floor-Wise Availability Map & Real-Time Sync
- Implement `GET /api/floors/:floorId/map` with dynamic status calculation based on current/selected time window and maintenance state.
- Build the interactive SVG floor map component with building/floor switching, color legend, zoom/pan, and Room Detail Drawer.
- Integrate Socket.IO for live status updates.

### Phase 5: Classroom Search & Concurrency-Safe Booking Engine
- Implement search/filter API and transactional booking service with row-level locking (`FOR UPDATE`) and overlap validation.
- Build Faculty/Admin Booking UI, conflict alert handling, booking history, cancellation, and Admin approval queue.

### Phase 6: Maintenance Reporting, Staff Allocation & Tracking
- Implement issue reporting API with multi-image upload (max 5 images, 5 MB each, served via `/uploads`) and PostgreSQL sequence-based `complaint_id` generator (`CMP-YYYY-XXXX`).
- Build issue reporting form, Complaint ID tracker, Admin staff allocation & workload view, and Maintenance Staff task workbench (accept, status updates, repair photo upload, resolution notes).

### Phase 7: Admin Analytics Dashboard & In-App Notifications
- Implement `/api/analytics/*` aggregation queries and `/api/notifications/*` endpoints + Socket.IO push events.
- Build Admin Analytics Dashboard with Recharts and global Notification Bell dropdown.

### Phase 8: Seeding, Testing & Documentation
- Write `prisma/seed.ts` with realistic university data (3+ buildings, multiple floors, 15–20 classrooms with coordinates & facilities, users for all 4 roles, sample bookings, and maintenance issues).
- Test all role flows, booking conflict race conditions, file uploads, and responsive layouts.
- Write comprehensive `README.md` with setup, environment, migration, and run instructions.

---

## 8. Verification & Testing Plan

- **API & Concurrency Testing**: Verify that simultaneous booking requests for overlapping slots on the same classroom result in one `201 Created` and one `409 Conflict`.
- **RBAC Security Checks**: Confirm Students cannot access Admin analytics or Booking creation, Faculty cannot approve bookings, and Maintenance Staff can only update tasks assigned to them.
- **UI/UX & Responsiveness**: Test Light/Dark mode contrast, interactive floor map clicks/filters across desktop/tablet/mobile viewports, and loading/empty/error states on every view.
