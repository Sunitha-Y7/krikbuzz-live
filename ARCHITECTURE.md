# Krikbuzz Live — Architecture

This document describes the production architecture, data model, real-time synchronization guarantees, AI grounding pipeline, trade-offs, and horizontal scaling path for **Krikbuzz Live**.

## 1. Overall System Architecture

```mermaid
flowchart TB
  subgraph Client["Browser / Mobile PWA (React 19 + TypeScript + Tailwind v4)"]
    UI["Dark-Lavender Broadcast UI\n(90-frame Helicopter Hero, Live Centre,\nSchedule, Two-Tab Leaderboard, Arena, Profile)"]
    API["REST Client (src/lib/api.ts)\nJWT Bearer Auth"]
    WSClient["MatchStreamClient (src/lib/matchStream.ts)\nWS + since cursor + loopId + pong watchdog"]
    IDB["Offline Cache (src/lib/offlineCache.ts)\nIndexedDB Scorecard + sw.js v5 App Shell"]
  end

  subgraph Server["Persistent Node.js Server (Express + Native ws · server.ts)"]
    Auth["server/auth.ts\nscrypt + HMAC-SHA256 JWT\nrole & accountType enforcement"]
    Sim["server/simulator.ts\nAlways-live 'demo' match\n1000-3000ms tick · monotonic seq · loopId"]
    AI["server/ai.ts\ngemini-4-hydrogen (store: false)\n60s commentary throttle + validators"]
    Store["server/store.ts\nBounded in-memory cache\n+ majority-write MongoDB / JSON+NDJSON fallback"]
    Hub["WS Room Hub\nPer-client ordered replay barrier\n& pre-serialized broadcast"]
    RL["In-Memory Sliding-Window Rate Limits\nChat: 5/10s/user · Ask: 10/60s/IP"]
  end

  subgraph External["External Services"]
    Mongo[("MongoDB Atlas (krikbuzz_live)\nPrimary Durable Store\n(or local JSON + NDJSON fallback)")]
    Gemini["Gemini API (@google/genai)\nInteractions API (gemini-4-hydrogen)"]
  end

  UI --> API
  UI --> WSClient
  UI --> IDB
  API -- "HTTPS REST (/api/*)" --> Auth
  API -- "HTTPS REST (/api/*)" --> RL
  RL --> AI
  RL --> Store
  WSClient -- "WSS (/ws?matchId=demo&since=seq)" --> Hub
  Sim -- "persistBall / updateScore" --> Store
  Sim -- "onBall / onOverScored / onMatchReset" --> Hub
  Sim -. "max 1 batch / 60s when fans connected" .-> AI
  AI -. "HTTPS (store: false)" .-> Gemini
  Store -- "mongodb ^8.0.0 (writeConcern: majority)" --> Mongo
```

## 2. Database Model & Collections (`krikbuzz_live`)

When `MONGODB_URI` is set, `server/store.ts` connects using the native `mongodb` driver (`^8.0.0`), calls `client.db()` (selecting `krikbuzz_live` from the URI path), creates unique and replay indexes on startup, and fails fast if authentication/connectivity fails. When `MONGODB_URI` is unset, it uses atomic local JSON (`data/krikbuzz-state.json`) paired with an append-only NDJSON ball archive (`data/balls-archive/<matchId>.ndjson`).

```mermaid
erDiagram
  USERS {
    string id PK
    string email UK "unique index"
    string name
    string passwordHash "scrypt salted hash"
    string role "fan | admin"
    string accountType "standard | sample | test"
    boolean isDemo
    boolean isTest
    string favouriteTeam
  }
  MATCHES {
    string id PK "unique index ('demo' always live)"
    string format "T20 | ODI | Test"
    string status "live | upcoming | completed"
    int seq "monotonic ($max guard)"
    int loopId "increments on reset ($max guard)"
    boolean simulated
  }
  BALLS {
    string id PK
    string matchId FK "unique (matchId, seq)"
    int loopId "index (matchId, loopId, seq)"
    int seq "never resets across loops"
    int innings "1 | 2"
    int over "0-indexed (0..19)"
    string extraType "NONE | WIDE | NO_BALL | BYE | LEG_BYE"
    boolean isLegal
    string commentarySource "gemini | template"
  }
  PREDICTIONS {
    string id PK
    string matchId FK
    string userId FK
    int loopId "unique (matchId, userId, loopId, innings, over)"
    int innings "1 | 2"
    int over "1-indexed (1..20)"
    string predictedBucket "0-5 | 6-10 | 11+"
    string status "pending | scored"
    int points "10 | 3 | 0"
  }
  CHAT {
    string id PK
    string matchId FK "index (matchId, createdAt)"
    string userId FK
    string text
    string createdAt
  }
  SUMMARIES {
    string matchId FK "unique (matchId, loopId, innings)"
    int loopId
    int innings
    string[] highlights
    string source "gemini | template"
  }
  COUNTERS {
    string _id PK "'match:<matchId>'"
    int seq "$max guard"
    int loopId "$max guard"
  }
  MODERATION_LOGS {
    string id PK
    string matchId FK
    string userId FK
    string reason
    string createdAt
  }

  MATCHES ||--o{ BALLS : "records"
  MATCHES ||--o{ PREDICTIONS : "scores"
  MATCHES ||--o{ CHAT : "hosts"
  MATCHES ||--o{ SUMMARIES : "summarizes"
  MATCHES ||--|| COUNTERS : "tracks monotonic seq"
  USERS ||--o{ PREDICTIONS : "submits"
  USERS ||--o{ CHAT : "sends"
```

## 3. Simulator & Live WebSocket Broadcast Flow

Every simulated delivery is persisted first (monotonic `seq` and active `loopId`) and immediately broadcast to connected room clients. AI commentary runs asynchronously in a throttled queue so model latency never delays scoreboard updates.

```mermaid
sequenceDiagram
  autonumber
  participant Sim as MatchSimulator (2500ms tick)
  participant Store as server/store.ts
  participant DB as MongoDB Atlas / NDJSON
  participant Hub as WS Room Hub
  participant AI as server/ai.ts (gemini-4-hydrogen)
  participant Client as Connected Fan Browsers

  Sim->>Store: appendBall(matchId="demo", loopId, seq+1)
  Store->>DB: upsert ball (unique matchId+seq, majority write) + $max counter
  Sim->>Hub: onBall(ballEvent)
  Hub->>Client: Pre-serialized WS frame { type: "ball", seq, loopId, ... }
  Note over Sim,AI: Background commentary only when fans connected & >=60s since last call
  Sim->>AI: generateBatchBallCommentary(latest <= 5 balls)
  alt Gemini responds valid JSON within 7s
    AI-->>Sim: { seq, text, source: "gemini" } (validated numbers & names)
    Sim->>Store: updateBallCommentary(seq, text, "gemini")
    Sim->>Hub: onCommentaryUpdate(seq, text, "gemini")
    Hub->>Client: Live commentary upgrade frame
  else Timeout / 429 quota / validation failure
    AI-->>Sim: Deterministic template retained (no stall)
  end
```

## 4. Reconnection, `loopId` & Ordered Missed-Ball Replay Barrier

```mermaid
sequenceDiagram
  autonumber
  participant Client as Browser (lastContiguousSeq = 100)
  participant Hub as WS Server (WsClientSession)
  participant Store as server/store.ts (Memory + DB)

  Note over Client: Network drops while seq 101..103 happen (live seq 104 arrives mid-replay)
  Client->>Hub: Connect /ws?matchId=demo&since=100
  Hub->>Hub: Set session.replaying = true (buffer incoming live frames)
  Hub->>Store: getBallsAsync("demo", since=100)
  par Live broadcast arrives during async query
    Hub->>Hub: Buffer live { type: "ball", seq: 104 } in session.pending (max 200)
  and Async replay query completes
    Store-->>Hub: [101, 102, 103] (strictly ascending)
  end
  Hub->>Client: Send 101, 102, 103 (ascending)
  Hub->>Hub: Flush session.pending where seq > 103 (deduplicated)
  Hub->>Client: Send 104
  Hub->>Client: Send { type: "replay_complete", loopId, latestSeq: 104 }
  Hub->>Hub: Set session.replaying = false
  Note over Client: Idempotent merge advances contiguous cursor & shows Caught-Up summary
```

If a client buffer overflows with authoritative frames, the server closes the socket with code `1013` (`BUFFER_OVERFLOW`). On replay query failure, the server emits `{ type: "error", code: "REPLAY_FAILED" }` instead of a false `replay_complete`.

## 5. Prediction Locking & 10 / 3 / 0 Scoring

```mermaid
flowchart LR
  Req["POST /api/matches/:id/predictions\n{ innings, over (1-indexed), bucket }"] --> LiveCheck{"Match live & not paused?"}
  LiveCheck -- No --> E409A["HTTP 409: Match not accepting predictions"]
  LiveCheck -- Yes --> Target["Compute open target via getOpenPredictionTarget()"]
  Target --> FirstBall{"Has ANY delivery started requested over?\n(includes legal, WIDE, NO_BALL)"}
  FirstBall -- Yes --> E409B["HTTP 409: Over already started / locked"]
  FirstBall -- No --> Dup{"Unique (matchId, userId, loopId, innings, over)?"}
  Dup -- Duplicate --> E409C["HTTP 409: Already predicted"]
  Dup -- OK --> Save["createPredictionAsync()\n(majority MongoDB insert / atomic JSON flush;\nrolls back in-memory on failure -> HTTP 503)"]
  Save --> Pending["Status: pending (HTTP 201)"]
  Pending --> OverEnd["When over completes (6 legal balls or innings end)"]
  OverEnd --> Bucket["actualBucket = 0-5 | 6-10 | 11+"]
  Bucket --> Score{"Compare predicted vs actual bucket"}
  Score -- Exact --> P10["10 pts"]
  Score -- Adjacent --> P3["3 pts"]
  Score -- Opposite (0-5 vs 11+) --> P0["0 pts"]
  P10 --> LB["Update leaderboard (excludes sample & test accounts)"]
  P3 --> LB
  P0 --> LB
```

## 6. Grounded AI & Deterministic Fallback Pipeline

```mermaid
flowchart TB
  subgraph Ask["Ask the Match (POST /api/matches/:id/ask · 10 req/min/IP)"]
    Q["User question wrapped in <user_question>"] --> QGate{"GEMINI_API_KEY set & not in 429 backoff?"}
    QGate -- Yes --> QAI["ai.interactions.create (gemini-4-hydrogen, low)\nReturns JSON intent ONLY: { intent, player, over, innings }"]
    QAI -- "Timeout (5s) / 429 / invalid" --> QFallback["parseAskIntentByKeywords()"]
    QGate -- No --> QFallback
    QAI -- Valid JSON --> Engine["Deterministic TypeScript engine\n(buildAnswerFromIntent on active loopId balls)"]
    QFallback --> Engine
    Engine --> Ans["Grounded answer or safe refusal\n(zero LLM-invented numbers)"]
  end

  subgraph Mod["Chat Moderation (POST /api/matches/:id/chat · 5 msg/10s/user)"]
    M["Fan message"] --> LocalRule["checkLocalModerationRules()\nEN / HI / Hinglish / TE / Tenglish + spaced/leetspeak"]
    LocalRule -- Blocked --> M422["HTTP 422 + log to moderationLogs (not broadcast)"]
    LocalRule -- Passed --> MGate{"AI available?"}
    MGate -- Yes --> MAI["Gemini JSON check { allowed, reason } (timeout 3.5s)"]
    MAI -- Blocked --> M422
    MAI -- "Allowed / timeout / 429" --> MBroadcast["Persist & broadcast to chat room"]
    MGate -- No --> MBroadcast
  end
```

## 7. Design Decisions & Trade-Offs

| Decision | Rationale | Trade-Off |
|---|---|---|
| **Native `ws` + Express on single Node.js process** | Minimal latency (`p95 = 4ms` across 50 clients), zero proxy/framework bloat, atomic replay barrier control | Bound to one instance until Redis Pub/Sub is added |
| **MongoDB primary + local JSON/NDJSON fallback** | Fails fast on broken `MONGODB_URI`, survives restarts with `$max` guards, preserves full history; still runnable locally without Atlas | Does not auto-migrate between JSON and MongoDB (intentional to prevent accidental overwrites) |
| **Bounded memory cache + full durable ball archive** | Sub-millisecond reconnect replay for recent 600 balls + active loop while keeping full history indexed in MongoDB / NDJSON | Very deep historical replay (`seq` far behind cache) incurs an indexed async DB read |
| **Server-controlled `accountType` (`standard` / `sample` / `test`)** | Prevents seeded baseline or automated contract-test accounts from polluting competitive fan rankings | Requires explicit admin backup-first cleanup for legacy pre-flag test accounts |
| **Intent-only AI + deterministic fallback** | Prevents hallucinated cricket stats and guarantees `HTTP 200` uptime during Gemini Free Tier `429`/timeout windows | Keyword fallback cannot interpret complex multi-clause phrasing |
| **Over numbering convention** | Prediction API/UI overs are **1-indexed (`1–20`)**; ball event overs are **0-indexed (`0–19`, `overLabel` `0.1–0.6`)** | Callers must keep the +1 display offset explicit |

## 8. Scaling Plan for 100,000 Concurrent Fans (Stage 2 — Not Yet Implemented)

```mermaid
flowchart LR
  Fans["100,000 Concurrent Fans"] --> LB["Load Balancer / Edge TLS"]
  LB --> GW1["WS Gateway Pod 1"]
  LB --> GW2["WS Gateway Pod 2"]
  LB --> GWN["WS Gateway Pod N"]
  SimWorker["Dedicated Single Simulator Worker\n(Leader lock via Redis)"] --> MongoPrimary[("MongoDB Atlas\n(Replica Set + Sharded balls)")]
  SimWorker --> Redis["Redis Cluster\n(Pub/Sub match:<id> +\nShared Rate Limits +\nSnapshot Cache)"]
  Redis --> GW1
  Redis --> GW2
  Redis --> GWN
  GW1 --> MongoPrimary
  GW2 --> MongoPrimary
  GWN --> MongoPrimary
```

**What breaks first today:**
1. **Single-process WebSocket ceiling** (~1,000 connections per Cloud Run instance) → Solve with stateless WS gateways + Redis Pub/Sub fan-out.
2. **Duplicate simulator hazard** on horizontal scale-out → Solve with a single dedicated simulator worker holding a distributed leader lock.
3. **Process-local rate-limit `Map` buckets** → Move chat and `/ask` sliding-window counters to Redis.
4. **Cold-connect snapshot computation** → Cache materialized `MatchSnapshot` JSON in Redis keyed by `(matchId, seq)`.
