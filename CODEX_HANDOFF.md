# Stage 2 Production Scaling Notes

## 1. Completed in Current Build
- Full responsive React 19 + TypeScript + Tailwind v4 frontend (Lavender Stadium Midnight dark / Soft Lavender light theme, mobile-first down to 360px).
- Express + native `ws` server matching all required REST & WebSocket contracts.
- Always-live simulated `demo` match with **monotonic `seq`**, **`loopId` isolation**, and full **byes / leg byes** support (`src/shared/cricket.ts`).
- **MongoDB persistence** (`server/store.ts`) across `users`, `matches`, `balls`, `predictions`, `chat`, `moderationLogs`, `summaries`, `counters` with unique indexes and JSON fallback only when `MONGODB_URI` is unset.
- Server-only REST auth & RBAC: `scrypt` password hashing, HMAC-SHA256 Bearer JWT (`JWT_SECRET` required in production), env-seeded admin & test fan accounts, **removed** `/api/auth/claim-admin`, `/api/auth/admin-status`, and browser Firebase/Firestore code.
- Hardened Gemini integration (`server/ai.ts`, `gemini-3.5-flash-lite`): batched 5-ball commentary (skipped when 0 fans connected, 429 backoff, fact-validated), intent-only Ask the Match (`10/min/IP` rate limit), and multilingual moderation (English, Hindi, Hinglish, Telugu, Tenglish) with spaced-letter/leetspeak fallback.
- Reconnect `pong` watchdog (`src/lib/matchStream.ts`), alert suppression during replay, Offline/Reconnecting banners, loading/empty/error states, Escape & focus-trap modals, labelled inputs, and `role="alert"` errors.
- Offline IndexedDB scorecard caching, service worker, manifest, and install prompt.

## 2. Remaining Stage 2 Scaling Work
1. **Redis Pub/Sub & Multi-Instance WebSocket Gateways (G1)**:
   - Publish ball, chat, commentary, and leaderboard events over Redis channels (`match:<id>`) so multiple Cloud Run instances can serve 100k fans.
   - Keep **only one** simulator worker running via leader lock or dedicated worker service.
2. **Distributed Rate Limiting**:
   - Move chat (`5/10s/user`) and `/ask` (`10/min/IP`) rate limit buckets from in-memory `Map` to Redis sorted sets / Lua scripts.
3. **Background Web Push Delivery**:
   - Connect notification preferences to VAPID Web Push if push alerts while the browser tab is closed are desired.
4. **External Monitoring & Secrets Rotation**:
   - Configure structured alerting for MongoDB latency, Gemini `429` backoff frequency, and WebSocket connection counts.

## 3. Replaceable Adapter Interfaces
- Frontend REST: `src/lib/api.ts`
- Frontend Real-Time Stream: `src/lib/matchStream.ts`
- Backend Persistence: `server/store.ts`
- Backend AI Service: `server/ai.ts`
