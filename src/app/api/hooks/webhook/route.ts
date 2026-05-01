import { NextResponse } from 'next/server'
import { getAllEntities } from '@/lib/db'
import { executeTask } from '@/lib/executor'
import type { Hook, Task } from '@/lib/types'

// POST /api/hooks/webhook
// Generic inbound webhook receiver. Any external service (GitHub, n8n, etc.)
// can POST here. All enabled `webhook`-type hooks are fired.
//
// Optionally include `X-Hook-Id` header to target a specific hook.
export async function POST(request: Request) {
  let payload: Record<string, unknown> = {}
  try {
    payload = await request.json()
  } catch {
    // Payload may be empty or non-JSON — that is fine
  }

  const targetHookId = request.headers.get('x-hook-id') ?? undefined

  const hooks = getAllEntities<Hook>('hooks').filter(h => {
    if (!h.enabled || h.type !== 'webhook') return false
    if (targetHookId && h.id !== targetHookId) return false
    return true
  })

  const results: Array<{ hookId: string; name: string; status: string; runId?: number; error?: string }> = []

  for (const hook of hooks) {
    try {
      const taskId = resolveTaskId(hook, payload)
      if (taskId) {
        const runId = await executeTask(taskId)
        results.push({ hookId: hook.id, name: hook.name, status: 'triggered', runId })
      } else {
        results.push({ hookId: hook.id, name: hook.name, status: 'acknowledged' })
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      results.push({ hookId: hook.id, name: hook.name, status: 'error', error: msg })
    }
  }

  return NextResponse.json({ fired: hooks.length, results })
}

function resolveTaskId(hook: Hook, payload: Record<string, unknown>): string | null {
  if (payload?.taskId && typeof payload.taskId === 'string') {
    return payload.taskId
  }
  if (hook.action?.startsWith('task-')) return hook.action
  if (hook.agentId) {
    const tasks = getAllEntities<Task>('tasks')
    const t = tasks.find(t => t.agentId === hook.agentId && t.status !== 'done')
    return t?.id ?? null
  }
  return null
}
