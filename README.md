# Campus360 – Integrated Campus Classroom & Maintenance Management System

Campus360 is a role-based platform for managing classroom availability, conflict-free room bookings, AI-assisted maintenance issue reporting, staff allocation, and campus analytics.

---

## 1. Local Database & Environment Setup

### Option A: Local PostgreSQL via Docker (Recommended)

1. Start PostgreSQL locally from the project root:
   ```bash
   docker compose up -d
   ```
2. Copy [`.env.example`](.env.example) to `server/.env` (the default `DATABASE_URL` and `DIRECT_URL` already point to `localhost:5432/campus360`):
   ```bash
   # Windows PowerShell
   Copy-Item .env.example server/.env
   # macOS / Linux
   cp .env.example server/.env
   ```
3. Set **`JWT_SECRET`** in `server/.env` to a strong random string (at least 32 characters).
4. *(Optional)* Set **`GEMINI_API_KEY`** for multimodal AI issue classification. If omitted, the backend automatically uses the built-in keyword/manual fallback.

### Option B: Cloud PostgreSQL (Supabase IPv4 Pooler)

1. In your **Supabase Dashboard -> Connect**, copy the IPv4-compatible pooler URIs (`aws-0-<region>.pooler.supabase.com`):
   - **`DATABASE_URL`**: Transaction pooler URI (`...:6543/postgres?pgbouncer=true`)
   - **`DIRECT_URL`**: Session pooler URI (`...:5432/postgres`)
2. Put those into `server/.env` instead of the `localhost:5432` URLs.

---

## 2. Database Migration & Seed

The initial migration (`server/prisma/migrations/20261218000000_init/migration.sql`) creates all 14 tables, enables `btree_gist` and `pg_trgm`, and adds the PostgreSQL exclusion constraint `no_overlapping_confirmed_bookings`, partial unique indexes for soft deletes, and `CHECK` constraints.

```bash
cd server
npm install
npx prisma generate
npm run prisma:migrate
npm run prisma:seed
```

### Seeded Demo Accounts (Password: `Campus@123`)
- **Admin:** `admin@campus360.edu`
- **Faculty:** `faculty@campus360.edu`
- **Maintenance Staff:** `staff@campus360.edu`
- **Student:** `student@campus360.edu`

---

## 3. Running the Application

### Backend (`server/`)
```bash
cd server
npm run dev
```
Runs at `http://localhost:5000` (health check: `GET /api/health`).

### Frontend (`client/`)
```bash
cd client
npm install
npm run dev
```
Runs at `http://localhost:5173` and proxies `/api` and `/uploads` to `http://localhost:5000`.

---

## 4. Running Tests

```bash
cd server
npm test
```
