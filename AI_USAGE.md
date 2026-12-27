# AI Usage Log

## Runtime AI Features (Gemini via `@google/genai` Interactions API)
All runtime AI calls run strictly server-side in `server/ai.ts` using model **`gemini-4-hydrogen`** (`store: false`, `thinking_level: "low"`), reading `GEMINI_API_KEY` from server environment variables. Earlier development used `gemini-3.5-flash-lite`; it was switched to `gemini-4-hydrogen` after the Free Tier daily limit (`500` requests/day, HTTP `429 RESOURCE_EXHAUSTED`) was reached.

1. **Batched Ball-by-Ball Commentary (`generateBatchBallCommentary`)**
   - Batches up to `5` deliveries per call when WebSocket fans are connected and throttles background calls to at most **1 batch per 60 seconds** (`COMMENTARY_FLUSH_MS = 15s`, `COMMENTARY_MIN_INTERVAL_MS = 60s`).
   - Skipped completely when zero WebSocket fans are connected; applies a `60s` backoff on transient `429` or `5`-minute backoff on daily quota exhaustion.
   - Validates every returned line against allowed delivery numbers and player names; falls back to deterministic template commentary on timeout (`7s`), validation rejection, or quota errors.
   - Runs asynchronously after each ball event is persisted and broadcast so AI latency never delays the live scoreboard.

2. **Ask the Match (`answerMatchQuestion`)**
   - Wraps user input as untrusted `<user_question>` data and restricts Gemini strictly to **intent JSON extraction** (`{ intent, player, over, innings }`).
   - All numeric stats and sentences are computed deterministically in server TypeScript (`buildAnswerFromIntent`) from current `loopId` balls.
   - Refuses unsupported/future/injection questions and rate-limits at **10 req/min/IP**. Falls back to keyword intent parsing on timeout (`5s`) or quota errors.

3. **Fan Chat Moderation (`moderateChatMessage`)**
   - Applies a fast deterministic pre-filter covering English, Hindi, Hinglish, Telugu, and Tenglish (including spaced letters and leetspeak).
   - Calls Gemini with strict JSON schema output (`{ allowed: boolean, reason: string }`) to catch nuanced harassment/abuse while permitting normal cheering. Timeout: `3.5s`.
   - Rejected messages return HTTP `422` and are logged for admin review without broadcasting.

4. **Innings Summaries (`generateInningsHighlights`)**
   - Generates `3` factual bullet highlights from completed innings statistics and validates numbers/player names against the scorecard. Timeout: `8s`; falls back to deterministic template highlights.

## Honest Runtime Status Note
Under the current Free Tier API key tested prior to submission:
- `gemini-3.5-flash-lite` returned HTTP `429 RESOURCE_EXHAUSTED` (`500`/day limit).
- `gemini-helium` and `gemini-4-hydrogen` completed plain-text probes (`"OK"`), while structured JSON requests timed out under Free Tier queuing (`>12–20s`).
- Deterministic template/rule/keyword fallbacks kept all interactive endpoints (`HTTP 200` / `422`) working without stalling or hallucinating. Enabling billing on the Gemini API key enables consistent low-latency live AI responses.

## Development AI Disclosure
Krikbuzz Live (UI architecture, TypeScript cricket engine, Express/WebSocket server, tests, and documentation) was built with Google AI Studio. Match fixtures and live `demo` deliveries are simulated by `server/simulator.ts`.
