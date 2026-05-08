import { NextResponse } from 'next/server'
import { getAllEntities, getEntity } from '@/lib/db'
import { executeTask } from '@/lib/executor'
import type { Hook, Task } from '@/lib/types'

// POST /api/hooks/trigger
// Body: { event: HookType, payload?: Record<string, unknown>, projectId?: string, agentId?: string }
//
// Finds all enabled hooks whose `type` matches the event, fires them, and returns a
// summary of what was triggered.
export async function POST(request: Request) {
  let body: {
    event: Hook['type']
    payload?: Record<string, unknown>
    projectId?: string
    agentId?: string
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  if (!body.event) {
    return NextResponse.json({ error: '`event` is required' }, { status: 400 })
  }

  const hooks = getAllEntities<Hook>('hooks').filter(h => {
    if (!h.enabled) return false
    if (h.type !== body.event) return false
    if (body.projectId && h.projectId && h.projectId !== body.projectId) return false
    if (body.agentId  && h.agentId  && h.agentId  !== body.agentId)  return false
    return true
  })

  if (hooks.length === 0) {
    return NextResponse.json({ fired: 0, results: [] })
  }

  const results: Array<{ hookId: string; name: string; status: string; runId?: number; error?: string }> = []

  for (const hook of hooks) {
    try {
      // If the hook's action looks like a task ID, execute that task
      const taskId = resolveTaskId(hook, body.payload)
      if (taskId) {
        const runId = await executeTask(taskId)
        results.push({ hookId: hook.id, name: hook.name, status: 'triggered', runId })
      } else {
        // Action is an arbitrary command string — log it as acknowledged
        // (actual shell execution would be out-of-scope for a web process)
        results.push({ hookId: hook.id, name: hook.name, status: 'acknowledged', runId: undefined })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      results.push({ hookId: hook.id, name: hook.name, status: 'error', error: msg })
    }
  }

  return NextResponse.json({ fired: hooks.length, results })
}

// ── helpers ───────────────────────────────────────────────────────────────────

function resolveTaskId(
  hook: Hook,
  payload?: Record<string, unknown>,
): string | null {
  // Explicit task id in payload takes precedence
  if (payload?.taskId && typeof payload.taskId === 'string') {
    const t = getEntity<Task>('tasks', payload.taskId)
    return t ? t.id : null
  }

  // hook.action may be a task id directly (e.g. "task-1")
  if (hook.action?.startsWith('task-')) {
    const t = getEntity<Task>('tasks', hook.action)
    return t ? t.id : null
  }

  // If agentId is set, find the first task assigned to that agent
  if (hook.agentId) {
    const tasks = getAllEntities<Task>('tasks')
    const t = tasks.find(t => t.agentId === hook.agentId && t.status !== 'done')
    return t ? t.id : null
  }

  return null
}
