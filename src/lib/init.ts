/**
 * Lazy initialization: seeds default data and registers cron jobs.
 * Called once from getDb() on first access. Idempotent.
 */
import {
  seedProjects, seedAgents, seedSkills,
  seedHooks, seedTasks, seedKnowledge, seedTeams,
} from './store'
import { countEntities, upsertEntity, getAllEntities } from './db'
import { executeTask } from './executor'
// eslint-disable-next-line @typescript-eslint/no-require-imports
const nodeCron = require('node-cron') as typeof import('node-cron')

let _initDone = false

export function ensureInit() {
  if (_initDone) return
  _initDone = true

  if (countEntities('projects') === 0) {
    console.log('[Commander] First run — seeding database from store.ts...')
    for (const p of seedProjects)  upsertEntity('projects',  p.id, p)
    for (const a of seedAgents)    upsertEntity('agents',    a.id, a)
    for (const s of seedSkills)    upsertEntity('skills',    s.id, s)
    for (const h of seedHooks)     upsertEntity('hooks',     h.id, h)
    for (const t of seedTasks)     upsertEntity('tasks',     t.id, t)
    for (const k of seedKnowledge) upsertEntity('knowledge', k.id, k)
    for (const tm of seedTeams)    upsertEntity('teams',     tm.id, tm)
    console.log('[Commander] Database seeded.')
  }
  if (countEntities('teams') === 0) {
    for (const tm of seedTeams) upsertEntity('teams', tm.id, tm)
    console.log('[Commander] Seeded default teams.')
  }

  type ScheduledTask = { id: string; title: string; runMode: string; cronExpression: string | null }
  const tasks = getAllEntities<ScheduledTask>('tasks')
  const scheduled = tasks.filter(t => t.runMode === 'scheduled' && t.cronExpression)
  for (const task of scheduled) {
    const expr = task.cronExpression!
    if (!nodeCron.validate(expr)) {
      console.warn(`[Commander] Invalid cron expression for "${task.title}": ${expr}`)
      continue
    }
    nodeCron.schedule(expr, async () => {
      console.log(`[Commander] Cron trigger: "${task.title}" (${task.id})`)
      try { await executeTask(task.id) }
      catch (err) { console.error(`[Commander] Cron execution failed for ${task.id}:`, err) }
    })
    console.log(`[Commander] Scheduled "${task.title}" @ ${expr}`)
  }
  console.log(`[Commander] Ready — ${scheduled.length} cron job(s) registered.`)
}
