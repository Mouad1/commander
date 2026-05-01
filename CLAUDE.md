# CLAUDE.md — Commander Project Brain

This file is the authoritative context for any AI agent (Claude, Codex, Copilot, etc.) working on the Commander codebase. Read this before touching any file.

---

## What Is Commander?

Commander is a **local-first AI operations dashboard** built with Next.js 14 (App Router). It is the single control center for:

- **Projects** — the top-level containers that group everything else
- **Agents** — AI agents (Claude, GPT-4, Gemini, local models) with their config and skills
- **Skills** — reusable agent capabilities installed from the ecosystem (Graphify, n8n, etc.)
- **Hooks** — event-driven automation rules (pre-tool, post-commit, scheduled, webhooks)
- **Knowledge Base** — a persistent LLM-maintained wiki with markdown entries and cross-links
- **Tasks** — actionable to-dos scoped to projects, agents, or global

The design philosophy is borrowed from:
- **Karpathy's LLM Wiki** pattern — incremental knowledge compilation, not re-derivation
- **Graphify** — knowledge graph over codebase; 71x token savings via pre-built graph
- **VoltAgent skill ecosystem** — 1100+ skills, composable and scoped
- **Audit Context Builder** — first-principles, line-by-line context for security work

---

## Stack

| Layer | Choice | Why |
|-------|--------|-----|
| Framework | Next.js 14 App Router | SSR + client components, file-based routing |
| Language | TypeScript strict | Safety + IDE support |
| Styling | Tailwind CSS v3 | Utility-first, dark-theme tokens |
| State | React `useState` + `fetch` | Local UI state; server is source of truth |
| Persistence | `better-sqlite3` (WAL mode) | Zero-dep, file-based, instant setup |
| AI Execution | `@anthropic-ai/sdk` (streaming) | Real Claude API calls; simulated fallback if no key |
| Scheduler | `node-cron` via `instrumentation.ts` | Server-side cron for scheduled tasks |
| Icons | Unicode symbols | Zero bundle cost, consistent look |

> **Inspired by [claude-mem](https://github.com/thedotmack/claude-mem):**
> - SQLite as the single persistent store (entities + task runs + settings)
> - Task runs as immutable append-only observation records
> - Cron worker registered in the instrumentation hook

---

## Directory Map

```
data/
└── commander.db            # SQLite database (WAL mode, auto-created on first run)
src/
├── instrumentation.ts      # Server init: DB seed + node-cron registration
├── app/
│   ├── layout.tsx          # Root layout: Sidebar + Header wrapper
│   ├── page.tsx            # Dashboard — stats, activity, quick actions
│   ├── globals.css         # CSS variables, prose styles, animations
│   ├── agents/page.tsx     # Agent list + detail panel
│   ├── hooks/page.tsx      # Hook list with toggle + type legend
│   ├── knowledge/page.tsx  # Two-panel wiki reader/creator
│   ├── projects/page.tsx   # Project grid with linked resources
│   ├── settings/page.tsx   # Provider keys + DB-persisted config
│   ├── skills/page.tsx     # Skill marketplace with install toggle
│   ├── tasks/page.tsx      # Task board — real run trigger + SSE live logs
│   └── api/
│       ├── agents/route.ts         # GET all, POST create (reads DB)
│       ├── hooks/route.ts
│       ├── knowledge/route.ts
│       ├── projects/route.ts
│       ├── settings/route.ts       # GET + POST → persisted to settings table
│       ├── skills/route.ts
│       ├── tasks/route.ts          # GET all, POST create
│       └── tasks/[id]/
│           ├── route.ts            # GET single task
│           ├── run/route.ts        # POST → executeTask() → returns runId
│           └── stream/route.ts    # GET SSE stream of live log lines
├── components/
│   └── layout/
│       ├── Header.tsx
│       └── Sidebar.tsx
└── lib/
    ├── db.ts               # SQLite CRUD: entities, task_runs, settings tables
    ├── executor.ts         # Task runner: Anthropic API or simulated fallback
    ├── types.ts            # All TypeScript interfaces (single source of truth)
    └── store.ts            # Seed data — loaded into DB on first run only
```

---

## Data Model (Quick Reference)

```typescript
Project  → { id, name, description, status, color, agents[], skills[], hooks[], tasks[] }
Agent    → { id, name, model, provider, status, skills[], projectId, config{} }
Skill    → { id, name, category, platform[], installCmd, installed, url }
Hook     → { id, name, type, trigger, action, enabled, projectId, agentId }
KnowledgeEntry → { id, title, content(markdown), category, tags[], links[] }
Task     → { id, title, description, status, priority, projectId, agentId, dueDate,
             runMode: 'manual'|'immediate'|'scheduled',
             cronExpression, lastRunAt, nextRunAt, runLog[] }
```

All IDs are string slugs (`proj-1`, `agent-2`, etc.) — safe to replace with UUIDs.

---

## Key Conventions

1. **All pages are `'use client'`** — state is local React. No server actions yet.
2. **Tailwind custom tokens**: `surface-{0-4}` for backgrounds, `accent`, `success`, `warning`, `danger`, `info` for semantic color.
3. **CSS variables** in `globals.css` mirror Tailwind tokens — use CSS vars for non-Tailwind contexts.
4. **`seedXxx` arrays** in `store.ts` are the single source of truth for demo data. Pages initialize `useState` from them.
5. **API routes** (`/api/*`) are REST stubs returning seed data — ready to swap for a real DB (SQLite, Postgres, etc.).
6. **Markdown rendering** in Knowledge page is a hand-rolled inline renderer (no remark/rehype dep) — extend `renderMarkdown()` in `knowledge/page.tsx` if needed.
7. **No absolute imports** except the `@/*` alias (maps to `src/`).

---

## Commands

```bash
npm run dev      # Dev server with hot reload on http://localhost:3737
npm run build    # Production build (runs type-check + lint)
npm start        # Serve the production build (requires build first)
npm run lint     # ESLint check
```

> Port 3000 is reserved — always use **3737**.

## Environment Variables

```bash
DATA_DIR=./data          # Where commander.db lives (default: <cwd>/data)
```

API keys (Anthropic, OpenAI, etc.) are stored in the **settings table** via the Settings page — no `.env` required for runtime keys.

---

## Adding a New Entity

1. Define its interface in `src/lib/types.ts`
2. Add seed data array in `src/lib/store.ts`
3. Create `src/app/<entity>/page.tsx` with `'use client'` + `useState(seedXxx)`
4. Add API route at `src/app/api/<entity>/route.ts`
5. Add nav item to `Sidebar.tsx` `navItems` array
6. Import and display count/status on the Dashboard (`page.tsx`)

---

## Extending the Knowledge Graph (Graphify)

When you run Graphify on this repo (`graphify install && graphify update .`), it outputs:
- `graphify-out/GRAPH_REPORT.md` — god nodes, surprising cross-domain connections
- `graphify-out/graph.json` — machine-queryable persistent graph
- `graphify-out/graph.html` — interactive visualization

Configure the `Graph Auto-Rebuild` hook (already seeded as `hook-1`) to auto-regenerate after every commit.

---

## Planned Upgrades (Backlog)

- [ ] SQLite persistence via Drizzle ORM (swap seed arrays for DB queries)
- [ ] Real-time agent status via WebSockets or SSE
- [ ] MCP server integration panel
- [ ] Graphify visualization embed (iframe `graph.html`)
- [ ] Full-text search across all entities (Fuse.js or Minisearch)
- [ ] Auth layer (NextAuth.js) for multi-user support
- [ ] Export/import all data as JSON
- [ ] CLI companion (`commander-cli`) for hook execution
- [ ] Drag-and-drop task board (dnd-kit)
