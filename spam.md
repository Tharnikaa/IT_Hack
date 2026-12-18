# Campus360 – Spam Detection Pipeline

Companion to `plan.md` (v2) and `algo.md`. It protects the maintenance queue (and, lightly, bookings and registration) from junk, abuse and floods **without ever losing a genuine fault report**.

## 0. Principles

1. **Never silently delete a report.** Score-based outcomes are only `CLEAN`, `FLAGGED` or `QUARANTINED`. A human (Admin) makes the final call. Hard-rule rejections are explicit errors the user can see.
2. **Fail open for real emergencies.** Safety-hazard reports, and reports from Faculty and Maintenance Staff, are never quarantined automatically.
3. **Cheapest checks first.** Stages 1–4 are indexed SQL or simple string work (target under 50 ms total).
4. **Explainable.** Every decision stores per-feature contributions, so an Admin sees *why* a report was flagged.
5. **Measurable and tunable.** Shadow mode first, then flag-only, then full. All weights and limits live in config.
6. **Language-fair.** Many users write Tamil, Hindi or transliterated English. Text signals alone can never quarantine a report.

## 1. Where It Runs

| Surface | Entry point | Section |
| :--- | :--- | :--- |
| Maintenance reports | `POST /api/issues` | §3–§9 |
| Booking requests | `POST /api/bookings` | §11 |
| Registration | `POST /api/auth/register` | §11 |

## 2. Pipeline Overview

```mermaid
flowchart LR
    A["POST /api/issues"] --> B{"Stage 1\nHard rules"}
    B -->|"fail"| X["Explicit 4xx error"]
    B -->|"pass"| C["Stage 2\nContent features"]
    C --> D["Stage 3\nDuplicate and image reuse"]
    D --> E["Stage 4\nUser behaviour"]
    E --> F["Stage 5\nScore combiner"]
    F -->|"low score"| G["CLEAN\nnormal queue"]
    F -->|"mid score"| H["FLAGGED\nqueue plus badge"]
    F -->|"high score"| I["QUARANTINED\nhidden until Admin review"]
```

| Stage | Algorithm | Catches |
| :--- | :--- | :--- |
| 1. Hard rules | Sliding-window counter (SQL), minimum length, block check, magic-byte file check, required photo & human/face check | Floods, empty/photo-less reports, human/selfie photos, blocked users |
| 2. Content features | Dictionary-word ratio, repeated-character regex, keyboard-mash regex, profanity matching (regex alternation / Aho–Corasick), URL/phone/email count, ALL-CAPS ratio | Gibberish, abuse, advertising |
| 3. Duplicate and image reuse | Normalized-text SHA-256 hash, perceptual image hash (dHash) + Hamming distance | The same user repeating a report or reusing a photo |
| 4. User behaviour | Laplace-smoothed spam rate, report velocity, strike history | Repeat offenders, throwaway accounts |
| 5. Score combiner | Logistic regression (hand-set weights) + Naive Bayes text probability once labels exist | Combines weak signals into one score |

> **Not spam:** two *different* users reporting the same fault in the same room is a legitimate duplicate. It is handled by the duplicate-report check in `algo.md` §8 (warn and link), not by this pipeline. Spam detection here only treats **same-user** repeats as a signal.

---

## 3. Stage 1 – Hard Rules (explicit rejection)

These run before anything else and return a clear error, so a genuine user is never left guessing.

| Rule | Check | Response |
| :--- | :--- | :--- |
| Blocked account | `users.reporting_blocked_until > now()` | `403 REPORTING_BLOCKED` with the unblock date and a "contact the maintenance office" message |
| Hourly / daily limit | Sliding-window count (below) | `429 REPORT_RATE_LIMITED` with `Retry-After` |
| Minimum length | Normalized description ≥ 10 characters and ≥ 2 word tokens | `422 REPORT_TOO_SHORT` |
| Photo required | At least 1 uploaded photo (`files.length ≥ 1`) | `422 IMAGE_REQUIRED` |
| No humans / faces | Uploaded photos must not depict humans, selfies, or faces (Gemini Vision check + client `FaceDetector` pre-check) | `422 IMAGE_CONTAINS_PERSON` |
| Attachments | Existing plan rules: 1–5 files, ≤ 5 MB, magic-byte validated | `422` / `400` |

| Role | Per hour | Per day |
| :--- | :---: | :---: |
| Student | 5 | 15 |
| Faculty, Maintenance Staff | 10 | 30 |
| Admin | exempt | exempt |

**Sliding-window count** (counts every submission, including quarantined ones):
```sql
SELECT COUNT(*) FILTER (WHERE created_at > now() - interval '1 hour') AS last_hour,
       COUNT(*)                                                        AS last_day
FROM maintenance_issues
WHERE reported_by = $1 AND created_at > now() - interval '1 day';
-- index: (reported_by, created_at)
```
The generic HTTP limiter (`express-rate-limit`) also sits in front of the endpoint as a coarse guard.

---

## 4. Stage 2 – Content Features

All text is normalized first: Unicode NFKC, lowercase, whitespace collapsed. Each feature returns a value in **[0, 1]**.

| Feature | Definition |
| :--- | :--- |
| `gibberish` | 1 if a letter/digit repeats 5+ times in a row or a keyboard-row sequence appears. Otherwise, for mostly-Latin text with ≥ 3 words: `clamp((unknownWordRatio − 0.5) / 0.5, 0, 1)` |
| `profanity` | `min(1, matches / 2)` against the Admin-maintained word list, after leet-speak normalization (`0→o`, `1→i`, `3→e`, `4→a`, `5→s`, `@→a`, `$→s`) and matching on word boundaries only |
| `links` | `min(1, (urls + emails + phone numbers) / 2)` |
| `allCaps` | If ≥ 15 letters and uppercase ratio ≥ 0.7: `(ratio − 0.7) / 0.3`, else 0 |
| `tooShort` | `clamp((30 − length) / 20, 0, 1)` (length ≥ 10 is guaranteed by Stage 1) |

```ts
const MASH   = /(qwert|asdf|zxcv|hjkl|uiop|sdfg)/;
const REPEAT = /([\p{L}\p{N}])\1{4,}/u;                  // letters/digits only, so "!!!!!" is fine

export function gibberish(tokens: string[], text: string, dict: Set<string>): number {
  if (REPEAT.test(text) || MASH.test(text)) return 1;
  const latin = tokens.filter(t => /^[a-z]+$/.test(t));
  if (latin.length < 3 || latin.length / tokens.length < 0.7) return 0;   // too little Latin text to judge
  const unknown = latin.filter(t => !dict.has(t) && !dict.has(stem(t))).length / latin.length;
  return clamp((unknown - 0.5) / 0.5, 0, 1);
}
const stem = (t: string) => t.replace(/(ing|ed|es|s)$/, '');
```

**Dictionary** = common English word list + campus vocabulary (projector, switch, bench, ...) + any token that appears in at least 3 *resolved* issues (so the dictionary learns local usage). Room codes such as `CSB-101` contain digits and are ignored by the `^[a-z]+$` test.

**Profanity matching:** a word-boundary regex alternation is enough for a small list. Switch to **Aho–Corasick** (single pass over the text) if the list grows large. Word boundaries avoid false positives on innocent words that contain a banned substring.

**Script handling:** the dictionary test applies only to mostly-Latin text. Tamil, Hindi and other scripts are judged only by the repetition checks and the other features, never by the English dictionary.

---

## 5. Stage 3 – Same-User Duplicates and Image Reuse

### 5.1 Repeated text (exact)
```ts
const norm = normalize(description).replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/g, ' ').trim();
const textHash = sha256(norm);                            // stored in maintenance_issues.text_hash
```
```sql
SELECT 1 FROM maintenance_issues
WHERE reported_by = $1 AND text_hash = $2 AND created_at > now() - interval '24 hours' LIMIT 1;
-- index: (reported_by, text_hash, created_at)
```

### 5.2 Repeated text (near-exact)
If the hash differs, compare against the same user's last-24-hour reports with `similarity()` from `pg_trgm`. Similarity **> 0.8** counts as a repeat.

`selfDuplicate` = 1 if either check matches, else 0.

### 5.3 Image reuse (perceptual hash)
A **dHash** survives resizing and re-compression, so the same photo is caught even when the file bytes differ.
```ts
async function dHash(buf: Buffer): Promise<string> {
  const px = await sharp(buf).grayscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
  let bits = 0n;
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++)
      bits = (bits << 1n) | (px[y * 9 + x] > px[y * 9 + x + 1] ? 1n : 0n);
  return bits.toString(16).padStart(16, '0');             // stored in issue_images.phash
}
const hamming = (a: string, b: string) => {
  let x = BigInt('0x' + a) ^ BigInt('0x' + b), n = 0;
  while (x) { n += Number(x & 1n); x >>= 1n; }
  return n;
};
```
Compare each new `REPORTED` image against the **same user's** `REPORTED` images from the previous 7 days (a small set, compared in application code). A Hamming distance **≤ 5** out of 64 bits means the same image. `imageReuse` = 1 if any match, else 0. Only previous reports are compared; several photos within one report are not penalized.

---

## 6. Stage 4 – User Behaviour

| Feature | Definition |
| :--- | :--- |
| `userSpamRate` | Laplace-smoothed: `(confirmedSpam + 1) / (totalReports + 2)`. A brand-new account starts at 0.5, which gently lowers the bar for scrutiny until it builds a clean history. A user with 10 clean reports sits at about 0.08 |
| `velocity` | `clamp((reportsInLastHour − 2) / 3, 0, 1)` (reports submitted *before* this one) |
| `strikes` | `users.spam_strikes`; not scored directly, but any strike counts as behavioural evidence (§7) |

Strike policy: each **confirmed** spam verdict adds one strike. **3 strikes block reporting for 7 days.** Strikes reset after 90 days without a new one.

---

## 7. Stage 5 – Score Combiner

### 7.1 Logistic regression
```
z = bias + Σ (weight × feature)          spamScore = 1 / (1 + e^(−z))
```

| Feature | Weight | Range |
| :--- | :---: | :--- |
| bias | −3.0 | |
| `userSpamRate` | 2.5 | 0–1 |
| `selfDuplicate` | 2.5 | 0 / 1 |
| `gibberish` | 2.0 | 0–1 |
| `imageReuse` | 2.0 | 0 / 1 |
| `nb` (Naive Bayes, §8) | 2.0 | −1 to 1 (0 when the model is not ready) |
| `profanity` | 1.5 | 0–1 |
| `links` | 1.5 | 0–1 |
| `velocity` | 1.5 | 0–1 |
| `tooShort` | 1.0 | 0–1 |
| `allCaps` | 0.8 | 0–1 |

```ts
export function spamScore(f: Features): { score: number; reasons: Record<string, number> } {
  const reasons: Record<string, number> = {};
  let z = W.bias;
  for (const [name, weight] of Object.entries(W.features)) {
    const contribution = weight * (f[name] ?? 0);
    if (contribution !== 0) reasons[name] = +contribution.toFixed(2);   // stored in spam_reasons
    z += contribution;
  }
  return { score: 1 / (1 + Math.exp(-z)), reasons };
}
```

**Worked examples** (account with 10 prior clean reports unless stated):

| Report | z | Score | Decision |
| :--- | :---: | :---: | :--- |
| Normal report, clean text | −2.79 | 0.06 | CLEAN |
| Same, but brand-new account (`userSpamRate` = 0.5) | −1.75 | 0.15 | CLEAN |
| Gibberish + too short ("asdfgh jkl") | 0.21 | 0.55 | FLAGGED |
| Gibberish + too short + repeat of the user's own recent report | 2.71 | 0.94 | QUARANTINED |

### 7.2 Decision thresholds

| Score | Decision | Effect |
| :--- | :--- | :--- |
| < 0.40 | `CLEAN` | Normal queue and notifications |
| 0.40 – 0.75 | `FLAGGED` | Created and queued as usual, with a "possible spam" badge and the reasons visible to the Admin |
| ≥ 0.75 | `QUARANTINED` | Complaint ID issued, but hidden from the queue; the Admin-facing `ISSUE_CREATED` notification is deferred until review or auto-release |

### 7.3 Safeguards (fail-open rules)
Applied after scoring:

1. **Text-only evidence is capped at 0.74.** Behavioural evidence means at least one of `selfDuplicate`, `imageReuse`, `velocity > 0`, or `spam_strikes > 0`. Without any, the report cannot be quarantined.
2. A report with the **Safety hazard** flag is capped at `FLAGGED`.
3. Reports from **Faculty** and **Maintenance Staff** are capped at `FLAGGED`. **Admin** reports skip scoring (always `CLEAN`).
4. **Auto-release:** a quarantined report not reviewed within `min(24 h, 25% of its priority SLA)` becomes `FLAGGED` and enters the queue (CRITICAL 1 h, HIGH 6 h, MEDIUM 18 h, LOW 24 h). The SLA clock still counts from creation, so a released report shows as overdue if it waited too long.
5. The reporter never sees the word "spam" in a quarantine state: the tracker shows **"Under review"**.

---

## 8. Naive Bayes Text Model

Starts **off** (`nb = 0`) and switches on once there are enough labels.

**Training data**
- *Spam* documents: issues with `spam_status = 'CONFIRMED_SPAM'`.
- *Valid* documents: issues that reached `RESOLVED` or `CLOSED`, or that an Admin marked not-spam. Resolved issues give a steady supply of valid examples for free.
- Enable when there are at least **50 spam** and **200 valid** documents (configurable).

**Model**: binarized Naive Bayes (token presence, not counts), which is robust for short texts. Tokens are lowercased, split on non-letter/digit characters, and kept if ≥ 2 characters.
```
P(w | c) = (df(w, c) + 1) / (Σ df(·, c) + V)             df = number of documents of class c containing w
LLR      = log(P(spam)/P(valid)) + Σ_{w in text} [ log P(w | spam) − log P(w | valid) ]
P(spam | text) = 1 / (1 + e^(−clamp(LLR, −8, 8)))
nb feature     = 2 × (P(spam | text) − 0.5)                 ∈ [−1, 1]
```
- The feature is **signed**, so text that looks clearly valid *lowers* the score.
- The prior log-odds is clamped so `P(spam)` stays between 0.2 and 0.5, which stops a heavily imbalanced training set from dominating.
- Tokens unseen in training are ignored.

```ts
score(tokens: string[]): number {
  let llr = this.priorLogOdds;
  for (const t of new Set(tokens)) {
    const s = this.spamDf.get(t), h = this.hamDf.get(t);
    if (s === undefined && h === undefined) continue;                // unseen token
    llr += Math.log(((s ?? 0) + 1) / (this.S + this.V)) - Math.log(((h ?? 0) + 1) / (this.H + this.V));
  }
  return 1 / (1 + Math.exp(-Math.max(-8, Math.min(8, llr))));
}
```
**Retraining:** a nightly job recomputes token document-frequencies from all labeled issues, rewrites `spam_tokens` in one transaction (keeping tokens with total df ≥ 2), and reloads the in-memory model.

---

## 9. Review Workflow & Feedback Loop

**Admin Spam Review tab** (`GET /api/admin/spam-queue`): shows `QUARANTINED` reports first (soonest to auto-release at the top), then `FLAGGED` by score descending, with the per-feature reasons, the reporter's history and attached images.

| Admin verdict (`PATCH /api/issues/:id/spam-review`) | Effect |
| :--- | :--- |
| `NOT_SPAM` | `spam_status` → `CLEAN`, reviewed timestamp set. If quarantined, the report enters the queue and the deferred `ISSUE_CREATED` notification is sent. The text is used as valid training data |
| `SPAM` | `spam_status` → `CONFIRMED_SPAM`, issue → `REJECTED` (reason "Not a valid maintenance report"), reporter gets +1 strike and an `ISSUE_STATUS_UPDATED` notification. After the third strike, `reporting_blocked_until` is set and a `REPORTING_BLOCKED` notification is sent |

- **Appeal:** the reporter of a spam-rejected issue may call `POST /api/issues/:id/appeal` once. It returns the report to the Admin queue as `FLAGGED` for a second look. If the Admin upholds the appeal, the issue moves `REJECTED → PENDING` and the strike is removed.
- **Admin override of blocks:** `PATCH /api/users/:id/reporting-block` clears or sets a block.
- `GET /api/admin/spam/stats` shows counts per status and the precision of flagged/quarantined reports (confirmed spam ÷ reviewed), used for tuning (§14).

---

## 10. Reporter Experience

| Situation | What the reporter sees |
| :--- | :--- |
| `CLEAN` / `FLAGGED` | Normal complaint-ID receipt and tracking. No indication of flagging |
| `QUARANTINED` | Normal receipt; tracker shows "Under review" |
| Hard-rule rejection | A clear message with the reason and, when relevant, when to retry |
| Confirmed spam | Status "Rejected: not a valid maintenance report", with an **Appeal** button |
| Blocked | Message with the unblock date and the maintenance office contact route |

---

## 11. Booking and Registration Spam

**Booking requests** (`POST /api/bookings`):

| Rule | Check | Outcome |
| :--- | :--- | :--- |
| Pending cap | Student has ≥ 3 `PENDING_APPROVAL` requests | `429` explicit error |
| Daily cap | Student has ≥ 10 requests in 24 h | `429` explicit error |
| Room hoarding | ≥ 3 pending requests by the same user for overlapping slots in different rooms | Allowed, but the Admin queue shows a "possible hoarding" badge |
| Cancel churn | ≥ 5 cancellations in 24 h | Admin notified; no automatic penalty |

**Registration** (`POST /api/auth/register`):
- Hidden **honeypot** field plus a **minimum fill time** (signed timestamp issued with the form; submissions faster than 3 seconds are refused). Triggering either returns a generic `400`.
- **Disposable-email blocklist** (e.g., the `disposable-email-domains` package).
- Per-IP limit of 5 registrations per hour (`express-rate-limit`, see `algo.md` §11).

---

## 12. Schema, API and Queue Changes Needed in `plan.md`

**`maintenance_issues`**
- `spam_score` (NUMERIC(4,3)), `spam_status` (ENUM: `CLEAN`, `FLAGGED`, `QUARANTINED`, `CONFIRMED_SPAM`, default `CLEAN`), `spam_reasons` (JSONB), `spam_reviewed_by` (UUID, nullable FK), `spam_reviewed_at` (TIMESTAMPTZ, nullable), `text_hash` (CHAR(64)).
- Indexes: `(reported_by, created_at)`, `(reported_by, text_hash, created_at)`, `(spam_status, created_at)`.

**`issue_images`**: `phash` (CHAR(16), nullable; set for `REPORTED` images).

**`users`**: `spam_strikes` (INT, default 0), `last_strike_at` (TIMESTAMPTZ, nullable), `reporting_blocked_until` (TIMESTAMPTZ, nullable).

**New table `spam_tokens`**: `token` (VARCHAR, PK), `spam_df` (INT), `ham_df` (INT).

**New notification types**: `REPORTING_BLOCKED`.

**Issue queue query** (`algo.md` §6): add `AND i.spam_status IN ('CLEAN','FLAGGED')` so quarantined and confirmed-spam reports never appear in the staff queue, and defer the Admin `ISSUE_CREATED` fan-out for quarantined reports until release.

**Status machine** (`algo.md` §7): add the transition `REJECTED → PENDING` (Admin only) for upheld appeals.

**New endpoints**: `POST /api/issues/check-photo`, `GET /api/admin/spam-queue`, `PATCH /api/issues/:id/spam-review`, `POST /api/issues/:id/appeal`, `PATCH /api/users/:id/reporting-block`, `GET /api/admin/spam/stats`.

**New packages**: `sharp` (image hashing), an English word-list package (e.g., `an-array-of-english-words`), `disposable-email-domains`.

---

## 13. Background Jobs (`node-cron`)

| Schedule | Job |
| :--- | :--- |
| Every 10 minutes | Auto-release quarantined reports past their release time (§7.3) |
| Nightly (campus time) | Retrain Naive Bayes and refresh the dictionary from resolved issues |
| Daily | Expire strikes older than 90 days; clear expired reporting blocks |

---

## 14. Configuration (`server/src/config/spam.ts`)

```ts
export const SPAM = {
  mode: 'SHADOW' as 'OFF' | 'SHADOW' | 'FLAG_ONLY' | 'FULL',
  limits: {
    STUDENT: { hour: 5, day: 15 }, FACULTY: { hour: 10, day: 30 },
    MAINTENANCE_STAFF: { hour: 10, day: 30 }, ADMIN: null,
  },
  minLength: 10, minTokens: 2,
  thresholds: { flag: 0.40, quarantine: 0.75, textOnlyCap: 0.74 },
  weights: {
    bias: -3.0,
    features: { userSpamRate: 2.5, selfDuplicate: 2.5, gibberish: 2.0, imageReuse: 2.0, nb: 2.0,
                profanity: 1.5, links: 1.5, velocity: 1.5, tooShort: 1.0, allCaps: 0.8 },
  },
  duplicate: { windowHours: 24, similarity: 0.8 },
  image: { windowDays: 7, maxHamming: 5, requirePhoto: true, blockHumansAndFaces: true },
  strikes: { blockAt: 3, blockDays: 7, expireDays: 90 },
  autoRelease: { maxHours: 24, slaFraction: 0.25 },
  naiveBayes: { minSpamDocs: 50, minValidDocs: 200, minPrior: 0.2, maxPrior: 0.5 },
  booking: { maxPending: 3, maxPerDay: 10, hoardingThreshold: 3, cancelChurn: 5 },
};
```

---

## 15. Rollout and Measurement

| Mode | Behaviour | Move on when |
| :--- | :--- | :--- |
| `SHADOW` | Hard rules active; scores and reasons computed and stored, but every report is treated as `CLEAN` | After ~2 weeks, to review what *would* have been flagged |
| `FLAG_ONLY` | Flagging and the Admin badge active; no quarantine | Flagged-report precision is acceptable (most reviewed flags are real spam) |
| `FULL` | Quarantine active | Quarantined reports confirmed as spam ≥ 90% of the time |

Track from `GET /api/admin/spam/stats`: share of flagged and quarantined reports confirmed as spam (precision), share of quarantined reports later marked not-spam (false-positive rate), average Admin review time, and auto-release count. If the false-positive rate is high, raise `thresholds.quarantine` or lower the offending feature's weight.

---

## 16. Test Cases

| Area | Must-have tests |
| :--- | :--- |
| Hard rules | 6th report in an hour rejected (student); admin exempt; blocked user gets `403`; under-length text gets `422`; missing photo gets `422 IMAGE_REQUIRED`; photo containing a human or face gets `422 IMAGE_CONTAINS_PERSON` |
| Content features | `aaaaaa`, `asdfgh`, URL/phone text, ALL CAPS, leet-speak profanity detected; a normal report with "!!!!!" is not penalized as gibberish; a Tamil report is not scored by the English dictionary |
| Duplicates | Same text (different case/punctuation) matches the hash; 0.8-similar text matches; a different user's similar report does not count |
| Image reuse | Resized and re-compressed copy matches (Hamming ≤ 5); a different photo does not; photos within one report do not match each other |
| Combiner | The four worked examples in §7.1 produce the stated decisions; the text-only cap prevents quarantine; safety-hazard and Faculty/Staff caps hold |
| Naive Bayes | Disabled below the label minimums; signed feature lowers the score for clearly valid text; training is idempotent |
| Workflow | Quarantined reports are absent from the staff queue; `NOT_SPAM` releases and notifies; `SPAM` adds a strike; the third strike blocks; appeal restores `REJECTED → PENDING`; auto-release timing follows the SLA fraction |
| Bookings and registration | Pending and daily caps enforced; honeypot and fill-time triggers; disposable email rejected |
| Privacy | A quarantined report never reveals the word "spam" to the reporter |

---

## 17. Phase Placement

| Phase | Work |
| :--- | :--- |
| 2 | Registration honeypot, fill-time check, disposable-email blocklist, per-IP limits |
| 5 | Booking spam rules (§11) |
| 6 | Stages 1–5 (without Naive Bayes), schema changes, Admin Spam Review tab and endpoints, appeal flow, auto-release job, `SHADOW` mode |
| 8 | Naive Bayes training and nightly retrain, review of shadow-mode results, move to `FLAG_ONLY` and `FULL`, stats dashboard |

## 18. Out of Scope

CAPTCHA (add a service such as Cloudflare Turnstile only if bot sign-ups appear), email verification (needs email infrastructure), machine-learning image classification, and cross-user spam rings (revisit if abuse patterns emerge).
