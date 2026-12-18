# Campus360 – Algorithms & Data-Structure Plan

Companion to `plan.md` (v2). Every algorithm here maps to a requirement in the problem statement and to a phase in the roadmap.

## 0. Design Principles

1. **Campus-scale data is small** (tens of rooms per floor, a handful of bookings per room per day). Prefer simple, provably correct algorithms over clever ones.
2. **Let PostgreSQL do the heavy lifting.** Filtering, ordering and aggregation belong in SQL, not in JavaScript loops.
3. **The database is the source of truth for invariants.** Application checks give friendly errors; constraints guarantee correctness.
4. **Make every score weight configurable** (`server/src/config/algorithms.ts`) so tuning never needs a code change.

## 1. Summary

| # | Area | Algorithm | Phase | Complexity |
| :-- | :--- | :--- | :--- | :--- |
| 1 | Conflict detection | Half-open interval overlap test + GiST exclusion constraint | 1, 5 | O(log n) per insert (index) |
| 2 | Concurrent bookings | Pessimistic row lock (`FOR UPDATE`) + bounded retry | 5 | O(1) lock |
| 3 | Free-slot finder | Sort + sweep over intervals, clipped and snapped to grid | 4, 5 | O(n log n) |
| 4 | Conflict alternatives | Nearest-gap selection + same room-ranking score | 5 | O(n log n) |
| 5 | Room search | SQL hard filters, then weighted best-fit scoring | 5 | O(r log r) |
| 6 | Staff allocation | Hard filter + weighted greedy score | 6 | O(s log s) |
| 7 | Issue queue | Earliest-Deadline-First (EDF) via SQL `ORDER BY` | 6 | O(n log n) |
| 8 | Status tracking | Finite state machine (transition table) | 6 | O(1) |
| 9 | Duplicate reports | Pre-filter + trigram similarity (`pg_trgm`) | 6 | O(k) |
| 10 | Floor-map validation | AABB rectangle overlap + bounds check (at save time) | 3 | O(r) per save |
| 11 | Analytics | SQL aggregation, `generate_series`, window functions | 7 | O(n) scan |
| 12 | Auth rate limiting | Fixed-window limiter keyed by IP + email | 2 | O(1) |

Symbols: n = bookings or issues in scope, r = candidate rooms, s = staff, k = pre-filtered candidates.

---

## 2. Booking Conflict Detection & Concurrency  *(Phase 1 + 5)*

### 2.1 Overlap test
Use **half-open intervals** `[start, end)`, so a booking ending at 10:00 and another starting at 10:00 do **not** conflict.

```ts
type Slot = { start: number; end: number };        // minutes since 00:00, [start, end)
export const overlaps = (a: Slot, b: Slot) => a.start < b.end && a.end > b.start;
```

SQL equivalent used in the transaction:
```sql
SELECT id, start_time, end_time
FROM bookings
WHERE classroom_id = $1 AND booking_date = $2 AND status = 'CONFIRMED'
  AND start_time < $4 AND end_time > $3
LIMIT 1;
```

### 2.2 Database guarantee (custom migration)
```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;
ALTER TABLE bookings ADD CONSTRAINT no_overlapping_confirmed_bookings
  EXCLUDE USING gist (
    classroom_id WITH =,
    tsrange(booking_date + start_time, booking_date + end_time, '[)') WITH &&
  ) WHERE (status = 'CONFIRMED');
```
The `'[)'` range bounds make back-to-back bookings legal. A violation raises SQLSTATE `23P01`, which the API maps to `409 Conflict`.

### 2.3 Locking protocol
Under concurrent requests the lock makes them queue up, so each loser gets a clean `409` with the conflicting window; the constraint only fires if there is a bug.

```ts
export function createBooking(input: BookingInput) {
  return withRetry(() =>
    prisma.$transaction(async (tx) => {
      // 1. Lock the room row first. ALWAYS lock the classroom before any booking rows
      //    (consistent lock order prevents deadlocks).
      await tx.$queryRaw`SELECT id FROM classrooms WHERE id = ${input.classroomId} FOR UPDATE`;

      // 2. Re-check room state, then overlap (each statement sees newly committed rows).
      await assertRoomActive(tx, input.classroomId);
      const clash = await findOverlap(tx, input);
      if (clash) throw new ConflictError(clash);          // -> 409 with clash window

      // 3. Insert (PENDING_APPROVAL for students, CONFIRMED for faculty/admin)
      return tx.booking.create({ data: toBookingData(input) });
    }, { maxWait: 5000, timeout: 10000 })                 // default READ COMMITTED isolation
  );
}
```
**Important:** keep the default `READ COMMITTED` isolation. After a waiting transaction acquires the lock, it must see the other transaction's committed booking. `REPEATABLE READ` would use a stale snapshot.

### 2.4 Bounded retry
Deadlocks are unlikely with a single-row lock, but Admin override and the maintenance toggle touch several rows.

```ts
const RETRYABLE = new Set(['40001', '40P01']);            // serialization failure, deadlock
export async function withRetry<T>(fn: () => Promise<T>, retries = 1): Promise<T> {
  try { return await fn(); }
  catch (e: any) {
    const code = e?.meta?.code ?? e?.code;
    if (retries > 0 && (code === 'P2034' || RETRYABLE.has(code))) return withRetry(fn, retries - 1);
    throw e;
  }
}
```
Retry **once** only; never retry on a real `409` conflict.

### 2.5 Idempotency (double-click protection)
The client generates a UUID when the booking form opens and sends it as `Idempotency-Key`. A unique index `(user_id, idempotency_key)` makes a repeated submit return the original booking instead of creating a second request.

---

## 3. Free-Slot Finder & Conflict Alternatives  *(Phase 4 + 5)*

Input: one room's `CONFIRMED` bookings for one date. The sweep clips gaps to operating hours (07:00–21:00), snaps them to the 15-minute grid, and drops gaps shorter than the 30-minute minimum, which are the plan's booking rules.

```ts
const GRID = 15, MIN_LEN = 30;
const snapUp   = (m: number) => Math.ceil(m / GRID) * GRID;
const snapDown = (m: number) => Math.floor(m / GRID) * GRID;

export function freeSlots(bookings: Slot[], open = 7 * 60, close = 21 * 60, minLen = MIN_LEN): Slot[] {
  const sorted = [...bookings].sort((a, b) => a.start - b.start);
  const gaps: Slot[] = [];
  const push = (from: number, to: number) => {
    const s = snapUp(Math.max(from, open)), e = snapDown(Math.min(to, close));
    if (e - s >= minLen) gaps.push({ start: s, end: e });
  };
  let cursor = open;
  for (const b of sorted) {
    if (b.start > cursor) push(cursor, b.start);
    cursor = Math.max(cursor, b.end);                     // Math.max handles nested bookings
  }
  if (cursor < close) push(cursor, close);
  return gaps;
}
```

### Alternatives when a booking fails
1. **Same room, different time:** take gaps that fit the requested duration, move the start as close to the requested start as possible, and rank by distance in minutes.
```ts
export function nearestSlots(gaps: Slot[], reqStart: number, duration: number, limit = 3): Slot[] {
  return gaps
    .filter(g => g.end - g.start >= duration)
    .map(g => {
      const start = Math.min(Math.max(reqStart, g.start), g.end - duration);
      return { start, end: start + duration };
    })
    .sort((a, b) => Math.abs(a.start - reqStart) - Math.abs(b.start - reqStart))
    .slice(0, limit);
}
```
2. **Same time, different room:** run the room search (§4) for the same slot and rank with the same score, with proximity measured from the room the user originally wanted.

Return both lists inside the `409` response so the UI can offer one-click alternatives.

---

## 4. Room Search & Ranking  *(Phase 5)*

### 4.1 Hard filters (in SQL)
A room is a candidate only if it passes all of these:
```sql
SELECT c.*, f.building_id, f.floor_number
FROM classrooms c
JOIN floors f ON f.id = c.floor_id AND f.deleted_at IS NULL
WHERE c.deleted_at IS NULL
  AND c.status = 'ACTIVE'
  AND c.seating_capacity >= $attendees
  AND ($buildingId IS NULL OR f.building_id = $buildingId)
  AND NOT EXISTS (                                        -- free for the requested slot
        SELECT 1 FROM bookings b
        WHERE b.classroom_id = c.id AND b.booking_date = $date AND b.status = 'CONFIRMED'
          AND b.start_time < $end AND b.end_time > $start)
  AND (SELECT COUNT(*) FROM classroom_facilities cf      -- all REQUIRED facilities, operational only
        WHERE cf.classroom_id = c.id AND cf.is_operational
          AND cf.facility_id = ANY($requiredFacilityIds)) = $requiredCount;
```
Facility matching is done with a `COUNT(...) = N` check against `classroom_facilities` (the schema uses a `facilities` lookup table, so a bitmask is not needed).

### 4.2 Scoring (in application code, on the survivors)
```
score = W.capacity   * capacityFit
      + W.facilities * optionalFacilityMatch
      + W.proximity  * proximity
```
| Component | Definition |
| :--- | :--- |
| `capacityFit` | `attendees / capacity` (1.0 = perfect; prevents wasting a 200-seat hall on 30 people) |
| `optionalFacilityMatch` | matched preferred facilities ÷ requested preferred facilities (1 if none requested) |
| `proximity` | 1 if no preference is given. Different building → 0. Same building → `1 − 0.2 × floorsApart` (min 0). On the same floor, multiply by `1 − 0.5 × distance / floorDiagonal` using the room-center `map_x/map_y` |

Default weights: `capacity 0.5`, `facilities 0.3`, `proximity 0.2`. Sort descending; ties broken by `room_code`.

*Required* facilities are hard filters; *preferred* ("nice to have") facilities only influence the score.

---

## 5. Staff Allocation  *(Phase 6)*

Backs `GET /api/staff/suggestions?issueId=`. The Admin always makes the final choice.

1. **Hard filter:** `is_available = true` and `activeTasks < max_active_tasks` (active = `ASSIGNED`, `ACCEPTED`, `ON_HOLD`). Staff at the limit are shown separately, flagged "over capacity", and need the Admin override flag from the plan.
2. **Score the rest:**
```
score = 0.6 * specializationMatch + 0.4 * (1 - activeTasks / maxActiveTasks)
```
   Tie-break: fewer active tasks, then the staff member who was assigned least recently.
3. **specializationMatch** is 1 if the staff member's specialization covers the issue category, else 0. Use a category → keywords map, or (recommended) store specializations as an array of issue categories so matching is exact.
```ts
const KEYWORDS: Record<Category, string[]> = {
  ELECTRICAL: ['electrical'], PLUMBING: ['plumbing'], AIR_CONDITIONING: ['hvac', 'air'],
  PROJECTOR_SMART_BOARD: ['av', 'projector', 'smart'], INTERNET_NETWORK: ['network', 'it'],
  FURNITURE: ['carpentry', 'furniture'], CLEANING: ['housekeeping', 'cleaning'], OTHER: [],
};
```
Availability is a hard filter, not a score term, because the plan does not allow assigning unavailable staff.

**Hungarian algorithm (optional, deferred).** Admins assign issues one at a time, so bulk optimal matching is rarely needed. Add it only if you build an "Auto-assign all pending" button, and reuse the same cost function (`cost = 1 − score`).

---

## 6. Issue Queue: Earliest-Deadline-First  *(Phase 6)*

Your priorities already map to SLAs (Critical 4h, High 24h, Medium 72h, Low 7d). Ordering by **due time** gives priority *and* anti-starvation with no tuning constants: an old Low issue's deadline eventually falls before a brand-new Critical one.

```sql
SELECT i.*,
       COALESCE(a.deadline,
         i.created_at + CASE i.priority
            WHEN 'CRITICAL' THEN interval '4 hours'
            WHEN 'HIGH'     THEN interval '24 hours'
            WHEN 'MEDIUM'   THEN interval '72 hours'
            ELSE                 interval '7 days' END) AS due_at,
       (COALESCE(a.deadline, i.created_at) < now()) AS is_overdue
FROM maintenance_issues i
LEFT JOIN staff_assignments a
       ON a.issue_id = i.id AND a.assignment_status IN ('ASSIGNED','ACCEPTED','ON_HOLD')
WHERE i.status IN ('PENDING','ASSIGNED','IN_PROGRESS','ON_HOLD')
ORDER BY due_at ASC, i.is_safety_hazard DESC, i.created_at ASC;
```
- Interval values are injected from `config/` (SLA table), not hard-coded.
- An Admin priority override automatically changes the ordering because `due_at` is computed on read; an edited assignment deadline takes precedence.
- Use keyset pagination on `(due_at, id)` for long lists. No in-memory heap is needed.

---

## 7. Status Tracking: Finite State Machine  *(Phase 6)*

A transition table is the single source of truth for who may move an issue where. Every successful move runs in one transaction that also (a) updates the assignment status, (b) writes `issue_status_history`, and (c) emits the socket event and notification.

```ts
type Status = 'PENDING'|'ASSIGNED'|'IN_PROGRESS'|'ON_HOLD'|'RESOLVED'|'CLOSED'|'REJECTED';
type Actor = 'ADMIN' | 'ASSIGNED_STAFF';

const TRANSITIONS: Record<Status, Partial<Record<Status, Actor[]>>> = {
  PENDING:     { ASSIGNED: ['ADMIN'], REJECTED: ['ADMIN'] },
  ASSIGNED:    { IN_PROGRESS: ['ASSIGNED_STAFF', 'ADMIN'], PENDING: ['ASSIGNED_STAFF', 'ADMIN'] }, // decline / reassign
  IN_PROGRESS: { ON_HOLD: ['ASSIGNED_STAFF', 'ADMIN'], RESOLVED: ['ASSIGNED_STAFF', 'ADMIN'] },
  ON_HOLD:     { IN_PROGRESS: ['ASSIGNED_STAFF', 'ADMIN'] },
  RESOLVED:    { CLOSED: ['ADMIN'], PENDING: ['ADMIN'] },                                           // close / reopen
  CLOSED:      { PENDING: ['ADMIN'] },                                                              // reopen
  REJECTED:    {},
};

export const canTransition = (from: Status, to: Status, actor: Actor) =>
  TRANSITIONS[from]?.[to]?.includes(actor) ?? false;
```
Extra rules enforced alongside: `ON_HOLD` requires a reason, `RESOLVED` requires resolution notes and at least one repair photo, `REJECTED` requires a reason.

---

## 8. Duplicate Report Detection  *(Phase 6)*

Warn, never block. The reporter can link to the existing complaint instead of filing a new one.

1. **Pre-filter** (cheap, uses a B-tree index): same classroom, same category, created in the last 48 hours, not `CLOSED`/`REJECTED`.
2. **Compare:** text similarity with `pg_trgm`, plus a strong signal when the affected `facility_id` matches.
3. **Threshold:** about 0.35 (tune within 0.3–0.4).

```sql
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX idx_issues_dup ON maintenance_issues (classroom_id, category, created_at);

SELECT id, complaint_id, status,
       GREATEST(similarity(description, $text), word_similarity($text, description)) AS sim
FROM maintenance_issues
WHERE classroom_id = $classroomId AND category = $category
  AND created_at > now() - interval '48 hours'
  AND status NOT IN ('CLOSED','REJECTED')
  AND (facility_id = $facilityId
       OR GREATEST(similarity(description, $text), word_similarity($text, description)) > 0.35)
ORDER BY sim DESC
LIMIT 3;
```
- For non-classroom issues (`classroom_id IS NULL`) pre-filter on `building_id + location_type` and compare `location_description` as well.
- Short descriptions score poorly on trigrams, which is why the category and facility checks are part of the match.
- Because the pre-filter leaves only a handful of rows, the B-tree index does the real work. Add a GIN trigram index (`USING gin (description gin_trgm_ops)`) only if you later search descriptions across the whole table with the `%` operator.

---

## 9. Floor-Map Validation  *(Phase 3)*

The SVG map already receives native click events, so no hit-test algorithm is needed. Use **AABB (axis-aligned bounding box) overlap** when an Admin **saves** room coordinates:

```ts
type Rect = { x: number; y: number; w: number; h: number };
const rectsOverlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;   // touching edges allowed

export function validateRoomRect(room: Rect, floor: { layoutWidth: number; layoutHeight: number; features: Rect[] }, others: Rect[]) {
  const errors: string[] = [];
  if (room.x < 0 || room.y < 0 || room.x + room.w > floor.layoutWidth || room.y + room.h > floor.layoutHeight)
    errors.push('Room is outside the floor layout');
  if (others.some(o => rectsOverlap(room, o)))        errors.push('Room overlaps another room');
  if (floor.features.some(f => rectsOverlap(room, f))) errors.push('Room overlaps a corridor, stairs or elevator');
  return errors;
}
```
`others` excludes the room itself and soft-deleted rooms; `features` come from `floors.layout_json`.

---

## 10. Analytics  *(Phase 7)*

The exclusion constraint guarantees confirmed bookings in one room never overlap, so **no interval merging is needed**: utilization is simply summed duration divided by available hours.

```sql
WITH days AS (
  SELECT d::date AS d FROM generate_series($from::date, $to::date, interval '1 day') d
  WHERE EXTRACT(ISODOW FROM d) <> 7                       -- skip non-working days (configurable)
)
SELECT c.id AS classroom_id,
       COALESCE(SUM(EXTRACT(EPOCH FROM (b.end_time - b.start_time)) / 3600), 0) AS booked_hours,
       (SELECT COUNT(*) FROM days) * $operatingHours      AS available_hours
FROM classrooms c
LEFT JOIN days ON TRUE
LEFT JOIN bookings b ON b.classroom_id = c.id AND b.booking_date = days.d
                    AND b.status IN ('CONFIRMED','COMPLETED')
WHERE c.deleted_at IS NULL
GROUP BY c.id;
-- utilization = booked_hours / available_hours; sum both columns for building-level figures
```
`generate_series` keeps days with zero bookings in the denominator. Other dashboard queries:

| Metric | Technique |
| :--- | :--- |
| Monthly complaint trend | `date_trunc('month', created_at)` with `GROUP BY` |
| Issues by category / priority | `GROUP BY category` / `priority` |
| Avg. resolution time | `AVG(resolved_at - created_at)` over resolved issues |
| Staff on-time rate | `resolved_at <= assignment.deadline` ÷ resolved assignments |
| KPI room counts | availability service (live mode) |

Interval merging would only be needed for questions like "was *any* room in this building in use?" or if pending requests were counted.

---

## 11. Auth Rate Limiting  *(Phase 2)*

`express-rate-limit` uses a **fixed-window counter**, which is sufficient for protecting login; no token bucket is required.

```ts
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,                                  // 10 failed attempts per window
  skipSuccessfulRequests: true,               // successful logins are not penalized
  standardHeaders: true, legacyHeaders: false,
  keyGenerator: (req) => `${req.ip}:${String(req.body?.email ?? '').toLowerCase()}`,
  // (express-rate-limit v8+: wrap req.ip with ipKeyGenerator for IPv6 safety)
});
export const authIpLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 100 });   // blunts email-rotation attacks
```
Apply both to `/api/auth/*`. The default in-memory store is fine for a single server instance; use a shared store only if you run several instances. If you later want sliding-window or burst allowances, `rate-limiter-flexible` provides them.

---

## 12. Pagination

Use **cursor (keyset) pagination** on issues and notifications so lists stay fast as data grows:
```sql
WHERE (created_at, id) < ($cursorCreatedAt, $cursorId)
ORDER BY created_at DESC, id DESC
LIMIT 20;
```
The issue queue (§6) uses the same pattern on `(due_at, id)`.

---

## 13. Tunable Configuration (`server/src/config/algorithms.ts`)

```ts
export const ALGO = {
  booking:  { gridMinutes: 15, minMinutes: 30, maxHours: 4, openTime: '07:00', closeTime: '21:00', retries: 1 },
  roomRank: { capacity: 0.5, facilities: 0.3, proximity: 0.2, floorPenalty: 0.2, planarPenalty: 0.5 },
  staffRank:{ specialization: 0.6, spareCapacity: 0.4 },
  sla:      { CRITICAL: '4 hours', HIGH: '24 hours', MEDIUM: '72 hours', LOW: '7 days' },
  duplicate:{ windowHours: 48, similarity: 0.35, maxResults: 3 },
  workingDays: [1, 2, 3, 4, 5, 6],                         // ISO weekdays; Sunday off
};
```

---

## 14. Schema / API Additions These Algorithms Need

These are small changes to `plan.md`:

| Change | Needed for |
| :--- | :--- |
| `CREATE EXTENSION pg_trgm` and index `(classroom_id, category, created_at)` on `maintenance_issues` | §8 duplicate detection |
| `maintenance_issues.duplicate_of` (UUID, nullable FK to itself) and `GET /api/issues/duplicates` (or a `duplicates` field in the pre-submit check) | §8 "link instead of block" |
| `bookings.idempotency_key` (VARCHAR, nullable) + `UNIQUE (user_id, idempotency_key)` | §2.5 |
| `maintenance_staff.specialization` as an array of issue categories (or keep VARCHAR + keyword map) | §5 exact matching |
| `409` response body for failed bookings includes `alternatives: { sameRoom: Slot[], otherRooms: Room[] }` | §3 |
| Config entries from §13 | all |

---

## 15. Tests per Algorithm

| Algorithm | Must-have test cases |
| :--- | :--- |
| Overlap / constraint | back-to-back allowed; contained, partial and identical overlaps rejected; direct SQL insert of an overlap rejected with `23P01` |
| Locking | ≥10 parallel overlapping requests → exactly one `201`, rest `409`; waiting request sees the committed row |
| Free slots | no bookings; nested bookings; booking crossing open/close; gaps under 30 min dropped; off-grid times snapped |
| Alternatives | duration larger than every gap → empty list; nearest gap chosen on both sides of the request |
| Room ranking | hard filters exclude maintenance/occupied/under-capacity rooms; non-operational facility does not satisfy a requirement; ranking order for known weights |
| Staff suggestions | unavailable and at-limit staff excluded (or flagged); specialization beats lower workload |
| Issue queue | an old Low issue overtakes a new Critical after its deadline would be earlier; overdue flag; Admin priority override reorders |
| State machine | every allowed edge passes, every other edge rejected, staff cannot set `PENDING` directly |
| Duplicates | similar text + same room/category flagged; different category not flagged; facility match alone flags |
| Map validation | overlapping, out-of-bounds, touching-edge (allowed) rectangles |
| Analytics | zero-booking days count in the denominator; non-working days excluded |
| Rate limiting | 11th failed login blocked; successful logins not counted |

---

## 16. Deliberately Skipped

Redis, interval trees, graph routing (BFS/A*), machine-learning priority prediction and genetic scheduling. At campus scale they add complexity without measurable benefit. Hungarian assignment and the Phase-4 hit-test are also left out unless a clear need appears.

---

## 17. Revision Notes (vs. first draft)

- **Priority queue:** aging + EDF replaced by plain EDF on `due_at`, because SLAs already provide the aging effect.
- **Analytics:** interval merging removed; the exclusion constraint makes simple summing correct.
- **Rate limiting:** corrected: `express-rate-limit` is a fixed-window counter, not a token bucket. Keyed by IP + email, with `skipSuccessfulRequests`.
- **Duplicate detection:** the match now uses a pre-filter first and trigram similarity second, with warn-and-link behavior.
- **Floor map:** hit-test dropped (SVG handles clicks); AABB check moved to save-time validation.
- **Room search:** facility bitmask dropped in favor of SQL `COUNT` against the `facilities` lookup table and per-room `is_operational`.
- **Staff allocation:** availability became a hard filter rather than a score term.
- **Free slots:** gaps are now clipped to operating hours, snapped to the 15-minute grid, and filtered by minimum length.
- **Concurrency:** added the lock-order rule, `READ COMMITTED` requirement, bounded retry and idempotency key.
