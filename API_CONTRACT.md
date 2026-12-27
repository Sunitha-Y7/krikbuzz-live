# Official API Contract

All endpoints preserve the exact contracts specified in the **AccioJob India AI Open — Round 2** brief.

## 1. Health Check
- **Method & Path**: `GET /api/health`
- **Response (`200 OK`)**:
```json
{ "status": "ok" }
```

## 2. Authentication (Bearer Token)

### Sign Up
- **Method & Path**: `POST /api/auth/signup`
- **Request Body**: `{ "email": "fan@example.com", "password": "secret", "name": "Priya" }`
- **Response (`201 Created`)**:
```json
{
  "token": "<hmac-jwt-token>",
  "user": { "id": "...", "email": "...", "name": "...", "role": "fan", "favouriteTeam": "IND" }
}
```
- **Note**: Role is always assigned `"fan"` on signup.

### Login
- **Method & Path**: `POST /api/auth/login`
- **Request Body**: `{ "email": "fan@example.com", "password": "secret" }`
- **Response (`200 OK`)**: `{ "token": "...", "user": { ... } }`
- **Auth Header**: `Authorization: Bearer <token>` on all protected routes.

### Current User (Helper)
- `GET /api/auth/me` (Bearer required) → `{ "user": { ... } }`
- `PATCH /api/auth/me` (Bearer required) → updates `name`, `favouriteTeam`.

### Admin & Test Fan Accounts
- Admin and test fan accounts are provisioned on startup from `ADMIN_EMAIL` / `ADMIN_PASSWORD` and `TEST_FAN_EMAIL` / `TEST_FAN_PASSWORD`.
- Public admin-claim endpoints (`/api/auth/claim-admin`, `/api/auth/admin-status`) are removed and return `404`.

## 3. Matches & Ball Feed

### List Matches
- **Method & Path**: `GET /api/matches`
- **Response (`200 OK`)**: `{ "matches": [ ... ] }` (includes always-live match with `id: "demo"`).

### Full Match Snapshot (Helper)
- **Method & Path**: `GET /api/matches/:id` (optional `?includeLoopBalls=1`)
- **Response (`200 OK`)**: Full calculated `MatchSnapshot` (scorecards, overs, recent balls, win probability estimate, innings summaries; includes `loopBalls` when requested).

### Missed Balls Replay
- **Method & Path**: `GET /api/matches/:id/balls?since=<seq>`
- **Response (`200 OK`)**: `{ "balls": [ ... ] }` — every delivery strictly after `since`, ordered by ascending integer `seq`.

## 4. WebSocket Real-Time Stream
- **URL**: `ws(s)://<host>/ws?matchId=<id>&since=<seq>`
- **Ball Event Payload**: JSON message containing `"type": "ball"` and strictly increasing integer `"seq"`, plus full delivery fields (`innings`, `over`, `ballInOver`, `overLabel`, `batter`, `bowler`, `runsBatter`, `runsExtra`, `totalRuns`, `extraType`, `isLegal`, `isWicket`, `scoreRuns`, `scoreWickets`, `oversTotal`, `commentary`).
- **Additional Events**:
  - `replay_complete`: `{ type, matchId, since, replayedCount, latestSeq, loopId }` (emitted only after successful replay + barrier flush)
  - `error`: `{ type: "error", message, code?: "REPLAY_FAILED" | "BUFFER_OVERFLOW" }`
  - `commentary_update`: `{ type, matchId, seq, loopId, commentary, commentarySource }`
  - `chat_message`: `{ type, matchId, message }`
  - `chat_reaction`: `{ type, matchId, messageId, reactions }`
  - `leaderboard_update`: `{ type, matchId, leaderboard, sampleLeaderboard? }`
  - `innings_summary`: `{ type, matchId, summary }`
  - `match_state`: `{ type, matchId, simulatorRunning, simulatorIntervalMs, status, statusNote }`
  - `match_reset`: `{ type, matchId, snapshot }`
  - `matches_updated`: `{ type, matchId, matches }`
  - `presence`: `{ type, matchId, connections }`

## 5. Predictions
- **Method & Path**: `POST /api/matches/:id/predictions` (Bearer auth required)
- **Request Body**: `{ "innings": 1, "over": 4, "bucket": "0-5" | "6-10" | "11+" }`
- **Rules**:
  - One prediction per user per `(matchId, innings, over)` (`409` on duplicate).
  - Locked once the over has started (`409` if started).
  - Scored automatically on over completion: **10 pts** exact, **3 pts** adjacent, **0 pts** miss.
- **Helper**: `GET /api/matches/:id/predictions/me` (Bearer required).

## 6. Leaderboard
- **Method & Path**: `GET /api/matches/:id/leaderboard`
- **Response (`200 OK`)**: `{ "matchId": "...", "leaderboard": [ ... ], "sampleLeaderboard": [ ... ] }`
- **Note**: `leaderboard` contains **competitive real registered fans only** (`sample` and `test` accounts excluded server-side). `sampleLeaderboard` contains clearly separated illustrative accounts.

## 7. Fan Chat & Moderation
- **History**: `GET /api/matches/:id/chat` → `{ "messages": [ ... ] }`
- **Post Message**: `POST /api/matches/:id/chat` (Bearer auth required)
  - **Request Body**: `{ "text": "What a cover drive!" }`
  - **Rate Limit**: 5 messages per 10 seconds per user → **`429 Too Many Requests`**.
  - **AI Moderation**: Abusive/inappropriate messages blocked and NOT broadcast → **`422 Unprocessable Entity`**.
  - **Success**: `201 Created { message, remainingInWindow }` and broadcast over WebSocket.
- **Reactions**: `POST /api/matches/:id/chat/:msgId/react` `{ "emoji": "🔥" | "🏏" | "👍" | "👏" | "😮" }`

## 8. Ask the Match (AI)
- **Method & Path**: `POST /api/matches/:id/ask`
- **Request Body**: `{ "question": "Who is the top scorer?" }`
- **Response (`200 OK`)**: `{ "answer": "...", "source": "gemini" | "fallback", "matchId": "...", "asOfSeq": 24 }`

## 9. Simulator Control (Admin Only)
- **Method & Path**: `POST /api/matches/:id/simulate` (Bearer auth + `role === "admin"` required; returns `401`/`403` otherwise)
- **Request Body**: `{ "action": "start" | "pause" | "resume" | "reset" | "step" | "speed", "intervalMs"?: 1000..3000 }`
- **Response (`200 OK`)**: `{ "ok": true, "action": "...", "simulatorRunning": boolean, "seq": number }`

## 10. Admin Match Management & Operations (Admin Only)
- **Create / Update Fixture**: `POST /api/admin/matches` (Bearer auth + `role === "admin"` required; Zod-validated schema; broadcasts `matches_updated` over WebSocket).
- **Delete Fixture**: `DELETE /api/admin/matches/:id` (Bearer auth + `role === "admin"` required; `demo` match cannot be deleted).
- **Readiness Diagnostics**: `GET /api/admin/readiness` (safe non-secret summary: persistence mode, DB connectivity, queued/dropped writes, AI availability, simulator status, external fixture provider status).
- **Test-Account Cleanup**: `POST /api/admin/cleanup-test-accounts` (`{ "dryRun": true | false }`, defaults to `true`; writes timestamped backup to `data/backups/` before removing flagged test accounts).

