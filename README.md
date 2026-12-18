# Campus360 – Integrated Campus Classroom & Maintenance Management System

Campus360 is a role-based platform for managing classroom availability, conflict-free room bookings, AI-assisted maintenance issue reporting, staff allocation, and campus analytics.

---

## Tech Stack & Project Structure

- **`client/`** — React 18, TypeScript, Vite, Tailwind CSS, React Router, Recharts, Lucide Icons (runs on `http://localhost:5173`)
- **`server/`** — Node.js, Express, TypeScript, Prisma ORM, PostgreSQL, `node-cron` (runs on `http://localhost:5000`)
- **`docker-compose.yml`** — Local PostgreSQL 16 (`postgres:16-alpine`) container on port `5432`
- **`.env.example`** — Environment variable template

### Prerequisites
- **Node.js** (v18+ or v20+ recommended) and **npm**
- **Docker** (recommended for local PostgreSQL) or an external PostgreSQL 16+ / Supabase database

---

## 1. Database & Environment Setup

### Option A: Local PostgreSQL via Docker (Recommended)

1. Start PostgreSQL from the project root:
   ```bash
   docker compose up -d
   ```
   This starts `campus360-postgres` on `localhost:5432` with database `campus360` (`postgres` / `postgres`).

2. Copy [`.env.example`](.env.example) to `server/.env` (the backend loads root `.env` first and then `server/.env`, so `server/.env` takes precedence):
   ```powershell
   # Windows PowerShell
   Copy-Item .env.example server/.env
   ```
   ```bash
   # macOS / Linux
   cp .env.example server/.env
   ```

3. Set **`JWT_SECRET`** in `server/.env` to a strong random string.
4. *(Optional)* Set **`GEMINI_API_KEY`** for multimodal AI issue classification. If omitted, the backend automatically uses the built-in keyword/manual fallback.

### Option B: Cloud PostgreSQL (Supabase IPv4 Pooler)

1. In your **Supabase Dashboard -> Connect**, copy the IPv4-compatible pooler URIs (`aws-0-<region>.pooler.supabase.com`):
   - **`DATABASE_URL`**: Transaction pooler URI (`...:6543/postgres?pgbouncer=true`)
   - **`DIRECT_URL`**: Session pooler URI (`...:5432/postgres`)
2. Set those values in `server/.env` instead of the `localhost:5432` URLs.

### Key Environment Variables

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

---

## 2. Database Migration & Seed

The initial migration (`server/prisma/migrations/20261218000000_init/migration.sql`) creates all 14 tables, enables `btree_gist` and `pg_trgm`, and adds the PostgreSQL exclusion constraint `no_overlapping_confirmed_bookings`, partial unique indexes for soft deletes, and `CHECK` constraints.

```bash
cd server
npm install
npm run prisma:generate
npm run prisma:migrate
npm run prisma:seed
```

> Use `npm run prisma:migrate:dev` instead of `npm run prisma:migrate` if you are creating new schema migrations during development.

### Seeded Demo Accounts (Password: `Campus@123`)
- **Admin:** `admin@campus360.edu`
- **Faculty:** `faculty@campus360.edu`, `faculty2@campus360.edu`
- **Maintenance Staff:** `staff@campus360.edu`, `staff.av@campus360.edu`
- **Student:** `student@campus360.edu`

---

## 3. Running the Application

Run the backend and frontend in separate terminals.

### Development Mode

**Backend (`server/`):**
```bash
cd server
npm run dev
```
- Starts the API server with `tsx watch` at `http://localhost:5000`
- Health check: `GET http://localhost:5000/api/health`
- Runs a background `node-cron` job every minute to mark finished `CONFIRMED` bookings as `COMPLETED`

**Frontend (`client/`):**
```bash
cd client
npm install
npm run dev
```
- Starts the Vite dev server at `http://localhost:5173`
- Proxies `/api` and `/uploads` requests to `http://localhost:5000`

### Production Build

**Backend (`server/`):**
```bash
cd server
npm run build
npm start
```
Compiles TypeScript into `server/dist/` and starts `node dist/index.js`.

**Frontend (`client/`):**
```bash
cd client
npm run build
npm run preview
```
Type-checks and bundles the React app into `client/dist/`.

---

## 4. Running Tests

```bash
cd server
npm test
```
Runs the Jest test suite (`jest --runInBand`) covering availability, booking rules, issue expertise routing, issue state machine, and notifications (`server/tests/*.test.ts`).
