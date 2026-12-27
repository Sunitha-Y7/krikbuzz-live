<div align="center">

<img src="./public/icon.svg" alt="Krikbuzz Live Logo" width="76" height="76" />

# Krikbuzz Live — Real-Time Cricket Match Centre

**Every Ball. Every Moment.**

A cinematic cricket match centre powered by WebSockets, MongoDB, grounded Gemini AI, live simulated scorecards, fan predictions, and seamless reconnection recovery.

[**Live Website**](https://krikbuzz-live-smartlearn7.ai.studio/) · [**Health Endpoint**](https://krikbuzz-live-smartlearn7.ai.studio/api/health) · [**Architecture**](./ARCHITECTURE.md) · [**API Contract**](./API_CONTRACT.md)

![React 19](https://img.shields.io/badge/React-19-8B5CF6?style=flat-square&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-7.0-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Vite 8](https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white)
![Express](https://img.shields.io/badge/Express-4.21-1C172B?style=flat-square&logo=express&logoColor=C4B5FD)
![WebSockets](https://img.shields.io/badge/WebSocket-ws_8-FF6482?style=flat-square)
![MongoDB Atlas](https://img.shields.io/badge/MongoDB-Atlas_8.0-34D399?style=flat-square&logo=mongodb&logoColor=white)
![Gemini AI](https://img.shields.io/badge/Gemini-Interactions_API-C4B5FD?style=flat-square&logo=google&logoColor=100D1C)

</div>

> **Built for AccioJob India AI Open — Round 2 (Full Stack Developer · Build)**  
> **Live Data Disclosure:** No external live cricket fixture API is configured. Match fixtures and live `demo` deliveries are **simulated** and clearly labelled in the UI.

---

## Problem & Solution

**Problem:** Real-time sports apps often drop events during brief mobile disconnects, reset ball IDs across match restarts, mix demo/test accounts into fan leaderboards, or let LLMs hallucinate live scores.

**Solution:** **Krikbuzz Live** pairs a persistent Node.js Express + native `ws` server with monotonic `seq` + `loopId` isolation, a per-client WebSocket ordered replay barrier, MongoDB Atlas durability (`krikbuzz_live`, with atomic JSON + NDJSON fallback), server-enforced competitive leaderboard separation, and strict intent-only Gemini grounding backed by deterministic TypeScript calculations and fallbacks.

---

## Key Features

- **Cinematic Homepage:** 90-frame scroll-controlled MS Dhoni helicopter-shot hero with a transparent integrated live broadcast score overlay (`Simulated` label), live ticker (pauses on hover, focus, and `prefers-reduced-motion`), and sound effects for `4`, `6`, and `WICKET`.
- **Live Match Centre (`demo`):** Always-live simulated T20 match (`2500ms` default cadence, clamped `1000–3000ms`) with full scorecard, wides, no-balls, byes, leg-byes, win-probability estimate, and zero-loss WebSocket streaming.
- **Seamless Reconnection Recovery:** `/ws?matchId=<id>&since=<seq>` uses a per-client ordered replay barrier so missed balls arrive strictly ascending, buffered live balls flush deduplicated, and `replay_complete` fires only after successful catch-up.
- **Next-Over Predictions & Two-Tab Leaderboard:** Predict `0-5`, `6-10`, or `11+` runs for the next unstarted over (locked immediately on the first delivery including wides/no-balls). `10` exact / `3` adjacent / `0` miss scoring. **Player Rankings** shows live match batting/bowling leaders; **Fan Prediction Rankings** excludes `sample` and `test` accounts server-side (optional collapsed Sample Scoring Preview drawer).
- **Moderated Fan Chat & Ask the Match:** Sliding-window rate limits (`5 msgs/10s/user` chat, `10 req/min/IP` Ask), multilingual moderation (English, Hindi, Hinglish, Telugu, Tenglish + spaced/leetspeak detection), and grounded Q&A with optional Web Speech API voice input.
- **Schedule, Profile & Offline PWA:** Interactive calendar with simulated past/upcoming fixtures, tab-open match reminder scheduler, dark-lavender Profile centre, custom Krikbuzz Live SVG/PNG/Apple/maskable PWA icons, `manifest.webmanifest`, IndexedDB scorecard caching, and `sw.js` (`krikbuzz-shell-v5`).
- **Admin Controls & Readiness:** Role-gated simulator controls (`start`, `pause`, `reset`, `interval`), fixture management, moderation log review, `GET /api/admin/readiness`, and backup-first `POST /api/admin/cleanup-test-accounts`.

*(Screenshots are not bundled in this repository — visit the live website above to inspect the interface directly.)*

---

## Local Setup

Requires **Node.js 22+** and **npm**. This app requires a **persistent Node.js host** capable of holding open WebSocket connections.

```bash
git clone https://github.com/<your-username>/krikbuzz-live.git
cd krikbuzz-live
npm ci
cp .env.example .env
# Fill in your values inside .env (never commit .env!)
npm run dev
```

Production build & start:

```bash
npm run build
npm start
```

Server listens on `http://localhost:3000` (HTTP REST + native WebSocket `/ws`).

### Generating `JWT_SECRET` Independently

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Paste the generated hex string into `JWT_SECRET` in `.env` (mandatory when `NODE_ENV=production`).

---

## Environment Variables (`.env.example`)

| Variable | Required | Purpose |
|---|---|---|
| `MONGODB_URI` | Prod recommended | MongoDB Atlas SRV URI ending in `/krikbuzz_live?retryWrites=true&w=majority` (must not include `< >` brackets or quotes). If set and unreachable/unauthorized, the server fails fast. When unset, falls back to `data/krikbuzz-state.json` + append-only `data/balls-archive/<matchId>.ndjson`. |
| `JWT_SECRET` | Prod required | Long random HMAC-SHA256 signing secret for Bearer JWTs. |
| `GEMINI_API_KEY` | Optional | Enables server-side Gemini (`gemini-4-hydrogen`) for batched commentary, Ask intent parsing, moderation, and innings highlights. Deterministic fallbacks run automatically when unset, rate-limited (`429`), or on timeout. |
| `PORT` | Optional | HTTP & WebSocket port (default `3000`). |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Optional | Seeded/updated `role: "admin"` account on server startup. |
| `TEST_FAN_EMAIL` / `TEST_FAN_PASSWORD` | Optional | Dedicated evaluator `role: "fan"` account created/updated on startup. |
| `KRIKBUZZ_DATA_DIR` | Optional | Override directory for local JSON/NDJSON storage (isolates automated tests from live data). |

### Dedicated Evaluator Fan Login

- **Seeded Evaluator Account:** Configured via `TEST_FAN_EMAIL` and `TEST_FAN_PASSWORD` environment variables (`role: "fan"`, `accountType: "standard"`). For grading, credentials are shared privately via the submission portal — never committed to Git.
- **Self-Service Signup:** Evaluators may also create a fan account anytime via **Sign In → Sign Up** (`POST /api/auth/signup`), which always enforces `role: "fan"` and `accountType: "standard"`.
- **Admin Access:** Protected exclusively via `ADMIN_EMAIL` / `ADMIN_PASSWORD`. There is no public admin-claim endpoint.

---

## API & WebSocket Summary

Full request/response schemas are documented in [`API_CONTRACT.md`](./API_CONTRACT.md).

- **Health & Matches:** `GET /api/health`, `GET /api/matches`, `GET /api/matches/:id` (supports `?includeLoopBalls=1`), `GET /api/matches/:id/balls?since=<seq>`
- **Auth:** `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile`
- **Predictions & Leaderboard:** `POST /api/matches/:id/predictions`, `GET /api/matches/:id/predictions/me`, `GET /api/matches/:id/leaderboard` (returns `{ matchId, leaderboard, sampleLeaderboard }`)
- **Chat & AI:** `GET /api/matches/:id/chat`, `POST /api/matches/:id/chat` (`422` moderated, `429` rate-limited), `POST /api/matches/:id/chat/:msgId/react`, `POST /api/matches/:id/ask` (`429` at `10 req/min/IP`)
- **Admin (JWT `role: "admin"`):** `GET /api/admin/overview`, `GET /api/admin/readiness`, `POST /api/admin/cleanup-test-accounts` (`{ dryRun: true | false }`), `POST /api/matches/:id/simulate`, `/api/admin/matches` CRUD
- **WebSocket:** `/ws?matchId=<id>&since=<seq>` — frames: `ball`, `commentary_update`, `replay_complete`, `match_state`, `match_reset`, `leaderboard_update`, `chat`, `chat_reaction`, `innings_summary`, `presence`, `error` (`REPLAY_FAILED` / `BUFFER_OVERFLOW`).

> **Over Numbering:** Prediction API/UI overs are **1-indexed (`1–20`)**; ball event overs are **0-indexed (`0–19`, `overLabel` `0.1–0.6`)**.

---

## Verified Test Results & Metrics

All checks below were executed directly against this codebase before submission:

| Test Suite | Environment | Result | Key Metrics |
|---|---|---|---|
| `npm run lint` (`tsc --noEmit`) | Local | **PASS** | `0` TypeScript errors |
| `npm run build` (`vite build`) | Local | **PASS** | Production bundle built cleanly |
| `npm ci --dry-run` | Local | **PASS** | Exit `0`, no `ERESOLVE` conflicts |
| `npm test` (`tests/cricket.unit.test.ts`) | Local | **PASS** | `22/22` passed (overs, extras, `loopId`, AI validators, completed summary preservation, NDJSON recovery, leaderboard exclusion, backup-first cleanup, write-failure rollback) |
| `npm run test:contract` | Isolated temp server (`KRIKBUZZ_DATA_DIR`, JSON mode) | **PASS** | `13/13` passed (`401`/`403`/`404`/`409`/`422`/`429`, Ask grounding, rate limits) |
| `npm run test:ws` (`50` concurrent clients) | Local server (`localhost:3000`, JSON mode) | **PASS** | Delivery gaps `2500–2501ms`; fan-out spread `min=0ms avg=1.79ms p95=3ms max=4ms`; server→client e2e `min=1ms avg=3.13ms p95=4ms max=5ms` (threshold `< 1000ms`); reconnect replay `[4057] -> live 4058` with zero gaps |
| MongoDB Atlas (`krikbuzz_live`) | Live Atlas M0 (`ap-south-1`, MongoDB `8.0.40`) | **PASS** | `ping: 1` ok; all `7` collections & unique/replay indexes created; isolated CRUD probe passed & cleaned up; live ball writes `75 → 77`; WS replay `[76, 77] → 78`; restart persistence verified (`seq 77 → 108 → 109`, `simulatorRunning: true`); local JSON/NDJSON untouched |
| Live `https://krikbuzz-live-smartlearn7.ai.studio/api/health` | Deployed | **PASS** | Returns `{"status":"ok"}` *(50-client WS load benchmark was run locally, not against the shared public URL)* |

---

## Mandatory Requirement Status

| ID | Requirement | Status |
|---|---|---|
| M1 | Auth & Roles (`fan` / `admin`) | **Implemented** (`scrypt` + HMAC JWT, no claim-admin endpoint) |
| M2 | Live Feed & Scorecard | **Implemented** (always-live `demo`, monotonic `seq`, `loopId`, wides/no-balls/byes/leg-byes) |
| M3 | Realtime WS & Reconnect Replay | **Implemented** (per-client ordered replay barrier + `pong` watchdog) |
| M4 | Predictions & Leaderboard | **Implemented** (`0-5`/`6-10`/`11+`, 10/3/0 scoring, dynamic podium, sample/test exclusion) |
| M5 | Fan Chat, Rate Limit & Moderation | **Implemented** (`5 msg/10s`, multilingual EN/HI/Hinglish/TE/Tenglish rules + AI check) |
| M6 | AI Commentary & Ask the Match | **Implemented with Fallback** (intent-only grounding; see honest quota limitation below) |
| M7 | Product Quality & PWA | **Implemented** (dark-lavender theme, custom icons, `sw.js` v5, IndexedDB offline cache, responsive) |
| G1 | Redis Pub/Sub Multi-Instance WS | **Not Implemented (Stage 2)** — single-instance WS hub active; scaling design in `ARCHITECTURE.md` |
| G2 | AI Innings Summary | **Implemented with Fallback** (3 validated bullets per completed innings) |

---

## Transparent AI Usage Summary & Honest Quota Limitation

All runtime AI calls execute strictly server-side in `server/ai.ts` via `@google/genai` Interactions API (`store: false`, `thinking_level: "low"`), with full details in [`AI_USAGE.md`](./AI_USAGE.md).

- **Current Model:** `gemini-4-hydrogen` (switched from `gemini-3.5-flash-lite` after hitting the Free Tier `500` requests/day `429 RESOURCE_EXHAUSTED` quota).
- **Observed Quota Limitation:** Under the Free Tier API key tested pre-submission, `gemini-3.5-flash-lite` returned `429` daily exhaustion, and `gemini-helium` / `gemini-4-hydrogen` completed plain-text `"OK"` probes (`75.6s` and `8.0s`) but timed out on structured JSON requests (`>12–20s`).
- **Protection in Place:** Background commentary is throttled to max **1 batch / 60s** (only when fans are connected), daily `429` errors trigger a `5`-minute backoff, and all endpoints fall back cleanly to validated deterministic templates/rules/keyword intent parsing so the app never stalls or invents numbers.

---

## Known Limitations & Future Improvements

- **Simulated Cricket Data:** External live cricket fixture/ball-by-ball API integration is not configured.
- **Horizontal Scaling:** Single-instance Node.js + WebSocket hub; Redis Pub/Sub, distributed leader election for the simulator, and shared Redis rate limits are planned for Stage 2.
- **Notifications:** Match alerts and upcoming-match reminders run only while the browser tab remains open (closed-browser VAPID Web Push is not implemented).
- **MongoDB Atlas Network Rule:** Temporary `0.0.0.0/0` access rule should be restricted after judging.

---

## Documentation Index

- [`ARCHITECTURE.md`](./ARCHITECTURE.md) — Mermaid system, database, replay barrier, scoring, AI, and 100k scaling diagrams
- [`API_CONTRACT.md`](./API_CONTRACT.md) — Complete REST & WebSocket contract
- [`REQUIREMENTS.md`](./REQUIREMENTS.md) — Round 2 checklist
- [`AI_USAGE.md`](./AI_USAGE.md) — Runtime AI & development disclosure
- [`CREDITS.txt`](./CREDITS.txt) — Media & asset attribution

---

<div align="center">
  <sub>Every Ball. Every Moment. · Krikbuzz Live</sub>
</div>
