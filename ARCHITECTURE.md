# Commander — Architecture Overview

> Quick-reference for making decisions, understanding data flow, and planning changes.

---

## 1. High-Level Architecture

```
Browser
  └── Next.js App Router (src/app/)
        ├── Layout: Sidebar + Header (always rendered)
        └── Pages: React client components
              ↓  fetch() on mount + mutations
        REST API Routes (src/app/api/)
              ↓
        src/lib/db.ts  ←── SQLite (better-sqlite3, WAL mode)
              ↓
        data/commander.db   ←── persists across restarts

Task Execution Flow:
  UI clicks "▶ Run"
    → POST /api/tasks/[id]/run
    → executor.ts: createTaskRun() + upsertEntity(task, in-progress)
    → runTask() fires async (fire-and-forget)
         ├─ Anthropic API (streaming) if key set in settings
         └─ Simulated run (delay steps) if no key
    → GET /api/tasks/[id]/stream?runId=N  (SSE)
    → UI: live log lines appended in real-time

Cron Flow (on server start):
  instrumentation.ts → node-cron.schedule(cronExpr)
    → executeTask(id) on each trigger
```

**Data flow:** Pages `fetch('/api/entity')` on mount. All CRUD goes through API routes → `db.ts`. UI uses optimistic updates + re-fetch on mutation.

---

## 2. Routing Map

| URL | File | Purpose |
|-----|------|---------|
| `/` | `app/page.tsx` | Dashboard — stats, activity, quick actions |
| `/projects` | `app/projects/page.tsx` | Project CRUD + full child management panel |
| `/agents` | `app/agents/page.tsx` | Agent list + config detail panel |
| `/skills` | `app/skills/page.tsx` | Skill marketplace |
| `/hooks` | `app/hooks/page.tsx` | Automation hook manager |
| `/knowledge` | `app/knowledge/page.tsx` | Wiki — two-panel markdown reader |
| `/tasks` | `app/tasks/page.tsx` | Kanban board + real execution + SSE logs |
| `/settings` | `app/settings/page.tsx` | API keys — persisted to SQLite settings table |
| `/api/*` | `app/api/*/route.ts` | REST endpoints reading from SQLite |
| `/api/tasks/[id]/run` | Dynamic | POST → start real task execution |
| `/api/tasks/[id]/stream` | Dynamic | GET SSE → live log stream |

---

## 3. Component Tree

```
RootLayout (layout.tsx)
├── <Sidebar />            fixed left, 240px
│     ├── Logo + brand
│     ├── Nav links (active = accent highlight)
│     └── System status widget (agent/hook counts)
├── <Header />             sticky top, 56px
│     ├── Page title (derives from pathname)
│     ├── Date display
│     ├── Search input (⌘K placeholder)
│     └── Notifications + avatar
└── <main>                 ml-60, flex-1
      └── [Page Component]
```

---

## 4. Data Model & Relationships

```
Project (1)
  ├── has many → Agent    (agents[]: string[])
  ├── has many → Skill    (skills[]: string[])
  ├── has many → Hook     (hooks[]: string[])
  ├── has many → Task     (tasks[]: string[])
  └── has many → KnowledgeEntry (projectId FK)

Agent (1)
  ├── belongs to → Project (projectId: string | null)
  ├── has many  → Skill   (skills[]: string[])
  └── has many  → Task    (agentId FK)

Hook (1)
  ├── belongs to → Project (projectId: string | null)
  └── belongs to → Agent  (agentId: string | null)

Task (1)
  ├── belongs to → Project (projectId: string | null)
  └── belongs to → Agent  (agentId: string | null)
```

All foreign keys are string IDs. No enforced referential integrity at this stage.

---

## 5. State Management Decision

**Current:** Local `useState` per page, seeded from API (`fetch('/api/entity')` on mount). Mutations POST to API and re-fetch or optimistic-update.

**Why not Redux/Zustand?** Unnecessary complexity for a single-user local-first app. Each page is self-contained.

**When to add shared state:**
- When two pages need to react to the same mutation (e.g., creating an agent on Projects page shows it on Dashboard)
- When adding real-time WebSocket updates

**Recommended path:** Add Zustand stores per entity domain, initialized from API responses.

---

## 6. Styling System

Tailwind custom tokens (defined in `tailwind.config.ts` + mirrored in `globals.css`):

| Token | Value | Use |
|-------|-------|-----|
| `surface-0` | `#0a0a0f` | Page background |
| `surface-1` | `#12121a` | Cards, panels |
| `surface-2` | `#1a1a25` | Input backgrounds, list items |
| `surface-3` | `#222233` | Borders, dividers |
| `surface-4` | `#2a2a3d` | Hover borders |
| `accent` | `#6366f1` | Primary action, active nav |
| `accent-hover` | `#818cf8` | Links, hover text |
| `success` | `#22c55e` | Active/enabled status |
| `warning` | `#f59e0b` | Draft/pending |
| `danger` | `#ef4444` | Error/delete |
| `info` | `#3b82f6` | Informational |

**Rule:** Never use raw hex in components — always use the token. This makes theming a one-file change.

---

## 7. API Route Contracts

```
GET  /api/<entity>           → array of all items from SQLite
POST /api/<entity>           → validates body, upserts to SQLite, returns item (201)
GET  /api/settings           → all key/value pairs from settings table
POST /api/settings           → bulk-upsert key/value pairs to settings table
POST /api/tasks/[id]/run     → { runId } — fires execution async, returns immediately
GET  /api/tasks/[id]/stream  → SSE: { lines[], status } delta-streamed until done/error
```

Input validation is intentionally minimal. Expand with Zod when needed.

---

## 8. Persistence Layer

**SQLite via `better-sqlite3`** — single file at `data/commander.db` (WAL mode).

Schema (3 tables):
```sql
entities   (type TEXT, id TEXT, data TEXT json-blob, updated_at INTEGER)  -- all entities
task_runs  (id INT, task_id TEXT, status TEXT, log TEXT json-array, ...)  -- immutable run records
settings   (key TEXT, value TEXT, updated_at INTEGER)                     -- API keys + config
```

Pattern borrowed from **claude-mem**:
- Every entity is a JSON blob — no schema migration needed when adding fields
- `task_runs` are append-only observation records, never mutated (log lines only appended)
- Settings stored in DB so API keys survive restarts without `.env` files

**`instrumentation.ts`** seeds the DB from `store.ts` on first run (when `entities` is empty), then registers cron jobs for all tasks with `runMode: 'scheduled'`.

**webpack note:** `db.ts` uses top-level `import` of `better-sqlite3`, `fs`, `path`. These are Node.js-only. All `import()` calls that reach `db.ts` from `instrumentation.ts` use `/* webpackIgnore: true */` so the edge-server webpack compilation never traces into them.

---

## 9. Task Execution Engine

Flow: `POST /api/tasks/[id]/run` → `executor.ts:executeTask()` → `runId` returned → UI subscribes to SSE.

```
executeTask(taskId)
  ├─ createTaskRun(taskId)          → new row in task_runs (status=running)
  ├─ upsertEntity(task, {status:'in-progress'})  → task visible as running
  └─ runTask(runId, task) async fire-and-forget
       ├─ if apiKeyAnthropic set:
       │    Anthropic SDK streaming call → appendRunLog() per chunk
       └─ else:
            simulate() → timed appendRunLog() steps (no key needed)

SSE stream (GET /api/tasks/[id]/stream?runId=N)
  polls task_runs row every 300 ms
  → sends only new log lines (delta)
  → sends { done: true } when status = done | error
```

**No key required** — simulation runs realistic fake steps so the UI works out of the box.
**API key stored in settings table** via Settings page — never in `.env` or source code.

---

## 10. Decision Log

| Date | Decision | Reason |
|------|----------|--------|
| Initial | Next.js App Router over Pages Router | Future-proof, layouts built-in, RSC ready |
| Initial | No external icon library | Zero bundle cost, unicode symbols are sufficient |
| Initial | Inline markdown renderer | Avoids remark/rehype/unified bundle (~40 kB) |
| Initial | REST over tRPC/GraphQL | Simplest API surface; easy to test with curl |
| Initial | Seed data in TypeScript | Type-safe, no JSON parsing, tree-shakeable |
| 2026-04 | `better-sqlite3` over Drizzle/Prisma | Zero config, single file, WAL mode, sync API suits SSR |
| 2026-04 | JSON blobs in `entities` table | No schema migrations when adding fields to types |
| 2026-04 | `task_runs` append-only | Mirrors claude-mem observation pattern; safe for concurrent reads |
| 2026-04 | Settings in DB, not `.env` | UI-configurable, survives restarts, no secrets in source |
| 2026-04 | `/* webpackIgnore: true */` on dynamic imports | Prevents edge-server webpack from tracing into Node.js-only modules |
| 2026-04 | SSE over WebSocket for log streaming | Simpler (HTTP), no upgrade needed, unidirectional fits the use case |
| 2026-04 | `instrumentation.ts` for cron | Server-side singleton, runs before first request, no separate process |
