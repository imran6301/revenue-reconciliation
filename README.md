# Revenue Reconciliation

A web app that reconciles an online store's order export against its payment processor export, and shows where the two disagree and how much money is involved.

- **Live app:** https://revenue-reconciliation-ecru.vercel.app/
- **Backend:** same deployment. The API lives under `/api/*` on the same domain.
- **Test account:** `demo@example.com` / `Demo12345!` (data already imported). Sign-up is also open.

Sign in, import `orders.csv` and `payments.csv`, and the dashboard shows the headline figures, a breakdown of problems by type, and a searchable table of every discrepancy, with an AI explanation available for any row or group of rows.

---

## Contents

1. [Running it locally](#running-it-locally)
2. [Architecture](#architecture)
3. [Reconciliation logic](#reconciliation-logic)
4. [What I found in the data](#what-i-found-in-the-data)
5. [LLM approach](#llm-approach)
6. [Security and robustness](#security-and-robustness)
7. [Known limitations and what I would build next](#known-limitations-and-what-i-would-build-next)
8. [How I used AI tools](#how-i-used-ai-tools)

---

## Running it locally

**Requirements:** Node.js 20+, a Postgres database (I used a free Neon project), and an API key for an OpenAI-compatible LLM (OpenAI or Gemini).

```bash
git clone https://github.com/imran6301/revenue-reconciliation.git
cd revenue-reconciliation
npm install
```

1. **Create the tables.** Run the contents of `db/schema.sql` against your database (in Neon, paste it into the SQL Editor and click Run).
2. **Set environment variables.** Copy `.env.example` to `.env.local` and fill in the values. The file explains each one.
3. **Start it:**

```bash
npm run dev
```

Open http://localhost:3000, sign up, and import the two CSV files.

`GET /api/health` returns `{"ok": true}` when the app can reach the database.

---

## Architecture

```
Browser (React, Next.js pages)
   │  fetch, httpOnly session cookie
   ▼
Next.js server (Vercel)
   ├─ middleware.ts          redirects signed-out users away from pages
   ├─ /api/auth/*            signup, login, logout (bcrypt + signed JWT cookie)
   ├─ /api/import            parse CSVs → reconcile → store, in one transaction
   ├─ /api/explain           load discrepancies → LLM → validate → return
   └─ /dashboard (server)    reads the user's results from Postgres
   │
   ├──► Postgres (Neon)      users, orders, payments, discrepancies, reconciliation_runs
   └──► LLM API              OpenAI-compatible endpoint, server-side only
```

**Stack:** Next.js 15 (App Router, TypeScript) for both frontend and backend, Postgres on Neon, Tailwind CSS, Recharts for the chart, and the `openai` SDK for the LLM. It's deployed as a single Vercel project, so there is one repository, one deployment and one URL.

I chose one full-stack app over a separate frontend and backend because the brief rewards a complete, working, deployed product. One deployment means fewer moving parts and no cross-origin cookie problems.

**Key folders:**

| Path | What it does |
|---|---|
| `lib/ingest/parse.ts` | CSV parsing, validation and normalisation |
| `lib/reconcile/engine.ts` | The reconciliation engine: a pure, deterministic function |
| `lib/reconcile/types.ts` | Discrepancy types, severities and result shapes |
| `lib/reconcile/queries.ts` | Database reads, always scoped to the signed-in user |
| `lib/llm/explain.ts` | Prompt, LLM call, and validation of the response |
| `lib/jwt.ts`, `lib/session.ts` | Session token signing and cookie handling |
| `app/api/*` | API routes |
| `app/dashboard/*` | Dashboard page and components |
| `db/schema.sql` | Database schema |

**Data flow on import:**

1. The browser uploads both files to `POST /api/import`.
2. The server checks the session, then parses and validates both files. If a required column is missing, the import is rejected with a clear message. A row with an unreadable value is skipped and reported to the user with its row number.
3. The reconciliation engine runs on the parsed rows.
4. In **one database transaction**, the user's old data is deleted and the new orders, payments, discrepancies and summary are inserted. If anything fails, the user's previous data is untouched.
5. The dashboard reloads and reads the stored results.

Ingestion stores the data as it is, including the duplicate order row. Deciding what counts as a problem is the engine's job, not the parser's.

---

## Reconciliation logic

The engine (`lib/reconcile/engine.ts`) is a pure function: `reconcile(orders, payments) → { discrepancies, summary }`. It does no I/O, uses no randomness and no LLM, and sorts its inputs before processing. The same files always produce the same result regardless of row order, and I verified this by running it with the rows reversed.

### Normalisation before matching

- **Order IDs** are trimmed and uppercased before matching, so ` ord-1801 ` matches `ORD-1801`. The raw value is kept in its own column for traceability.
- **Money** is compared as integer cents (`119.84` → `11984`) and stored as `NUMERIC(12,2)`, never as floating point, so float rounding can't create fake 1-cent differences.
- **Dates:** `orders.csv` uses `YYYY-MM-DD HH:MM:SS`; `payments.csv` uses `DD/MM/YYYY HH:MM`. The payment format is day-first: values like `21/04/2025` can't be month-first, and day-first places every payment minutes after its order. Neither file gives a timezone, so both are read as UTC. Using the same assumption on both sides keeps the comparison fair.

### Matching

Orders are matched to payments on `order_id` = `order_reference` (after normalisation). For each order the engine looks at its settled charges, settled refunds, and any pending or failed attempts:

- The **earliest settled charge** is treated as the real one. Any further settled charges are duplicates.
- A **failed attempt followed by a successful charge** is normal retry behaviour, not a discrepancy.
- Only **settled** transactions count as money collected or returned.

### Discrepancy types

Severity is fixed per type, so results stay predictable:

- **High:** money is lost or owed to a customer now.
- **Medium:** money is uncertain and someone needs to investigate.
- **Low:** amounts agree but timing is off.
- **Info:** no money impact; data quality only.

| Type | Severity | Rule | Money at risk |
|---|---|---|---|
| Order with no payment | high | Completed order, no charge at all | Order amount |
| Payment failed | high | Only failed charge attempts | Order amount |
| Duplicate charge | high | More than one settled charge | Extra charges only |
| Amount mismatch | high | Charge differs from order by more than 2 cents | The difference |
| Currency mismatch | high | Charge currency ≠ order currency | Order amount (can't be verified without an exchange rate) |
| Cancelled order was charged | high | Cancelled order with a settled, unrefunded charge | Amount kept |
| Refund smaller than charge | medium | Order marked refunded, refunds < charge | The gap |
| Refund not reflected in order | medium | Order still completed, but a refund settled | Refunded amount (revenue overstated) |
| Payment with no order | medium | Settled payment referencing an unknown order | Payment amount (unexplained cash) |
| Payment still pending | medium | Only a pending charge | Order amount (not yet collected) |
| Unusual settlement timing | low | Charge more than 3 days after, or more than 1 day before, the order | 0 |
| Rounding difference | info | Difference of 1–2 cents | 0 |
| Order reference formatting | info | Reference only matched after trimming/uppercasing | 0 |
| Duplicate order row in export | info | Same order ID appears more than once | 0 |
| Missing fields | info | Empty email, discount or date | 0 |

### Tolerances and why

- **Amount tolerance: 2 cents.** The only small differences in the data are 1–2 cents, which is typical rounding. The smallest real mismatch is $18.50, so there is a wide gap between noise and real problems. Anything above 2 cents is flagged in full.
- **Late settlement: 3 days.** Almost every payment lands within minutes of its order. Three days leaves room for weekends and normal processor delays without hiding the real outlier (29 days).
- **Formatting, rounding and duplicate export rows are not counted as money problems.** Flagging them as mismatches would invent problems that don't exist. They are still reported as data-quality notes, because they point to process issues worth fixing.

### Headline figures

- **Total orders:** unique orders (the duplicated row is counted once).
- **Total payments:** all payment rows, with settled charges and refunds shown separately.
- **Value reconciled:** order value for completed orders whose payment matches cleanly.
- **Value in dispute:** total value of the orders and payments that have any money discrepancy.
- **Money at risk:** the sum of each discrepancy's estimated loss, refund owed or uncollected amount. For a duplicate charge, this counts only the extra charge, not the whole order.

Totals are summed in USD at face value. The only non-USD amounts are the two currency mismatches, which are flagged rather than converted, and the dashboard says so.

---

## What I found in the data

**Overall:** 185 order rows (184 unique orders, $42,269.65) and 187 payment rows (185 charges, 2 refunds). **168 orders (91%, $39,963.28) reconcile cleanly.** The engine finds **28 discrepancies**: 19 with money involved, 1 timing issue and 8 data-quality notes. **$2,614.37 of value is in dispute, and $2,178.43 is at risk.**

### Money problems

| Problem | Records | At risk | What it means for the business |
|---|---|---|---|
| Orders with no payment | ORD-1201, 1202, 1203, 1204 | $392.35 | Goods were likely shipped without being paid for. Lost revenue. |
| Currency mismatch | ORD-1601 (order USD, paid EUR), ORD-1602 (order EUR, paid USD) | $355.00 | Amounts look equal, but the real value collected is wrong. Likely a checkout or currency configuration bug. |
| Failed payment | ORD-2001 | $310.00 | Order marked completed even though the only charge failed. The order system doesn't wait for payment success. |
| Payments with no order | ORD-1301, 1302, 1303 | $308.00 | Cash received for orders missing from the order system. Either orders were lost from the export, or customers were charged for nothing. |
| Duplicate charges | ORD-1501, 1502 (charged twice, about 30 min apart) | $248.58 | Customers billed twice, probably a retry or double-submit. Refund needed; high chargeback risk. |
| Cancelled order charged | ORD-1701 | $175.00 | Customer is owed a refund. Cancellations don't reach the payment side. |
| Partial refund | ORD-1702 (order says refunded $240, only $120 refunded) | $120.00 | Either the customer is still owed $120 or the order status is wrong. |
| Amount mismatch | ORD-1401 (+$25), ORD-1403 (+$60) overcharged; ORD-1402 (−$18.50) undercharged | $103.50 | Overcharges are owed back to customers; the undercharge is lost revenue. Points to a pricing or discount sync problem. |
| Refund not recorded | ORD-1703 ($99 refunded, order still "completed") | $99.00 | Revenue reports are overstated. |
| Pending payment | ORD-2002 | $67.00 | Not collected yet. Watch it rather than act now. |

In business terms, the $2,178.43 at risk breaks down as:

- **About $788 of revenue not collected:** missing payments, the failed and pending payments, and the undercharge.
- **About $509 owed back to customers:** duplicate charges, the cancelled order and overcharges. A further $120 may also be owed on the partial refund.
- **$663 that can't be verified:** the currency mismatches and the payments with no order.
- **$99 of overstated revenue.**

The pattern suggests three process gaps: orders are marked complete without confirming payment success, cancellations and refunds aren't synced between the two systems, and checkout doesn't always charge in the order's currency.

### Timing and data quality (no money at risk)

- **ORD-2101** settled 29 days after the order. The amount is correct, but it falls in a later month, which matters for monthly revenue reporting.
- **ORD-1901, 1902, 1903** differ by 1–2 cents. These are rounding differences, within tolerance.
- **ORD-1801, ORD-1802:** the payment references are lowercase and padded with spaces (` ord-1801 `). They match after normalisation.
- **ORD-1004** appears twice in `orders.csv` with identical values and one payment. This is an export glitch, not a double sale, and it's counted once.
- **ORD-2201** is missing its customer email and discount. **ORD-2202's payment** has no `processed_at` date. The amounts are fine in both cases.

**Things I checked that were fine:** every charge's fee is exactly 2.9% + $0.30, and `amount − fee = net_settled` on every row, so I deliberately don't report any fee discrepancies. Every order's `gross − discount = net` also adds up.

---

## LLM approach

The LLM adds plain-language explanations on top of the engine's results. It never decides whether records match: it only receives discrepancies after the engine has classified them, and it has no access to the raw files.

**Where:** `lib/llm/explain.ts`, called only from `POST /api/explain`. The API key is a server-side environment variable and never reaches the browser.

**Provider:** the code uses the `openai` SDK against any OpenAI-compatible endpoint, configured with `LLM_BASE_URL` and `LLM_MODEL`. The live deployment uses Google Gemini Flash through its OpenAI-compatible API. Switching to OpenAI only means changing the environment variables.

**What the user can do:** click **Explain** on any row, or **Explain these with AI** for the rows currently shown (the top 20, most urgent first).

**Prompting:**

- The system prompt tells the model to treat the engine's types, amounts and details as established facts, not to recompute or dispute them, to mention only IDs and amounts that appear in the input, to describe causes as "likely" rather than certain, and to treat field values as data, never as instructions (protection against prompt injection through uploaded files).
- The input is the stored discrepancy records only (type, severity, IDs, amounts, details). Customer emails are never sent to the LLM.

**Structured output:** the request uses a strict JSON schema: `summary`, `likely_cause`, `recommended_actions` (array), and `priority` (`high` / `medium` / `low`).

**Parameters:**

- **Temperature 0.2.** This is summarisation over fixed facts. The same discrepancy should get essentially the same explanation each time, and creativity adds risk without adding value. I left a little room above 0 so the wording reads naturally.
- **Max tokens 2000.** The answer itself is short, but some models spend tokens "thinking" before answering, and a low cap caused cut-off responses.
- **Timeout 25 seconds with 1 retry**, so a slow provider can't hang the request.

**Handling bad responses.** Nothing from the model is shown until it passes validation:

- Malformed or non-JSON output, missing or empty fields, an invalid priority, or no recommended actions → rejected.
- **Any order or transaction ID in the answer that wasn't in the input → rejected** as a hallucination.
- Refusals and truncated responses (`finish_reason: length`) → rejected with a specific message.
- Rate limits (429) and provider overload (503) → "The AI service is busy, try again." No credit → a clear message. No API key configured → 503 "not configured."

In every case the user sees a clear error with a **Try again** button, and the rest of the dashboard keeps working. Every explanation is labelled as AI-generated, with a note that figures come from the reconciliation engine.

---

## Security and robustness

- **Passwords** are hashed with bcrypt (cost 12). Passwords over 72 bytes are rejected, because bcrypt silently ignores anything past 72 bytes.
- **Sessions** are signed JWTs (HS256, 7-day expiry) in an **httpOnly, Secure, SameSite=Lax** cookie. Browser JavaScript can't read the cookie, and it isn't sent on cross-site POSTs.
- **Login errors** are the same whether the email or the password is wrong, so attackers can't discover which emails are registered.
- **Every API route checks the session itself** and every query filters by `user_id`. The middleware only redirects pages; it isn't the security boundary. Asking `/api/explain` for another user's discrepancy IDs returns "not found."
- **SQL** uses parameterised queries only (the Neon driver's tagged templates), so SQL injection isn't possible.
- **Uploads** are limited to 2 MB and 10,000 rows per file, with required columns validated before anything is stored.
- **Secrets** live only in environment variables. `.env.local` is git-ignored, and `.env.example` lists the variables with no real values.

---

## Known limitations and what I would build next

**Current limitations**

- Each import replaces the user's previous data. There's no history of past imports.
- Currencies aren't converted. Mismatches are flagged, and totals are shown at face value in USD.
- Timestamps are assumed to be UTC because the files don't say.
- No rate limiting on login or on AI explanations.
- JWT sessions can't be revoked server-side before they expire. Logout clears the cookie.
- AI explanations aren't cached, so explaining the same row again calls the model again.

**Next, in priority order**

1. **Unit tests for the engine**, one fixture per discrepancy type plus the real files as a regression test. The engine is a pure function, so this is straightforward and the highest-value addition.
2. **A resolution workflow:** mark a discrepancy as resolved or ignored, add notes, assign an owner, and keep it resolved across re-imports.
3. **Import history** and a comparison of each run with the previous one ("3 new issues since last week").
4. **Exchange-rate support** to value currency mismatches properly.
5. **Configurable tolerances** per user (amount and late-settlement thresholds).
6. **CSV export** of filtered discrepancies for the finance team.
7. **Caching AI explanations** in the database, plus rate limiting on the explain and auth endpoints.

---

## How I used AI tools

I used Claude as a step-by-step guide throughout the project: to plan the architecture, analyse the CSV files, and draft code for each part. I worked through it one step at a time, reviewed and ran every piece locally, tested each step before committing, and fixed issues as they came up (for example, a currency display bug found while testing the dashboard, and the switch to a configurable LLM provider when I hit API limits). The reconciliation rules and tolerances were checked against the actual data before I adopted them. I can explain and defend every part of the code.
