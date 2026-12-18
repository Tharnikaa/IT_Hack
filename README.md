# Campus360 – Integrated Campus Classroom & Maintenance Management System

Campus360 is a role-based platform for managing classroom availability, conflict-free room bookings, AI-assisted maintenance issue reporting, staff allocation, and campus analytics.

---

## 1. Environment Setup (Supabase + API Keys)

1. Open [`.env`](.env) in the project root (created from [`.env.example`](.env.example)).
2. In your **Supabase Dashboard -> Connect / Database Settings**, copy:
   - **`DATABASE_URL`**: Transaction/Session pooler URI (`...pooler.supabase.com:6543/postgres?pgbouncer=true`)
   - **`DIRECT_URL`**: Direct connection URI (`...pooler.supabase.com:5432/postgres`)
3. Set **`JWT_SECRET`** to a strong random string (at least 32 characters).
4. *(Optional)* Set **`GEMINI_API_KEY`** for multimodal AI issue classification. If omitted, the backend automatically uses the built-in keyword/manual fallback.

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
