# Implementation Plan: Campus360 Spam Detection Pipeline (`spam.md`)

This document maps [`spam.md`](file:///c:/Users/varsh/OneDrive/Desktop/Dynamite/spam.md) onto the current Campus360 codebase (`server/` + `client/`) so it can be implemented cleanly alongside ongoing frontend updates.

---

## 1. Integration Strategy with Ongoing Frontend Updates

Recent commits (such as `4e0cb35`) are actively updating `client/` (department floor maps, `DEAN`/`HOD` role views, camera capture, and `DataContext.tsx` / `mockData.ts`). To avoid merge conflicts:
- **Backend-first, additive changes:** All spam detection, scoring, hard rules, cron jobs, and admin review endpoints live in `server/` with zero breaking changes to existing `POST /api/issues`, `GET /api/issues`, or `POST /api/bookings` response shapes for normal (`CLEAN`) requests.
- **Role mapping note:** `server/prisma/schema.prisma` uses `UserRole.ADMIN` while `client/src/types/index.ts` maps campus oversight to `DEAN` / `HOD`. Backend `ADMIN` endpoints should continue using `authorizeRoles('ADMIN')`, and the frontend API client (`client/src/api/client.ts`) will bridge `DEAN`/`HOD` views to those endpoints.
- **Rollout safety:** Start with `SPAM.mode = 'SHADOW'` in `server/src/config/spam.ts` so existing frontend flows are unaffected while scores and reasons are logged in Postgres.

---

## 2. Packages to Install (`server/`)

Install in `server/package.json`:
- `sharp` — perceptual image hashing (`dHash` 9×8 grayscale resize)
- `an-array-of-english-words` — base English dictionary for `gibberish` detection
- `disposable-email-domains` — blocklist for `POST /api/auth/register`

---

## 3. Database & Prisma Schema (`server/prisma/schema.prisma`)

Create a new Prisma migration after updating `schema.prisma`:

1. **New Enum `SpamStatus`**:
   - `CLEAN`, `FLAGGED`, `QUARANTINED`, `CONFIRMED_SPAM`
2. **Update Enum `NotificationType`**:
   - Add `REPORTING_BLOCKED`
3. **Update `User` (`users`)**:
   - `spamStrikes Int @default(0) @map("spam_strikes")`
   - `lastStrikeAt DateTime? @map("last_strike_at") @db.Timestamptz`
   - `reportingBlockedUntil DateTime? @map("reporting_blocked_until") @db.Timestamptz`
4. **Update `MaintenanceIssue` (`maintenance_issues`)**:
   - `spamScore Decimal? @map("spam_score") @db.Decimal(4, 3)`
   - `spamStatus SpamStatus @default(CLEAN) @map("spam_status")`
   - `spamReasons Json? @map("spam_reasons") @db.JsonB`
   - `spamReviewedBy String? @map("spam_reviewed_by") @db.Uuid`
   - `spamReviewedAt DateTime? @map("spam_reviewed_at") @db.Timestamptz`
   - `textHash String? @map("text_hash") @db.Char(64)`
   - Indexes: `@@index([reportedBy, createdAt])`, `@@index([reportedBy, textHash, createdAt])`, `@@index([spamStatus, createdAt])`
5. **Update `IssueImage` (`issue_images`)**:
   - `phash String? @db.Char(16)` (populated for `REPORTED` images)
6. **New Model `SpamToken` (`spam_tokens`)**:
   - `token String @id @db.VarChar(120)`
   - `spamDf Int @default(0) @map("spam_df")`
   - `hamDf Int @default(0) @map("ham_df")`
7. **Migration SQL note:** Ensure `CREATE EXTENSION IF NOT EXISTS pg_trgm;` is present (already used by `findDuplicateIssues` in `server/src/services/issue.service.ts`).

---

## 4. Configuration (`server/src/config/spam.ts`)

Create `server/src/config/spam.ts` exporting `SPAM` with all thresholds, weights, limits, and feature flags from `spam.md` §14:
- `mode`: `'OFF' | 'SHADOW' | 'FLAG_ONLY' | 'FULL'` (default `'SHADOW'`, overridable via `env.spamMode` in `server/src/config/env.ts`)
- `limits`: `{ STUDENT: { hour: 5, day: 15 }, FACULTY: { hour: 10, day: 30 }, MAINTENANCE_STAFF: { hour: 10, day: 30 }, ADMIN: null }`
- `minLength: 10`, `minTokens: 2`
- `thresholds`: `{ flag: 0.40, quarantine: 0.75, textOnlyCap: 0.74 }`
- `weights`: `bias: -3.0` and feature weights (`userSpamRate`, `selfDuplicate`, `gibberish`, `imageReuse`, `nb`, `profanity`, `links`, `velocity`, `tooShort`, `allCaps`)
- `duplicate`, `image`, `strikes`, `autoRelease`, `naiveBayes`, `booking` settings
- Campus vocabulary seed list (e.g. `projector`, `smartboard`, `bench`, `lectern`, `washroom`, `mcb`, `lan`, `wifi`, etc.) and profanity list.

---

## 5. Core Spam Pipeline Modules (`server/src/services/spam/`)

Break the pipeline into small, testable modules:

| File | Responsibility |
| :--- | :--- |
| `textNormalizer.ts` | Unicode NFKC normalization, lowercase, whitespace collapse, tokenization, leet-speak mapping (`0→o`, `1→i`, `3→e`, `4→a`, `5→s`, `@→a`, `$→s`), and SHA-256 `computeTextHash()`. |
| `contentFeatures.ts` | Stage 2 features in `[0, 1]`: `gibberish` (repeat regex, keyboard-mash regex, Latin-only `>= 70%` dictionary check with stemming so Tamil/Hindi scripts are never penalized), `profanity` (word-boundary regex), `links` (URLs + emails + phones), `allCaps`, `tooShort`. Maintains an in-memory `Set<string>` dictionary refreshed from resolved issues (`df >= 3`). |
| `duplicateAndImage.ts` | Stage 3: `checkSelfDuplicate()` (same-user 24h `text_hash` match OR `pg_trgm` `similarity > 0.8`), `computeDHash()` via `sharp` (9×8 grayscale → 16-char hex), `hammingDistance()`, and `checkImageReuse()` against same-user `REPORTED` images from the last 7 days (`hamming <= 5`). |
| `userBehavior.ts` | Stage 1 hard rules (`assertUserCanReport()`: `reporting_blocked_until` → `403 REPORTING_BLOCKED`, sliding-window hourly/daily SQL counts → `429 REPORT_RATE_LIMITED` with `Retry-After` header, min length/tokens → `422 REPORT_TOO_SHORT`) + Stage 4 features (`userSpamRate` Laplace-smoothed, `velocity`, `spamStrikes`). |
| `naiveBayes.ts` | Stage 5 `nb` feature (`∈ [-1, 1]`): loads `spam_tokens` into memory, activates only when `spamDocs >= 50` and `validDocs >= 200`, clamps prior `P(spam) ∈ [0.2, 0.5]`, and provides `retrainNaiveBayes()` for the nightly job. |
| `spamScorer.ts` | Combines Stages 2–5 via logistic regression (`spamScore`, `reasons`), applies fail-open safeguards (text-only cap `0.74`, `isSafetyHazard` cap `FLAGGED`, `FACULTY`/`MAINTENANCE_STAFF` cap `FLAGGED`, `ADMIN` bypass), and applies `SPAM.mode` (`SHADOW` logs score/reasons but stores `spamStatus = CLEAN`; `FLAG_ONLY` caps `QUARANTINED` to `FLAGGED`). |

---

## 6. Integration into Existing Backend Services & Routes

### 6.1 Maintenance Issues (`server/src/services/issue.service.ts` & `server/src/routes/issues.routes.ts`)
- **`createMaintenanceIssue()`**:
  1. Run Stage 1 hard rules (`assertUserCanReport`) before creating the issue.
  2. Compute `textHash` and `dHash` (`phash`) for uploaded `REPORTED` images.
  3. Run Stages 2–5 (`evaluateIssueSpam()`) unless `SPAM.mode === 'OFF'` or reporter is `ADMIN`.
  4. Persist `spamScore`, `spamStatus`, `spamReasons`, `textHash` on `MaintenanceIssue` and `phash` on `IssueImage`.
  5. **Defer notification:** Only call `notifyAdmins({ type: 'ISSUE_CREATED', ... })` if `spamStatus !== 'QUARANTINED'`.
- **`listIssuesEDF()`**:
  - Add `i.spam_status IN ('CLEAN', 'FLAGGED')` for staff/admin queues so `QUARANTINED` and `CONFIRMED_SPAM` issues never enter the maintenance queue.
- **`GET /api/issues/track/:complaintId`** (`issues.routes.ts`):
  - If `issue.spamStatus === 'QUARANTINED'`, return a sanitized display status/label `"Under review"` to the reporter (never expose `"spam"` or `spamReasons` to non-admins).
- **`canTransitionIssue()`** (`issue.service.ts`):
  - Allow `REJECTED -> PENDING` for `'ADMIN'` to support upheld appeals.

### 6.2 Admin Spam Review, Appeals & Block Override (`server/src/routes/issues.routes.ts` & `users.routes.ts`)
Add the 5 new endpoints (all protected by `authenticateJWT`, and Admin endpoints by `authorizeRoles('ADMIN')`):
1. `GET /api/admin/spam-queue` — Lists `QUARANTINED` (ordered by earliest auto-release deadline) followed by `FLAGGED` (ordered by `spamScore` desc), with `spamReasons`, reporter history/strikes, and images.
2. `PATCH /api/issues/:id/spam-review` — Body `{ verdict: 'NOT_SPAM' | 'SPAM', note?: string }`:
   - `NOT_SPAM`: sets `spamStatus = 'CLEAN'`, `spamReviewedBy`, `spamReviewedAt`. If previously `QUARANTINED`, sends the deferred `ISSUE_CREATED` admin notification.
   - `SPAM`: sets `spamStatus = 'CONFIRMED_SPAM'`, `status = 'REJECTED'`, `resolutionNotes = 'Not a valid maintenance report'`, increments `users.spamStrikes`, sets `lastStrikeAt`. If `spamStrikes >= 3`, sets `reportingBlockedUntil = now + 7 days` and sends `REPORTING_BLOCKED` notification.
3. `POST /api/issues/:id/appeal` — Reporter-only, once per issue when `spamStatus === 'CONFIRMED_SPAM'` and `status === 'REJECTED'`: sets `spamStatus = 'FLAGGED'` and logs history so it re-enters the Admin Spam Review queue. (Admin upholding the appeal uses `PATCH /api/issues/:id/spam-review` with `NOT_SPAM` or transitions `REJECTED -> PENDING` and decrements strike.)
4. `PATCH /api/users/:id/reporting-block` — Admin sets or clears `reportingBlockedUntil` (and optionally resets `spamStrikes`).
5. `GET /api/admin/spam/stats` — Returns counts by `spamStatus`, precision (`CONFIRMED_SPAM / reviewed`), false-positive rate, average review time, and auto-release count.

### 6.3 Booking Spam Rules (`server/src/services/booking.service.ts`)
In `createBooking()` (for `STUDENT` role) and `cancelBooking()`:
- **Pending cap:** Count `PENDING_APPROVAL` bookings for user; if `>= 3`, throw `429` (`BOOKING_PENDING_LIMIT`).
- **Daily cap:** Count bookings created by user in last 24h; if `>= 10`, throw `429` (`BOOKING_DAILY_LIMIT`).
- **Room hoarding:** Check if user has `>= 3` `PENDING_APPROVAL` bookings for overlapping time slots in different rooms; allow creation, but compute/expose `hoardingFlag: true` in Admin booking queue queries.
- **Cancel churn:** On cancellation, if user has `>= 5` cancellations in last 24h, call `notifyAdmins()` (no automatic penalty).

### 6.4 Registration Spam Guards (`server/src/routes/auth.routes.ts`)
- Add `registerLimiter` (`express-rate-limit`: 5 requests/hour per IP).
- Add `GET /api/auth/register-token` (or include a signed timestamp token) so `POST /api/auth/register` verifies minimum fill time (`>= 3s`) and a hidden honeypot field (e.g. `website` must be empty); either trigger returns generic `400`.
- Check email domain against `disposable-email-domains`; reject with `400` (`DISPOSABLE_EMAIL_NOT_ALLOWED`).

---

## 7. Background Jobs (`server/src/jobs/scheduler.ts`)

Extend `startScheduler()` with three new cron tasks:
1. **Every 10 minutes (`*/10 * * * *`)**: `autoReleaseQuarantinedIssues()` — finds `QUARANTINED` issues where `now() >= createdAt + min(24h, 25% of SLA)` (`CRITICAL`: 1h, `HIGH`: 6h, `MEDIUM`: 18h, `LOW`: 24h), updates `spamStatus` to `'FLAGGED'`, and sends the deferred `ISSUE_CREATED` notification to Admins.
2. **Nightly (`0 2 * * *` campus time)**: `retrainNaiveBayes()` + `refreshCampusDictionary()` from resolved issues.
3. **Daily (`0 3 * * *`)**: Expire `spamStrikes` where `lastStrikeAt < now() - 90 days`, and clear expired `reportingBlockedUntil < now()`.

---

## 8. Frontend Integration Points (`client/`)

To be integrated after/alongside the ongoing UI branch changes:
- `client/src/types/index.ts` & `client/src/api/client.ts`: Add `SpamStatus`, `spamScore`, `spamReasons`, and API methods for `/api/admin/spam-queue`, `/api/issues/:id/spam-review`, `/api/issues/:id/appeal`, `/api/users/:id/reporting-block`, `/api/admin/spam/stats`, and `/api/auth/register-token`.
- `client/src/pages/admin/AdminMaintenancePage.tsx`: Add a **Spam Review** tab (showing `QUARANTINED` + `FLAGGED` items, feature contribution breakdown, reporter strike count, and `Approve (Not Spam)` / `Confirm Spam` buttons) + `"Possible spam"` badge on `FLAGGED` items in the main table.
- `client/src/pages/admin/AdminBookingsPage.tsx`: Display `"Possible hoarding"` badge on flagged pending bookings.
- `client/src/pages/student/StudentPages.tsx` & `client/src/pages/faculty/FacultyPages.tsx`: Surface clear messages for `403 REPORTING_BLOCKED`, `429 REPORT_RATE_LIMITED`, and `422 REPORT_TOO_SHORT`; show `"Under review"` for quarantined issues; add an **Appeal** button on spam-rejected issues.
- `client/src/pages/auth/AuthPages.tsx`: Add hidden honeypot input and signed form-load timestamp to registration.

---

## 9. Testing (`server/tests/spam.test.ts`)

Add Jest unit + integration tests covering all cases in `spam.md` §16:
- Stage 1 hard rules (student 6th report in 1h → `429`, admin exempt, blocked user → `403`, short text → `422`).
- Stage 2 content features (`aaaaaa`, `asdfgh`, URLs/phones, ALL CAPS, leet-speak profanity, `"!!!!!"` not penalized, Tamil/Hindi text not penalized by English dictionary).
- Stage 3 duplicates & `dHash` (normalized hash match, `0.8` trigram match, cross-user not penalized, resized/recompressed image Hamming `<= 5`, intra-report photos not penalized).
- Stage 5 combiner & safeguards (4 worked examples in `spam.md` §7.1, text-only cap `0.74`, safety-hazard & Faculty/Staff caps).
- Naive Bayes (off below thresholds, signed score lowers valid text, idempotent retrain).
- Workflow & privacy (quarantined absent from staff queue, `NOT_SPAM` releases & notifies, `SPAM` adds strike & blocks at 3, appeal `REJECTED → PENDING`, auto-release timing, reporter never sees `"spam"`).
- Booking & registration guards (pending/daily caps, hoarding badge, honeypot/fill-time/disposable email).

---

## 10. Recommended Execution Order

1. **Step 1 — Schema & Config:** Update `schema.prisma`, run migration, install packages, add `server/src/config/spam.ts`.
2. **Step 2 — Registration & Booking Guards:** Implement §6.3 and §6.4 (quick wins, isolated from issues).
3. **Step 3 — Spam Pipeline & Issue Integration:** Implement `server/src/services/spam/*`, wire into `issue.service.ts` and `issues.routes.ts` in `SHADOW` mode, add cron jobs in `scheduler.ts`.
4. **Step 4 — Backend Tests:** Add and run `server/tests/spam.test.ts`.
5. **Step 5 — Frontend Integration:** Wire `client/` pages and `api/client.ts` once the active frontend branch updates settle.
6. **Step 6 — Rollout:** Monitor `GET /api/admin/spam/stats` in `SHADOW` → `FLAG_ONLY` → `FULL`, and enable Naive Bayes once label thresholds (50 spam / 200 valid) are reached.
