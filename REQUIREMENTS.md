# Requirements Traceability — AccioJob Round 2

## Mandatory Requirements
- **M1 Auth & Roles**: Implemented — `scrypt` password hashing, HMAC-SHA256 Bearer JWT, `role: "fan"` enforced on public signup, admin routes enforce `401`/`403`, `/api/auth/claim-admin` removed (`404`). Explicit server-controlled `accountType` (`standard` | `sample` | `test`) prevents test/sample contamination.
- **M2 Live Feed & Scorecard**: Implemented — Always-live match `id: "demo"` (2500ms default, clamped `<= 3000ms`), monotonic `seq` across loops, `loopId` isolation, wides/no-balls/byes/leg-byes, exact CRR/RRR/batting/bowling/extras/FoW. Zero silent balls on match reset.
- **M3 Realtime & Replay**: Implemented — Native WebSocket hub (`/ws?matchId=<id>&since=<seq>`) with **per-client ordered replay barrier** (queues live broadcasts while async replay runs, flushes strictly ascending and deduplicated, sends `error` instead of bogus `replay_complete` on query failure), exponential reconnect backoff, and IndexedDB cache recovery.
- **M4 Predictions & Leaderboard**: Implemented — Open next over only (`0-5`, `6-10`, `11+`), first delivery (including wides/no-balls) locks the over, 1 per user per over per loop, strict persistence rollback (HTTP `503` on storage failure), 10/3/0 scoring. Two-tab Leaderboard defaults to **Player Rankings** (live scorecard figures) and separates **Fan Prediction Rankings** (real fans only, dynamic podium with no empty columns).
- **M5 Fan Chat**: Implemented — Real-time chat per match, emoji reactions, 5 messages / 10s rate limit (`429`), multilingual rule + Gemini AI moderation blocking abuse (`422`) without broadcasting.
- **M6 AI Features**: Implemented — Server-side `gemini-3.5-flash-lite` (`store: false`, `thinking_level: "minimal"`) for batched non-blocking ball commentary, validated innings highlights, multilingual chat moderation, and intent-only **Ask the Match** (all numbers computed deterministically in server code, `10 req/min/IP`).
- **M7 Product Quality**: Implemented — Dark lavender editorial broadcast theme (`#100D1C`, `#1C172B`, `#342A49`, `#C4B5FD`, `#8B5CF6`, `#FF6482`, `#34D399`), integrated transparent hero score overlay, global upcoming match reminders, pause-on-hover/focus/reduced-motion ticker, keyboard focus rings, `aria-live` feedback, and honest simulated-data disclosures.

## Good-to-Have, Bonus & Explicit Gaps
- **G1 Redis Pub/Sub Multi-Instance WS**: Not implemented (single-instance WS hub active today; scaling architecture documented in `ARCHITECTURE.md`).
- **G2 AI Innings Summary**: Implemented — 3 factual highlights generated and validated at innings end.
- **External Live Cricket Provider**: Not configured (all match scores and schedules are simulated and explicitly labeled).
- **MongoDB Atlas Live Verification**: Driver, indexes, majority write concern, `$max` counter guards, and retry tracking are implemented; live Atlas testing requires `MONGODB_URI` to be configured.
- **Bonus PWA Offline Scorecard**: Implemented — `manifest.webmanifest`, `sw.js` v4 (caches shell, hero poster, JS/CSS bundles, and images), IndexedDB scorecard cache.
- **Bonus Browser Notifications**: Partial — foreground in-tab alerts and global upcoming-match reminders work while the tab remains open. True closed-browser Web Push (VAPID keys + push subscriptions + SW `push` handler) is **not implemented**.
- **Bonus Voice Ask the Match**: Implemented — Web Speech API input button with unsupported-browser fallback.
