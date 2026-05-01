// src/instrumentation.ts
// Next.js server-side bootstrap (runs once per server start, Node runtime only).
// Registers scheduled hook crons after DB is ready.

export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return

  // Trigger DB initialization (runs seeding if first start)
  const { getDb } = await import('./lib/db')
  getDb()

  // Schedule hooks
  await startScheduler()
}

async function startScheduler() {
  let cron: typeof import('node-cron')
  try {
    cron = await import('node-cron')
  } catch {
    // node-cron not installed — skip scheduling
    return
  }

  const { getAllEntities } = await import('./lib/db')
  const { executeTask }    = await import('./lib/executor')

  // Re-read hooks from DB and refresh schedule every 5 minutes so changes made
  // via the UI take effect without a restart.
  function scheduleHooks() {
    type Hook = import('./lib/types').Hook
    type Task = import('./lib/types').Task

    const hooks = getAllEntities<Hook>('hooks').filter(
      h => h.enabled && h.type === 'scheduled' && h.trigger
    )

    for (const hook of hooks) {
      if (!cron.validate(hook.trigger)) {
        console.warn(`[scheduler] invalid cron expression for hook ${hook.id}: "${hook.trigger}"`)
        continue
      }

      cron.schedule(hook.trigger, async () => {
        try {
          // Determine which task to run
          let taskId: string | null = null
          if (hook.action?.startsWith('task-')) {
            taskId = hook.action
          } else if (hook.agentId) {
            const tasks = getAllEntities<Task>('tasks')
            const t = tasks.find(t => t.agentId === hook.agentId && t.status !== 'done')
            taskId = t?.id ?? null
          }

          if (taskId) {
            console.log(`[scheduler] firing hook ${hook.id} → task ${taskId}`)
            await executeTask(taskId)
          } else {
            console.log(`[scheduler] hook ${hook.id} fired — no task resolved, action: ${hook.action}`)
          }
        } catch (err) {
          console.error(`[scheduler] hook ${hook.id} error:`, err)
        }
      })
    }
  }

  scheduleHooks()
  // Refresh schedule every 5 minutes
  cron.schedule('*/5 * * * *', () => scheduleHooks())
}
