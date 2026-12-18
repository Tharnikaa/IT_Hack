# Campus360 – Integrated Campus Classroom & Maintenance Management System

**Campus360** is a full-stack, role-based smart campus platform for managing classroom availability, conflict-free room bookings, AI-assisted maintenance issue reporting, staff allocation, interactive floor maps, and campus analytics.

---

## Project Overview & Key Features

- **Role-Based Portals**: Dedicated workflows for **Admin / Dean / HOD**, **Faculty**, **Maintenance Staff**, and **Students** with JWT-based authentication.
- **Conflict-Free Classroom Booking**: Time-slot booking with approval workflows, daily booking windows, and a PostgreSQL `btree_gist` exclusion constraint (`no_overlapping_confirmed_bookings`) to prevent double-booking at the database level.
- **Interactive Floor Maps & Classroom Directory**: Browse buildings, floors, room capacities, and live availability across campus.
- **AI-Assisted Maintenance & Issue Tracking**: Report classroom/facility issues with photo uploads, automatic classification (Gemini Vision API with built-in keyword/manual fallback), spam detection (`SPAM_MODE`), expertise-based staff routing, and SLA tracking.
- **Automated Background Scheduler**: Runs every minute via `node-cron` to complete finished bookings, expire unapproved pending requests, and trigger overdue SLA & critical unassigned issue alerts.
- **Analytics & Notifications**: Campus utilization metrics, maintenance resolution analytics, and real-time in-app notifications.

---

## Tech Stack & Project Structure

- **`client/`** — React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Lucide Icons (runs on `http://localhost:5173`)
- **`server/`** — Node.js, Express, TypeScript, Prisma ORM, PostgreSQL, `node-cron` (runs on `http://localhost:5000`)
- **`docker-compose.yml`** — Full-stack Docker setup: PostgreSQL 16 (`postgres:16-alpine`) on port `5432`, Node/Express `backend` (`server/Dockerfile`) on port `5000`, and Nginx `frontend` (`client/Dockerfile`) on port `5173`
- **`.env.example`** — Environment variable template

### Prerequisites
- **Git**
- **Node.js** (v18+ or v20+ recommended) and **npm**
- **Docker** (recommended for local PostgreSQL or full-stack Docker) or an external PostgreSQL 16+ / Supabase database

---

## Quick Start (Clone & Run on Another Laptop)

### 1. Clone the Repository
```bash
git clone -b front-end https://github.com/Tharnikaa/IT_Hack.git
cd IT_Hack
```

### 2. Environment Setup
Copy `.env.example` to `server/.env` (`.env` files are gitignored, so you must create this on each machine; the backend loads root `.env` first and then `server/.env`, so `server/.env` takes precedence):

```powershell
# Windows PowerShell
Copy-Item .env.example server/.env
```
```bash
# macOS / Linux
cp .env.example server/.env
```

Edit `server/.env`:
1. Set **`JWT_SECRET`** to a strong random string.
2. *(Optional)* Set **`GEMINI_API_KEY`** for multimodal AI issue classification. If omitted, the backend automatically uses the built-in keyword/manual fallback.
3. *(Optional, for Supabase instead of local Docker Postgres)* In **Supabase Dashboard -> Connect**, copy the IPv4-compatible pooler URIs (`aws-0-<region>.pooler.supabase.com`) and set:
   - **`DATABASE_URL`**: Transaction pooler URI (`...:6543/postgres?pgbouncer=true`)
   - **`DIRECT_URL`**: Session pooler URI (`...:5432/postgres`)

### 3. Run the Application

#### Option A: Local Development Mode (Recommended for Development)
1. **Start PostgreSQL via Docker:**
   ```bash
   docker compose up -d postgres
   ```
   This starts `campus360-postgres` on `localhost:5432` with database `campus360` (`postgres` / `postgres`).

2. **Install backend dependencies, run Prisma migrations, and seed demo data:**
   ```bash
   cd server
   npm install
   npm run prisma:generate
   npm run prisma:migrate
   npm run prisma:seed
   ```
   > The initial migration (`server/prisma/migrations/20261218000000_init/migration.sql`) creates all 14 tables, enables `btree_gist` and `pg_trgm`, and adds `no_overlapping_confirmed_bookings`, partial unique indexes for soft deletes, and `CHECK` constraints. Use `npm run prisma:migrate:dev` if creating new schema migrations during development.

3. **Install frontend dependencies:**
   ```bash
   cd ../client
   npm install
   ```

4. **Start backend and frontend** (from the project root in two separate terminals):
   ```bash
   # Terminal 1 — Backend API (http://localhost:5000, health check: /api/health)
   npm run dev:server

   # Terminal 2 — Frontend Vite dev server (http://localhost:5173)
   npm run dev:client
   ```
   *(Alternatively, run `npm run dev` inside `server/` and `client/` respectively.)*

#### Option B: Full Stack via Docker (`postgres` + `backend` + `frontend`)
1. **Build and start all services:**
   ```bash
   docker compose up -d --build
   ```
   - Starts `campus360-postgres` (`5432`), `campus360-backend` (`5000`), and `campus360-frontend` (`5173`, override with `FRONTEND_PORT`).
   - The backend automatically runs `npx prisma migrate deploy` on startup and persists uploads in the `campus360_uploads` volume.
   - The frontend proxies `/api/` and `/uploads/` to `API_UPSTREAM` (defaults to `http://backend:5000`).

2. **Seed the demo accounts and sample data:**
   ```bash
   docker compose exec backend npm run prisma:seed
   ```

3. **Stop all services when done:**
   ```bash
   docker compose down
   ```

---

## Key Environment Variables

| Variable | Default | Description |
| :--- | :--- | :--- |
| `PORT` | `5000` | Backend API server port |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin(s), comma-separated |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/campus360` | Prisma pooled connection string |
| `DIRECT_URL` | `postgresql://postgres:postgres@localhost:5432/campus360` | Direct PostgreSQL connection for migrations |
| `JWT_SECRET` | — | Secret key for signing JWTs |
| `JWT_EXPIRES_IN` | `8h` | JWT expiration duration |
| `GEMINI_API_KEY` | `""` | Optional Gemini API key for issue classification |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Gemini model name |
| `CAMPUS_TIMEZONE` | `Asia/Kolkata` | Timezone for booking rules and scheduler |
| `BOOKING_OPEN_TIME` / `BOOKING_CLOSE_TIME` | `07:00` / `21:00` | Daily booking window |
| `MAX_BOOKING_HOURS` / `MAX_ADVANCE_DAYS` | `4` / `90` | Max duration and advance booking window |
| `UPLOAD_DIR` | `./uploads` | Local directory for classroom and issue uploads |
| `SPAM_MODE` | `SHADOW` | Spam detection pipeline (`OFF`, `SHADOW`, `FLAG_ONLY`, `FULL`) |

---

## Seeded Demo Accounts (Password: `Campus@123`)

- **Admin:** `admin@campus360.edu`
- **Dean:** `dean@mitindia.edu`
- **HODs (9 departments):** `hod.ae@mitindia.edu`, `hod.am@mitindia.edu`, `hod.ee@mitindia.edu`, `hod.ie@mitindia.edu`, `hod.pt@mitindia.edu`, `hod.rpt@mitindia.edu`, `hod.it@mitindia.edu`, `hod.ct@mitindia.edu`, `hod.dash@mitindia.edu`
- **Faculty:** `faculty@campus360.edu`, `faculty2@campus360.edu`, `meera.it@mitindia.edu`, `karthik.ct@mitindia.edu`
- **Maintenance Staff:** `staff@campus360.edu`, `staff.av@campus360.edu`
- **Student:** `student@campus360.edu`, `2023506001@mitindia.edu`

---

## Production Build & Tests

### Production Build
```bash
# From project root
npm run build
```
Or individually:
- **Backend (`server/`):** `npm run build` then `npm start` (compiles TypeScript into `server/dist/` and runs `node dist/index.js`).
- **Frontend (`client/`):** `npm run build` then `npm run preview` (bundles into `client/dist/`).

### Running Tests
```bash
# From project root
npm test
```
Or run server/client tests separately (`npm run test:server` / `npm run test:client`). The server Jest suite (`jest --runInBand`) covers availability, booking rules, parallel booking, issue expertise routing, issue state machine, notifications, and integration (`server/tests/*.test.ts`).
