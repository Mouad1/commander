/**
 * SQLite persistence layer — inspired by claude-mem's observation/SQLite pattern.
 * All entities stored as JSON blobs keyed by (type, id).
 * Task runs are immutable observation records, append-only log lines.
 *
 * This module is Node.js-only. It is always imported via dynamic import()
 * with /* webpackIgnore: true * / in instrumentation.ts so the edge-server
 * webpack compilation never traces into it.
 */
import Database from 'better-sqlite3'
import path from 'path'
import fs from 'fs'

const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data')
const DB_PATH  = path.join(DATA_DIR, 'commander.db')

let _db: Database.Database | null = null

export function getDb(): Database.Database {
  if (!_db) {
    fs.mkdirSync(DATA_DIR, { recursive: true })
    _db = new Database(DB_PATH)
    _db.pragma('journal_mode = WAL')
    _db.pragma('foreign_keys = ON')
    initSchema(_db)
    // Lazy-init seed + cron on first DB access. Done here (rather than via the
    // Next.js instrumentation hook) because Next does not reliably bundle the
    // dynamic imports inside that hook for production builds.
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('./init').ensureInit()
    } catch (err) {
      console.error('[Commander] init failed:', err)
    }
  }
  return _db
}



function initSchema(db: Database.Database) {
  db.exec(`
    -- Generic entity store: projects, agents, skills, hooks, tasks, knowledge
    CREATE TABLE IF NOT EXISTS entities (
      type       TEXT NOT NULL,
      id         TEXT NOT NULL,
      data       TEXT NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
      PRIMARY KEY (type, id)
    );

    -- Task runs: one row per execution (like claude-mem observations)
    -- Each run has an append-only JSON log array
    CREATE TABLE IF NOT EXISTS task_runs (
      id          INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id     TEXT    NOT NULL,
      started_at  INTEGER NOT NULL DEFAULT (unixepoch()),
      finished_at INTEGER,
      status      TEXT    NOT NULL DEFAULT 'running',
      log         TEXT    NOT NULL DEFAULT '[]',
      output      TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_runs_task ON task_runs(task_id);

    -- Settings: API keys, configuration
    CREATE TABLE IF NOT EXISTS settings (
      key        TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at INTEGER NOT NULL DEFAULT (unixepoch())
    );

    -- ─── Orchestration tables ──────────────────────────────────────────────
    -- One workflow run = one execution of a team on a task
    CREATE TABLE IF NOT EXISTS workflow_runs (
      id             INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id        TEXT    NOT NULL,
      team_id        TEXT,
      project_id     TEXT,
      status         TEXT    NOT NULL DEFAULT 'running',
      current_step   INTEGER NOT NULL DEFAULT 0,
      iteration      INTEGER NOT NULL DEFAULT 1,
      started_at     INTEGER NOT NULL DEFAULT (unixepoch()),
      finished_at    INTEGER,
      scratchpad     TEXT    NOT NULL DEFAULT '',
      context_bundle TEXT    NOT NULL DEFAULT ''
    );
    CREATE INDEX IF NOT EXISTS idx_wfruns_task ON workflow_runs(task_id);

    -- Inter-agent and human messages within a workflow run (chat thread)
    CREATE TABLE IF NOT EXISTS messages (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_run_id INTEGER NOT NULL,
      role            TEXT    NOT NULL,
      agent_id        TEXT,
      agent_role      TEXT,
      content         TEXT    NOT NULL,
      created_at      INTEGER NOT NULL DEFAULT (unixepoch())
    );
    CREATE INDEX IF NOT EXISTS idx_messages_run ON messages(workflow_run_id);

    -- Pending suggestions awaiting human approval
    CREATE TABLE IF NOT EXISTS suggestions (
      id              INTEGER PRIMARY KEY AUTOINCREMENT,
      workflow_run_id INTEGER NOT NULL,
      step_index      INTEGER NOT NULL,
      agent_id        TEXT    NOT NULL,
      agent_role      TEXT    NOT NULL,
      title           TEXT    NOT NULL,
      content         TEXT    NOT NULL,
      status          TEXT    NOT NULL DEFAULT 'pending',
      feedback        TEXT,
      created_at      INTEGER NOT NULL DEFAULT (unixepoch()),
      resolved_at     INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_suggestions_run ON suggestions(workflow_run_id);
  `)
}

// ── Entity CRUD ────────────────────────────────────────────────────────────────

export function getAllEntities<T>(type: string): T[] {
  const db = getDb()
  const rows = db.prepare(
    'SELECT data FROM entities WHERE type = ? ORDER BY updated_at DESC'
  ).all(type) as { data: string }[]
  return rows.map(r => JSON.parse(r.data) as T)
}

export function getEntity<T>(type: string, id: string): T | null {
  const db = getDb()
  const row = db.prepare(
    'SELECT data FROM entities WHERE type = ? AND id = ?'
  ).get(type, id) as { data: string } | undefined
  return row ? JSON.parse(row.data) as T : null
}

export function upsertEntity(type: string, id: string, data: object): void {
  const db = getDb()
  db.prepare(`
    INSERT INTO entities (type, id, data, updated_at)
    VALUES (?, ?, ?, unixepoch())
    ON CONFLICT(type, id) DO UPDATE
      SET data = excluded.data, updated_at = excluded.updated_at
  `).run(type, id, JSON.stringify(data))
}

export function deleteEntity(type: string, id: string): void {
  const db = getDb()
  db.prepare('DELETE FROM entities WHERE type = ? AND id = ?').run(type, id)
}

export function countEntities(type: string): number {
  const db = getDb()
  const row = db.prepare(
    'SELECT COUNT(*) as n FROM entities WHERE type = ?'
  ).get(type) as { n: number }
  return row.n
}

// ── Task runs (observation pattern from claude-mem) ───────────────────────────

export interface TaskRun {
  id: number
  task_id: string
  started_at: number
  finished_at: number | null
  status: 'running' | 'done' | 'error'
  log: string[]
  output: string | null
}

export function createTaskRun(taskId: string): number {
  const db = getDb()
  const result = db.prepare(
    "INSERT INTO task_runs (task_id, started_at, status, log) VALUES (?, unixepoch(), 'running', '[]')"
  ).run(taskId)
  return result.lastInsertRowid as number
}

export function appendRunLog(runId: number, line: string): void {
  const db = getDb()
  const row = db.prepare('SELECT log FROM task_runs WHERE id = ?').get(runId) as { log: string } | undefined
  const log: string[] = JSON.parse(row?.log ?? '[]')
  log.push(line)
  db.prepare('UPDATE task_runs SET log = ? WHERE id = ?').run(JSON.stringify(log), runId)
}

export function finishTaskRun(runId: number, status: 'done' | 'error', output?: string): void {
  const db = getDb()
  db.prepare(
    'UPDATE task_runs SET status = ?, finished_at = unixepoch(), output = ? WHERE id = ?'
  ).run(status, output ?? null, runId)
}

export function getTaskRun(runId: number): TaskRun | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM task_runs WHERE id = ?').get(runId) as
    (Omit<TaskRun, 'log'> & { log: string }) | undefined
  if (!row) return null
  return { ...row, log: JSON.parse(row.log) }
}

export function getLatestTaskRun(taskId: string): TaskRun | null {
  const db = getDb()
  const row = db.prepare(
    'SELECT * FROM task_runs WHERE task_id = ? ORDER BY started_at DESC LIMIT 1'
  ).get(taskId) as (Omit<TaskRun, 'log'> & { log: string }) | undefined
  if (!row) return null
  return { ...row, log: JSON.parse(row.log) }
}

// ── Settings ───────────────────────────────────────────────────────────────────

export function getSetting(key: string): string | null {
  const db = getDb()
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    { value: string } | undefined
  return row?.value ?? null
}

export function setSetting(key: string, value: string): void {
  const db = getDb()
  db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, unixepoch())
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).run(key, value)
}

export function getAllSettings(): Record<string, string> {
  const db = getDb()
  const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[]
  return Object.fromEntries(rows.map(r => [r.key, r.value]))
}

export function setAllSettings(record: Record<string, string>): void {
  const db = getDb()
  const stmt = db.prepare(`
    INSERT INTO settings (key, value, updated_at) VALUES (?, ?, unixepoch())
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `)
  const tx = db.transaction((entries: [string, string][]) => {
    for (const [k, v] of entries) stmt.run(k, v)
  })
  tx(Object.entries(record))
}

// ── Workflow runs (orchestration) ─────────────────────────────────────────────

import type { WorkflowRun, WorkflowStatus, Message, MessageRole, AgentRole, Suggestion, SuggestionStatus } from './types'

type WfRow = {
  id: number; task_id: string; team_id: string | null; project_id: string | null;
  status: string; current_step: number; iteration: number;
  started_at: number; finished_at: number | null;
  scratchpad: string; context_bundle: string;
}

const rowToRun = (r: WfRow): WorkflowRun => ({
  id: r.id, taskId: r.task_id, teamId: r.team_id, projectId: r.project_id,
  status: r.status as WorkflowStatus, currentStep: r.current_step, iteration: r.iteration,
  startedAt: r.started_at, finishedAt: r.finished_at,
  scratchpad: r.scratchpad, contextBundle: r.context_bundle,
})

export function createWorkflowRun(input: {
  taskId: string; teamId: string | null; projectId: string | null; contextBundle: string;
}): number {
  const db = getDb()
  const r = db.prepare(`
    INSERT INTO workflow_runs (task_id, team_id, project_id, status, context_bundle)
    VALUES (?, ?, ?, 'running', ?)
  `).run(input.taskId, input.teamId, input.projectId, input.contextBundle)
  return r.lastInsertRowid as number
}

export function getWorkflowRun(id: number): WorkflowRun | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM workflow_runs WHERE id = ?').get(id) as WfRow | undefined
  return row ? rowToRun(row) : null
}

export function listWorkflowRunsForTask(taskId: string): WorkflowRun[] {
  const db = getDb()
  const rows = db.prepare(
    'SELECT * FROM workflow_runs WHERE task_id = ? ORDER BY started_at DESC'
  ).all(taskId) as WfRow[]
  return rows.map(rowToRun)
}

export function listWorkflowRunsForProject(projectId: string): WorkflowRun[] {
  const db = getDb()
  const rows = db.prepare(
    'SELECT * FROM workflow_runs WHERE project_id = ? ORDER BY started_at DESC LIMIT 50'
  ).all(projectId) as WfRow[]
  return rows.map(rowToRun)
}

export function updateWorkflowRun(id: number, patch: Partial<{
  status: WorkflowStatus; currentStep: number; iteration: number;
  scratchpad: string; finished: boolean;
}>): void {
  const db = getDb()
  const fields: string[] = []
  const values: any[] = []
  if (patch.status        !== undefined) { fields.push('status = ?');       values.push(patch.status) }
  if (patch.currentStep   !== undefined) { fields.push('current_step = ?'); values.push(patch.currentStep) }
  if (patch.iteration     !== undefined) { fields.push('iteration = ?');    values.push(patch.iteration) }
  if (patch.scratchpad    !== undefined) { fields.push('scratchpad = ?');   values.push(patch.scratchpad) }
  if (patch.finished)                    { fields.push('finished_at = unixepoch()') }
  if (!fields.length) return
  values.push(id)
  db.prepare(`UPDATE workflow_runs SET ${fields.join(', ')} WHERE id = ?`).run(...values)
}

// ── Messages ──────────────────────────────────────────────────────────────────

type MsgRow = { id: number; workflow_run_id: number; role: string; agent_id: string | null;
  agent_role: string | null; content: string; created_at: number }

const rowToMsg = (r: MsgRow): Message => ({
  id: r.id, workflowRunId: r.workflow_run_id, role: r.role as MessageRole,
  agentId: r.agent_id, agentRole: r.agent_role as AgentRole | null,
  content: r.content, createdAt: r.created_at,
})

export function appendMessage(input: {
  workflowRunId: number; role: MessageRole;
  agentId?: string | null; agentRole?: AgentRole | null; content: string;
}): number {
  const db = getDb()
  const r = db.prepare(`
    INSERT INTO messages (workflow_run_id, role, agent_id, agent_role, content)
    VALUES (?, ?, ?, ?, ?)
  `).run(input.workflowRunId, input.role, input.agentId ?? null, input.agentRole ?? null, input.content)
  return r.lastInsertRowid as number
}

export function listMessages(workflowRunId: number, sinceId = 0): Message[] {
  const db = getDb()
  const rows = db.prepare(
    'SELECT * FROM messages WHERE workflow_run_id = ? AND id > ? ORDER BY id ASC'
  ).all(workflowRunId, sinceId) as MsgRow[]
  return rows.map(rowToMsg)
}

// ── Suggestions ───────────────────────────────────────────────────────────────

type SugRow = { id: number; workflow_run_id: number; step_index: number;
  agent_id: string; agent_role: string; title: string; content: string;
  status: string; feedback: string | null; created_at: number; resolved_at: number | null }

const rowToSug = (r: SugRow): Suggestion => ({
  id: r.id, workflowRunId: r.workflow_run_id, stepIndex: r.step_index,
  agentId: r.agent_id, agentRole: r.agent_role as AgentRole,
  title: r.title, content: r.content,
  status: r.status as SuggestionStatus, feedback: r.feedback,
  createdAt: r.created_at, resolvedAt: r.resolved_at,
})

export function createSuggestion(input: {
  workflowRunId: number; stepIndex: number; agentId: string; agentRole: AgentRole;
  title: string; content: string;
}): number {
  const db = getDb()
  const r = db.prepare(`
    INSERT INTO suggestions (workflow_run_id, step_index, agent_id, agent_role, title, content)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(input.workflowRunId, input.stepIndex, input.agentId, input.agentRole, input.title, input.content)
  return r.lastInsertRowid as number
}

export function getSuggestion(id: number): Suggestion | null {
  const db = getDb()
  const row = db.prepare('SELECT * FROM suggestions WHERE id = ?').get(id) as SugRow | undefined
  return row ? rowToSug(row) : null
}

export function listSuggestions(workflowRunId: number): Suggestion[] {
  const db = getDb()
  const rows = db.prepare(
    'SELECT * FROM suggestions WHERE workflow_run_id = ? ORDER BY id ASC'
  ).all(workflowRunId) as SugRow[]
  return rows.map(rowToSug)
}

export function listPendingSuggestionsForProject(projectId: string): Suggestion[] {
  const db = getDb()
  const rows = db.prepare(`
    SELECT s.* FROM suggestions s
    JOIN workflow_runs w ON w.id = s.workflow_run_id
    WHERE s.status = 'pending' AND w.project_id = ?
    ORDER BY s.created_at DESC
  `).all(projectId) as SugRow[]
  return rows.map(rowToSug)
}

export function resolveSuggestion(id: number, status: SuggestionStatus, feedback?: string): void {
  const db = getDb()
  db.prepare(`
    UPDATE suggestions SET status = ?, feedback = ?, resolved_at = unixepoch() WHERE id = ?
  `).run(status, feedback ?? null, id)
}
