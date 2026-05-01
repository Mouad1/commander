/**
 * Task execution engine.
 * Inspired by claude-mem's worker pattern:
 * - Each run is an isolated observation record (createTaskRun)
 * - Log lines appended incrementally (appendRunLog) — readable by SSE stream
 * - Routes to real LLM via provider router (Anthropic/OpenAI/Gemini/Ollama)
 * - Falls back to simulation when no API key is available
 */
import {
  getEntity,
  upsertEntity,
  createTaskRun,
  appendRunLog,
  finishTaskRun,
  getSetting,
  getAllEntities,
} from './db'
import { streamLLM } from './llm'
import type { Task, Agent, Skill } from './types'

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

  // Resolve agent and its installed skills
  let agent: Agent | null = null
  if (task.agentId) {
    agent = getEntity<Agent>('agents', task.agentId)
    if (agent) log(`Agent: ${agent.name} (${agent.model} / ${agent.provider})`)
  }

  // Determine provider + API key
  const { provider, apiKey, model } = resolveProviderConfig(agent)

  if (!apiKey && provider !== 'local') {
    await simulateRun(runId, task, log, agent)
    return
  }

  try {
    log(`Calling ${provider}/${model}…`)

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

    // Collect installed skills for this agent as LLM tools
    const tools = buildSkillTools(agent)
    if (tools.length > 0) {
      log(`Tools available: ${tools.map(t => t.name).join(', ')}`)
    }

    let buffer = ''
    for await (const chunk of streamLLM({
      provider,
      model,
      apiKey,
      system: systemPrompt,
      messages: [{ role: 'user', content: userMsg }],
      maxTokens: parseInt(getSetting('maxTokens') || '1024', 10),
      temperature: parseFloat(getSetting('temperature') || '0.3'),
      tools: tools.length > 0 ? tools : undefined,
    })) {
      buffer += chunk
      // Flush complete lines progressively so SSE shows them live
      const lines = buffer.split('\n')
      buffer = lines.pop() ?? ''
      for (const line of lines) {
        if (line.trim()) log(line.trim())
      }
    }
    if (buffer.trim()) log(buffer.trim())

    log(`Done (${provider}/${model}).`)
    markTaskDone(task.id)
    finishTaskRun(runId, 'done')
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    log(`API error (${provider}): ${msg}`)
    finishTaskRun(runId, 'error')
    const t = getEntity<Task>('tasks', task.id)
    if (t) upsertEntity('tasks', task.id, { ...t, status: 'blocked', updatedAt: new Date().toISOString() })
  }
}

// ── Provider config resolution ────────────────────────────────────────────────

function resolveProviderConfig(agent: Agent | null): {
  provider: 'anthropic' | 'openai' | 'google' | 'local' | 'custom'
  apiKey: string
  model: string
} {
  const defaultModel    = getSetting('defaultModel')    || 'claude-haiku-4-5'
  const defaultProvider = (getSetting('defaultProvider') || 'anthropic') as 'anthropic' | 'openai' | 'google' | 'local'

  const provider = (agent?.provider ?? defaultProvider) as 'anthropic' | 'openai' | 'google' | 'local' | 'custom'
  const model    = agent?.model ?? defaultModel

  let apiKey = ''
  switch (provider) {
    case 'anthropic': apiKey = getSetting('apiKeyAnthropic') || ''; break
    case 'openai':    apiKey = getSetting('apiKeyOpenai')    || ''; break
    case 'google':    apiKey = getSetting('apiKeyGoogle')    || ''; break
    case 'local':     apiKey = ''; break   // Ollama doesn't need a key
    case 'custom':    apiKey = getSetting('apiKeyCustom')   || ''; break
  }

  return { provider, apiKey, model }
}

// ── Skill → LLM tool mapping ──────────────────────────────────────────────────

function buildSkillTools(agent: Agent | null) {
  if (!agent?.skills?.length) return []
  const allSkills = getAllEntities<Skill>('skills')
  return allSkills
    .filter(s => s.installed && agent.skills.includes(s.id))
    .map(s => ({
      name: s.name.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
      description: s.description || s.name,
      parameters: {
        type: 'object' as const,
        properties: {
          input: { type: 'string', description: 'Input for the skill' },
        },
        required: ['input'],
      },
    }))
}

// ── Simulation mode ────────────────────────────────────────────────────────────

async function simulateRun(
  runId: number,
  task: Task,
  log: (msg: string) => void,
  agent: Agent | null,
): Promise<void> {
  const provider = agent?.provider ?? 'anthropic'
  log(`No API key for provider "${provider}" — running in simulation mode.`)
  log('Configure your key in Settings → AI Provider to enable real execution.')
  await sleep(400)
  log('Analyzing task requirements...')
  await sleep(600)
  log(`Executing: ${task.description || task.title}`)
  await sleep(500)
  for (const step of [
    'Step 1: Load project context',
    'Step 2: Identify relevant agents and skills',
    'Step 3: Execute task logic',
    'Step 4: Validate results',
  ]) {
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
    upsertEntity('tasks', taskId, { ...t, status: 'done', updatedAt: new Date().toISOString() })
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms))
}
