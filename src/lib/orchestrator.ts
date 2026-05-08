/**
 * Multi-agent Orchestrator.
 *
 * Walks a Team's members in order. Each member produces a Suggestion against
 * a shared scratchpad (blackboard pattern). When `requiresApproval` is set
 * the run pauses with status='awaiting_approval' until the user resolves
 * the suggestion (approve / reject / revise). Rejection ends the run;
 * revision re-runs the same step with the user's feedback merged in;
 * approval advances to the next step.
 *
 * After completion, the optional summarizer step + context.distil() write
 * a synthesis KnowledgeEntry — closing the Karpathy loop so the next task
 * benefits from this one.
 *
 * Provider-agnostic: real Anthropic calls when the API key is set,
 * deterministic simulated steps otherwise (so the UI works out of the box).
 */
import {
  getEntity, upsertEntity, getSetting, getAllEntities,
  createWorkflowRun, getWorkflowRun, updateWorkflowRun,
  appendMessage,
  createSuggestion, listSuggestions, resolveSuggestion, getSuggestion,
} from './db'
import { callLLM } from './llm'
import { buildContextBundle, distilRunToKnowledge } from './context'
import type {
  Task, Team, TeamMember, Agent, WorkflowRun, AgentRole, Suggestion, Skill,
} from './types'

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Start a workflow. Picks a team:
 *   - explicit teamId if provided
 *   - else first team attached to the task's project
 *   - else falls back to a single-agent ad-hoc team using task.agentId
 */
export async function startWorkflow(
  taskId: string,
  opts: { teamId?: string } = {},
): Promise<number> {
  const task = getEntity<Task>('tasks', taskId)
  if (!task) throw new Error(`Task ${taskId} not found`)

  const team = resolveTeam(task, opts.teamId)
  const contextBundle = buildContextBundle(taskId)

  const runId = createWorkflowRun({
    taskId,
    teamId: team?.id ?? null,
    projectId: task.projectId,
    contextBundle,
  })

  appendMessage({
    workflowRunId: runId, role: 'system', content:
      `Workflow started for "${task.title}". Team: ${team?.name ?? '(ad-hoc)'} ` +
      `· ${team?.members.length ?? 1} step(s).`,
  })
  appendMessage({
    workflowRunId: runId, role: 'system',
    content: '— Compiled Context —\n' + (contextBundle || '(empty — no project knowledge yet)'),
  })

  // Mark task in-progress
  upsertEntity('tasks', taskId, {
    ...task, status: 'in-progress',
    lastRunAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
  })

  // Fire and forget. UI subscribes via SSE.
  runWorkflow(runId, task, team).catch(err => {
    appendMessage({ workflowRunId: runId, role: 'system', content: `[FATAL] ${err.message}` })
    updateWorkflowRun(runId, { status: 'error', finished: true })
  })

  return runId
}

/** User resolves a pending suggestion. Resumes the workflow. */
export async function resolvePendingSuggestion(
  suggestionId: number,
  decision: 'approved' | 'rejected' | 'revised',
  feedback?: string,
): Promise<void> {
  const sug = getSuggestion(suggestionId)
  if (!sug) throw new Error('Suggestion not found')
  if (sug.status !== 'pending') return

  resolveSuggestion(suggestionId, decision, feedback)

  const run = getWorkflowRun(sug.workflowRunId)
  if (!run) return

  appendMessage({
    workflowRunId: run.id, role: 'user',
    content: `Decision on "${sug.title}": ${decision}` + (feedback ? `\nFeedback: ${feedback}` : ''),
  })

  if (decision === 'rejected') {
    updateWorkflowRun(run.id, { status: 'rejected', finished: true })
    const t = getEntity<Task>('tasks', run.taskId)
    if (t) upsertEntity('tasks', run.taskId, { ...t, status: 'blocked', updatedAt: new Date().toISOString() })
    return
  }

  // Reload current state, resume
  const task = getEntity<Task>('tasks', run.taskId)
  if (!task) return
  const team = run.teamId ? getEntity<Team>('teams', run.teamId) : null

  if (decision === 'revised') {
    // Re-run the same step with feedback included; counts as a new iteration
    updateWorkflowRun(run.id, {
      status: 'running',
      iteration: run.iteration + 1,
    })
  } else {
    // Advance to next step
    updateWorkflowRun(run.id, {
      status: 'running',
      currentStep: run.currentStep + 1,
    })
  }

  runWorkflow(run.id, task, team).catch(err => {
    appendMessage({ workflowRunId: run.id, role: 'system', content: `[FATAL] ${err.message}` })
    updateWorkflowRun(run.id, { status: 'error', finished: true })
  })
}

// ── Internal ──────────────────────────────────────────────────────────────────

function resolveTeam(task: Task, explicitId?: string): Team | null {
  if (explicitId) {
    const t = getEntity<Team>('teams', explicitId)
    if (t) return t
  }
  // Try the first team in the same project
  if (task.projectId) {
    const all = getAllEntities<Team>('teams')
    const projTeam = all.find(t => t.projectId === task.projectId)
    if (projTeam) return projTeam
  }
  return null
}

async function runWorkflow(runId: number, task: Task, team: Team | null): Promise<void> {
  // Build effective member list. Without a team, synthesise a one-step
  // executor team using the task's assigned agent (or null).
  const members: TeamMember[] = team
    ? [...team.members].sort((a, b) => a.order - b.order)
    : [{ agentId: task.agentId ?? '', role: 'executor', order: 0, requiresApproval: false }]

  const maxIter = team?.maxIterations ?? 3

  while (true) {
    const run = getWorkflowRun(runId)
    if (!run) return
    if (run.iteration > maxIter) {
      appendMessage({ workflowRunId: runId, role: 'system',
        content: `Reached max iterations (${maxIter}). Stopping.` })
      finalize(runId, task, team, 'done')
      return
    }
    if (run.currentStep >= members.length) {
      finalize(runId, task, team, 'done')
      return
    }

    const member = members[run.currentStep]
    const agent  = member.agentId ? getEntity<Agent>('agents', member.agentId) : null
    const prevSuggestions = listSuggestions(runId)

    appendMessage({
      workflowRunId: runId, role: 'system',
      content: `Step ${run.currentStep + 1}/${members.length} · ${member.role}` +
               (agent ? ` · ${agent.name} (${agent.model})` : ' · (no agent)'),
    })

    const result = await runStep(run, task, member, agent, prevSuggestions)

    // Update scratchpad (blackboard)
    const newScratch = (run.scratchpad ? run.scratchpad + '\n\n' : '') +
      `### ${member.role.toUpperCase()} · ${result.title}\n${result.content}`
    updateWorkflowRun(runId, { scratchpad: newScratch })

    appendMessage({
      workflowRunId: runId, role: 'agent',
      agentId: agent?.id ?? null, agentRole: member.role,
      content: result.content,
    })

    const sugId = createSuggestion({
      workflowRunId: runId, stepIndex: run.currentStep,
      agentId: agent?.id ?? '(none)', agentRole: member.role,
      title: result.title, content: result.content,
    })

    if (member.requiresApproval) {
      updateWorkflowRun(runId, { status: 'awaiting_approval' })
      appendMessage({
        workflowRunId: runId, role: 'system',
        content: `⏸ Awaiting human approval on suggestion #${sugId}.`,
      })
      return
    }
    // Auto-approve when no gate
    resolveSuggestion(sugId, 'approved')
    updateWorkflowRun(runId, { currentStep: run.currentStep + 1 })
  }
}

function finalize(runId: number, task: Task, team: Team | null, status: 'done' | 'error') {
  updateWorkflowRun(runId, { status, finished: true })
  const t = getEntity<Task>('tasks', task.id)
  if (t) upsertEntity('tasks', task.id, {
    ...t, status: status === 'done' ? 'done' : 'blocked',
    updatedAt: new Date().toISOString(),
  })
  appendMessage({ workflowRunId: runId, role: 'system',
    content: status === 'done' ? '✓ Workflow complete.' : '✗ Workflow failed.' })

  if (status === 'done' && (team?.autoCompileKnowledge ?? true)) {
    // Distil run → KB entry. Fire and forget.
    Promise.resolve().then(async () => {
      const run = getWorkflowRun(runId)
      const fresh = getEntity<Task>('tasks', task.id)
      if (!run || !fresh) return
      const approved = listSuggestions(runId).filter(s => s.status === 'approved')
      const entry = await distilRunToKnowledge(run, fresh, approved)
      if (entry) {
        appendMessage({ workflowRunId: runId, role: 'system',
          content: `📚 Knowledge synthesis written: "${entry.title}"` })
      }
    }).catch(() => { /* non-fatal */ })
  }
}

// ── Step execution: real LLM or simulated ─────────────────────────────────────

interface StepResult { title: string; content: string }

async function runStep(
  run: WorkflowRun,
  task: Task,
  member: TeamMember,
  agent: Agent | null,
  prev: Suggestion[],
): Promise<StepResult> {
  // Find the latest revision feedback for this step (if any)
  const revisedHere = [...prev].reverse().find(
    s => s.stepIndex === run.currentStep && s.status === 'revised'
  )

  if (!agent) {
    return simulatedStep(member, task, run, revisedHere)
  }

  // Resolve provider + key
  const provider = agent.provider as 'anthropic' | 'openai' | 'google' | 'local' | 'custom'
  let apiKey = ''
  switch (provider) {
    case 'anthropic': apiKey = getSetting('apiKeyAnthropic') || ''; break
    case 'openai':    apiKey = getSetting('apiKeyOpenai')    || ''; break
    case 'google':    apiKey = getSetting('apiKeyGoogle')    || ''; break
    case 'local':     apiKey = ''; break
    case 'custom':    apiKey = getSetting('apiKeyCustom')   || ''; break
  }

  if (!apiKey && provider !== 'local') {
    return simulatedStep(member, task, run, revisedHere)
  }

  // Build skill tools for this agent
  const tools = buildSkillTools(agent)

  const model = agent.model || getSetting('defaultModel') || 'claude-haiku-4-5'
  const sys = systemPrompt(member.role)
  const user = [
    run.contextBundle,
    '',
    '— Shared scratchpad (previous agents work) —',
    run.scratchpad || '(empty)',
    '',
    revisedHere ? `— Human revision request —\n${revisedHere.feedback ?? ''}\n` : '',
    `Your role: ${member.role}. Produce your contribution now.`,
    'Respond as: first line = a short title (max 12 words), then a blank line, then the body.',
  ].filter(Boolean).join('\n')

  try {
    const resp = await callLLM({
      provider, model, apiKey, system: sys,
      messages: [{ role: 'user', content: user }],
      maxTokens: 1024,
      temperature: parseFloat(getSetting('temperature') || '0.3'),
      tools: tools.length > 0 ? tools : undefined,
    })
    const text = resp.content.trim()
    const [first, ...rest] = text.split('\n')
    const title = (first || `${member.role} output`).replace(/^#+\s*/, '').slice(0, 100)
    const body  = rest.join('\n').trim() || text
    return { title, content: body }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err)
    return {
      title: `${member.role} (api error)`,
      content: `LLM call failed (${provider}): ${msg}\nFalling back to simulated suggestion.`,
    }
  }
}

// ── Skill → LLM tool mapping ──────────────────────────────────────────────────

function buildSkillTools(agent: Agent) {
  if (!agent.skills?.length) return []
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

function systemPrompt(role: AgentRole): string {
  const base = 'You are part of a multi-agent team executing a project task. Be concise, specific, and actionable. No filler.'
  switch (role) {
    case 'planner':    return base + ' Break the task into 3–6 concrete steps.'
    case 'researcher': return base + ' Gather and cite the most relevant facts from the provided context.'
    case 'executor':   return base + ' Produce the actual deliverable (code, doc, plan, decision).'
    case 'reviewer':   return base + ' Critically review prior agents — list issues, then a verdict.'
    case 'critic':     return base + ' Adversarially poke holes in the plan. Risks, missing edge cases.'
    case 'summarizer': return base + ' Distil what happened into a memorable knowledge note.'
  }
}

async function simulatedStep(
  member: TeamMember, task: Task, run: WorkflowRun, revised: Suggestion | undefined,
): Promise<StepResult> {
  await sleep(300)
  const tag = `[sim · ${member.role}]`
  const note = revised ? `\nRevised per feedback: ${revised.feedback}` : ''
  switch (member.role) {
    case 'planner':
      return { title: `Plan for "${task.title}"`,
        content: `${tag} Proposed steps:\n1. Clarify scope\n2. Gather context from KB\n3. Draft solution\n4. Review & validate\n5. Compile knowledge${note}` }
    case 'researcher':
      return { title: 'Research summary',
        content: `${tag} Pulled ${run.contextBundle ? 'project KB and recent runs' : 'no prior context'}. Key signals: ${task.tags.join(', ') || 'none'}.${note}` }
    case 'executor':
      return { title: `Execution draft: ${task.title}`,
        content: `${tag} Drafted output for "${task.title}". Description: ${task.description || '(none)'}.${note}` }
    case 'reviewer':
      return { title: 'Review verdict: approve with notes',
        content: `${tag} Output looks coherent. Minor: tighten language, add references.${note}` }
    case 'critic':
      return { title: 'Risks & gaps',
        content: `${tag} Watch out for: missing edge cases, unverified assumptions, no rollback plan.${note}` }
    case 'summarizer':
      return { title: 'Synthesis', content: `${tag} Run produced a clean deliverable; logging to KB.${note}` }
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms))
}
