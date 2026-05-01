/**
 * Context Compiler — Karpathy LLM-Wiki pattern.
 *
 * Two responsibilities:
 *
 * 1. ASSEMBLE  (pre-run): build a compact, project-scoped context bundle
 *    from the most relevant Knowledge entries + recent task outcomes.
 *    Idea: don't re-derive context every time, compile it once and reuse.
 *
 * 2. DISTIL    (post-run): take the workflow run's scratchpad + final
 *    suggestions and write a new "synthesis" KnowledgeEntry, cross-linked
 *    back to the task. Future runs automatically pick this up.
 *
 * Stays provider-agnostic — uses cheap heuristic ranking by default,
 * falls back to LLM-summarisation only when an Anthropic key is set.
 */
import { getEntity, getAllEntities, upsertEntity, getSetting } from './db'
import type { Task, KnowledgeEntry, Project, WorkflowRun, Suggestion } from './types'

const MAX_BUNDLE_CHARS = 6000        // hard cap to keep prompts tight
const MAX_KB_ENTRIES   = 6
const MAX_RECENT_TASKS = 5

// ── ASSEMBLE ──────────────────────────────────────────────────────────────────

export function buildContextBundle(taskId: string): string {
  const task = getEntity<Task>('tasks', taskId)
  if (!task) return ''

  const project = task.projectId ? getEntity<Project>('projects', task.projectId) : null
  const allKb   = getAllEntities<KnowledgeEntry>('knowledge')
  const allTasks= getAllEntities<Task>('tasks')

  // Project-scoped first, then global fallback
  const kbScope = task.projectId
    ? allKb.filter(k => k.projectId === task.projectId)
    : allKb

  const ranked = kbScope
    .map(k => ({ k, score: scoreKb(k, task) }))
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MAX_KB_ENTRIES)
    .map(x => x.k)

  const recentDone = allTasks
    .filter(t => t.id !== task.id && t.projectId === task.projectId && t.status === 'done')
    .sort((a, b) => (b.lastRunAt ?? '').localeCompare(a.lastRunAt ?? ''))
    .slice(0, MAX_RECENT_TASKS)

  const lines: string[] = []
  lines.push('=== Commander Context Bundle ===')
  if (project) {
    lines.push(`Project: ${project.name}`)
    if (project.description) lines.push(`Goal: ${project.description}`)
  }
  lines.push(`Task: ${task.title}`)
  if (task.description) lines.push(`Details: ${task.description}`)
  lines.push(`Priority: ${task.priority}  Tags: ${task.tags.join(', ') || '—'}`)

  if (ranked.length) {
    lines.push('', '— Relevant Knowledge —')
    for (const k of ranked) {
      lines.push(`• [${k.title}] (${k.category})`)
      lines.push(truncate(stripMarkdown(k.content), 400))
    }
  }

  if (recentDone.length) {
    lines.push('', '— Recent Completed Work —')
    for (const t of recentDone) {
      const last = t.runLog?.[t.runLog.length - 1] ?? ''
      lines.push(`• ${t.title} → ${truncate(last, 120)}`)
    }
  }

  const bundle = lines.join('\n')
  return bundle.length > MAX_BUNDLE_CHARS ? bundle.slice(0, MAX_BUNDLE_CHARS) + '\n…(truncated)' : bundle
}

function scoreKb(k: KnowledgeEntry, task: Task): number {
  const haystack = (k.title + ' ' + k.content + ' ' + k.tags.join(' ')).toLowerCase()
  const needles  = tokenize(task.title + ' ' + task.description + ' ' + task.tags.join(' '))
  let score = 0
  for (const n of needles) if (haystack.includes(n)) score++
  // Boost recent edits
  const ageDays = (Date.now() - new Date(k.updatedAt).getTime()) / 86400000
  if (ageDays < 7)  score += 2
  if (ageDays < 30) score += 1
  return score
}

const STOPWORDS = new Set([
  'the','a','an','and','or','but','for','of','to','in','on','with','by','at','as','is','are','be','it','this','that',
  'from','into','out','up','do','does','did','will','can','could','should','would','add','use','make',
])

function tokenize(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOPWORDS.has(w))
}

function stripMarkdown(s: string): string {
  return s.replace(/[#*`>_-]+/g, ' ').replace(/\s+/g, ' ').trim()
}

function truncate(s: string, n: number): string {
  return s.length > n ? s.slice(0, n) + '…' : s
}

// ── DISTIL ────────────────────────────────────────────────────────────────────

/**
 * After a workflow run completes, write a synthesis KnowledgeEntry capturing
 * what was decided/produced. Linked back to the task and project.
 * If LLM key present, ask it for a clean summary; else use a deterministic
 * extractive summary from the scratchpad.
 */
export async function distilRunToKnowledge(
  run: WorkflowRun,
  task: Task,
  approvedSuggestions: Suggestion[],
): Promise<KnowledgeEntry | null> {
  const summary = await summarize(run, task, approvedSuggestions)
  if (!summary.trim()) return null

  const id = `kb-run-${run.id}`
  const now = new Date().toISOString()
  const entry: KnowledgeEntry = {
    id,
    title: `Run synthesis: ${task.title}`,
    content: summary,
    category: 'synthesis',
    tags: ['auto', 'run-synthesis', ...(task.tags || [])],
    links: [],
    projectId: run.projectId,
    createdAt: now,
    updatedAt: now,
  }
  upsertEntity('knowledge', id, entry)
  return entry
}

async function summarize(
  run: WorkflowRun,
  task: Task,
  approved: Suggestion[],
): Promise<string> {
  const apiKey = getSetting('apiKeyAnthropic')
  const model  = getSetting('defaultModel') || 'claude-haiku-4-5'

  const facts = [
    `# Run synthesis — ${task.title}`,
    '',
    `**Task:** ${task.title}`,
    task.description ? `**Goal:** ${task.description}` : '',
    `**Run ID:** ${run.id} · **Iterations:** ${run.iteration}`,
    '',
    '## Approved outcomes',
    ...approved.map(s => `- **${s.title}** (${s.agentRole}): ${truncate(s.content, 300)}`),
    '',
    '## Scratchpad excerpt',
    truncate(run.scratchpad, 1200),
  ].filter(Boolean).join('\n')

  if (!apiKey) return facts

  try {
    const Anthropic = (await import('@anthropic-ai/sdk')).default
    const client = new Anthropic({ apiKey })
    const res = await client.messages.create({
      model,
      max_tokens: 800,
      system: 'You are a knowledge-base curator. Produce a concise markdown synthesis of a multi-agent run: what was decided, what was produced, what to remember next time. Use headings and bullet points. Max 400 words.',
      messages: [{ role: 'user', content: facts }],
    })
    const text = res.content
      .map(c => (c.type === 'text' ? c.text : ''))
      .join('\n')
      .trim()
    return text || facts
  } catch {
    return facts
  }
}
