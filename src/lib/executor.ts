/**
 * Task execution engine.
 * Inspired by claude-mem's worker pattern:
 * - Each run is an isolated observation record (createTaskRun)
 * - Log lines appended incrementally (appendRunLog) — readable by SSE stream
 * - Calls Anthropic API when key is configured, falls back to simulation
 */
import {
  getEntity,
  upsertEntity,
  createTaskRun,
  appendRunLog,
  finishTaskRun,
  getSetting,
} from './db'
import type { Task, Agent } from './types'

/**
 * Trigger a task execution asynchronously.
 * Returns the runId immediately — caller can subscribe to the SSE stream.
 */
export async function executeTask(taskId: string): Promise<number> {
  const task = getEntity<Task>('tasks', taskId)
  if (!task) throw new Error(`Task ${taskId} not found`)

  const runId = createTaskRun(taskId)

  // Mark task in-progress
  upsertEntity('tasks', taskId, {
    ...task,
    status: 'in-progress',
    lastRunAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  })

  // Fire and forget — SSE stream reads progress from DB
  runTask(runId, task).catch(err => {
    appendRunLog(runId, `[ERROR] ${err.message}`)
    finishTaskRun(runId, 'error')
    // Flip task to blocked on unhandled error
    const t = getEntity<Task>('tasks', taskId)
    if (t) upsertEntity('tasks', taskId, { ...t, status: 'blocked', updatedAt: new Date().toISOString() })
  })

  return runId
}

// ── Core runner ────────────────────────────────────────────────────────────────

async function runTask(runId: number, task: Task): Promise<void> {
  const ts = () => new Date().toLocaleTimeString('en-US', { hour12: false })
  const log = (msg: string) => appendRunLog(runId, `[${ts()}] ${msg}`)

  log(`Task started: "${task.title}"`)
  log(`Priority: ${task.priority} | Mode: ${task.runMode}`)
  if (task.description) log(`Description: ${task.description}`)

  // Resolve agent if assigned
  let agent: Agent | null = null
  if (task.agentId) {
    agent = getEntity<Agent>('agents', task.agentId)
    if (agent) log(`Agent: ${agent.name} (${agent.model} / ${agent.provider})`)
  }

  const apiKey = getSetting('apiKeyAnthropic')
  const model  = getSetting('defaultModel') || 'claude-haiku-4-5'

  if (!apiKey) {
    await simulateRun(runId, task, log)
    return
  }

  // ── Real Anthropic execution ────────────────────────────────────────────────
  try {
    const Anthropic = (await import('@anthropic-ai/sdk')).default
    const client = new Anthropic({ apiKey })

    log(`Calling ${model}...`)

    const systemPrompt =
      `You are Commander, an AI operations agent executing a task in a project dashboard. ` +
      `Be concise. Report what you would do step by step, then give a clear result summary. ` +
      `Use plain text — no markdown headers.`

    const userMsg = [
      `Task: ${task.title}`,
      task.description ? `Details: ${task.description}` : '',
      `Priority: ${task.priority}`,
      agent ? `Assigned agent: ${agent.name} (${agent.model})` : '',
    ].filter(Boolean).join('\n')

    const stream = client.messages.stream({
      model,
      max_tokens: 1024,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMsg }],
    })

    let buffer = ''
    for await (const chunk of stream) {
      if (
        chunk.type === 'content_block_delta' &&
        chunk.delta.type === 'text_delta'
      ) {
        buffer += chunk.delta.text
        // Flush complete lines so SSE delivers them progressively
        const lines = buffer.split('\n')
        buffer = lines.pop() ?? ''
        for (const line of lines) {
          if (line.trim()) log(line.trim())
        }
      }
    }
    if (buffer.trim()) log(buffer.trim())

    const finalMsg = await stream.finalMessage()
    log(`Done. Tokens used: ${finalMsg.usage.input_tokens}in / ${finalMsg.usage.output_tokens}out`)

    markTaskDone(task.id)
    finishTaskRun(runId, 'done')
  } catch (err: any) {
    log(`API error: ${err.message}`)
    finishTaskRun(runId, 'error')
    const t = getEntity<Task>('tasks', task.id)
    if (t) upsertEntity('tasks', task.id, { ...t, status: 'blocked', updatedAt: new Date().toISOString() })
  }
}

// ── Simulation mode (no API key) ───────────────────────────────────────────────

async function simulateRun(
  runId: number,
  task: Task,
  log: (msg: string) => void
): Promise<void> {
  log('No API key configured — running in simulation mode')
  log('Add your Anthropic key in Settings → AI Provider to enable real execution.')
  await sleep(400)
  log('Analyzing task requirements...')
  await sleep(600)
  log(`Executing: ${task.description || task.title}`)
  await sleep(500)
  const steps = [
    'Step 1: Load project context',
    'Step 2: Identify relevant agents and skills',
    'Step 3: Execute task logic',
    'Step 4: Validate results',
  ]
  for (const step of steps) {
    await sleep(300)
    log(step)
  }
  await sleep(400)
  log('Simulation complete. All steps passed.')

  markTaskDone(task.id)
  finishTaskRun(runId, 'done', 'Simulated execution complete')
}

// ── Helpers ────────────────────────────────────────────────────────────────────

function markTaskDone(taskId: string) {
  const t = getEntity<Task>('tasks', taskId)
  if (t) {
    upsertEntity('tasks', taskId, {
      ...t,
      status: 'done',
      updatedAt: new Date().toISOString(),
    })
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
