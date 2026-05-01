'use client'

/**
 * Workspace — the orchestration cockpit.
 *
 *   ┌─────────────────────────────────────────────────────────────────┐
 *   │  Project picker  ·  Team picker  ·  Status                      │
 *   ├─────────────┬─────────────────────────┬────────────────────────┤
 *   │  Tasks       │  Live conversation     │  Pending suggestions    │
 *   │  (project)   │  (current run)         │  (approve / revise)     │
 *   │              │                        │  Compiled context       │
 *   └─────────────┴─────────────────────────┴────────────────────────┘
 *
 * Pick a project → pick (or auto-pick) a team → click ▶ on a task →
 * agents converse in the centre column → human approves/revises in the
 * right column → on completion, a knowledge synthesis is auto-written.
 */

import { useEffect, useRef, useState, useCallback } from 'react'
import type {
  Project, Team, Task, Agent, WorkflowRun, Message, Suggestion,
} from '@/lib/types'

const roleColor: Record<string, string> = {
  planner: 'text-info', researcher: 'text-purple-400',
  executor: 'text-accent-hover', reviewer: 'text-success',
  critic: 'text-warning', summarizer: 'text-slate-400',
}

const statusBadge: Record<string, string> = {
  running:            'bg-accent/20 text-accent-hover border-accent/30',
  awaiting_approval:  'bg-warning/20 text-warning border-warning/30',
  done:               'bg-success/20 text-success border-success/30',
  rejected:           'bg-danger/20 text-danger border-danger/30',
  error:              'bg-danger/20 text-danger border-danger/30',
}

export default function WorkspacePage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [teams, setTeams]       = useState<Team[]>([])
  const [tasks, setTasks]       = useState<Task[]>([])
  const [agents, setAgents]     = useState<Agent[]>([])

  const [projectId, setProjectId] = useState<string>('')
  const [teamId, setTeamId]       = useState<string>('')

  const [activeRunId, setActiveRunId] = useState<number | null>(null)
  const [run, setRun]                 = useState<WorkflowRun | null>(null)
  const [messages, setMessages]       = useState<Message[]>([])
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const esRef = useRef<EventSource | null>(null)

  const [feedbackFor, setFeedbackFor] = useState<number | null>(null)
  const [feedbackText, setFeedbackText] = useState('')

  // ── Initial load ──────────────────────────────────────────────────────────
  useEffect(() => {
    Promise.all([
      fetch('/api/projects').then(r => r.json()),
      fetch('/api/teams').then(r => r.json()),
      fetch('/api/tasks').then(r => r.json()),
      fetch('/api/agents').then(r => r.json()),
    ]).then(([p, tm, t, a]) => {
      setProjects(p); setTeams(tm); setTasks(t); setAgents(a)
      const first = p.find((x: Project) => x.status === 'active') ?? p[0]
      if (first) setProjectId(first.id)
    })
  }, [])

  // Auto-pick first team in project
  useEffect(() => {
    if (!projectId) return
    const t = teams.find(x => x.projectId === projectId)
    setTeamId(t?.id ?? '')
  }, [projectId, teams])

  const project    = projects.find(p => p.id === projectId) ?? null
  const team       = teams.find(t => t.id === teamId) ?? null
  const projectTeams = teams.filter(t => t.projectId === projectId)
  const projectTasks = tasks.filter(t => t.projectId === projectId)

  // ── Stream subscription ──────────────────────────────────────────────────
  const subscribe = useCallback((runId: number) => {
    if (esRef.current) esRef.current.close()
    setMessages([]); setSuggestions([]); setRun(null)
    const es = new EventSource(`/api/workflows/${runId}/stream`)
    esRef.current = es
    es.onmessage = (ev) => {
      const msg = JSON.parse(ev.data)
      if (msg.snapshot) {
        setRun(msg.snapshot.run)
        setMessages(msg.snapshot.messages)
        setSuggestions(msg.snapshot.suggestions)
      }
      if (msg.messages)    setMessages(prev => [...prev, ...msg.messages])
      if (msg.suggestions) setSuggestions(msg.suggestions)
      if (msg.run)         setRun(msg.run)
      if (msg.done) {
        es.close(); esRef.current = null
        // Refresh tasks (status may have changed)
        fetch('/api/tasks').then(r => r.json()).then(setTasks)
      }
    }
    es.onerror = () => { es.close(); esRef.current = null }
  }, [])

  useEffect(() => () => { if (esRef.current) esRef.current.close() }, [])

  // ── Actions ──────────────────────────────────────────────────────────────
  const startRun = async (taskId: string) => {
    const r = await fetch(`/api/tasks/${taskId}/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ teamId: teamId || undefined }),
    })
    if (!r.ok) return
    const { runId } = await r.json()
    setActiveRunId(runId)
    subscribe(runId)
  }

  const decide = async (sugId: number, decision: 'approved' | 'rejected' | 'revised', feedback?: string) => {
    await fetch(`/api/suggestions/${sugId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, feedback }),
    })
    setFeedbackFor(null); setFeedbackText('')
  }

  const pending = suggestions.filter(s => s.status === 'pending')

  // ── Render ───────────────────────────────────────────────────────────────
  return (
    <div className="space-y-4 h-full">
      {/* Top bar */}
      <div className="bg-surface-1 border border-surface-3 rounded-xl p-4 flex items-center gap-4 flex-wrap">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 uppercase tracking-widest">Project</span>
          <select
            value={projectId}
            onChange={e => { setProjectId(e.target.value); setActiveRunId(null); setRun(null) }}
            className="bg-surface-2 border border-surface-4 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent/50"
          >
            <option value="">— select —</option>
            {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 uppercase tracking-widest">Team</span>
          <select
            value={teamId}
            onChange={e => setTeamId(e.target.value)}
            className="bg-surface-2 border border-surface-4 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent/50"
          >
            <option value="">— ad-hoc (single agent) —</option>
            {projectTeams.map(t => <option key={t.id} value={t.id}>{t.name} · {t.members.length} members</option>)}
          </select>
          <a href="/teams" className="text-xs text-accent-hover hover:underline">manage</a>
        </div>

        {run && (
          <div className="ml-auto flex items-center gap-2">
            <span className={`px-2 py-1 rounded text-xs border ${statusBadge[run.status] ?? ''}`}>
              {run.status} · step {run.currentStep + 1} · iter {run.iteration}
            </span>
          </div>
        )}
      </div>

      {!project ? (
        <div className="text-slate-500 text-sm text-center py-20">Pick a project to begin.</div>
      ) : (
        <div className="grid grid-cols-12 gap-4">

          {/* ── LEFT: tasks for this project ───────────────────────────── */}
          <div className="col-span-3 bg-surface-1 border border-surface-3 rounded-xl flex flex-col max-h-[calc(100vh-220px)]">
            <div className="p-3 border-b border-surface-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-white uppercase tracking-widest">Tasks</span>
              <a href="/tasks" className="text-[10px] text-accent-hover hover:underline">+ new</a>
            </div>
            <div className="overflow-y-auto p-2 space-y-1.5 flex-1">
              {projectTasks.length === 0 && (
                <p className="text-xs text-slate-600 p-3">No tasks in this project yet.</p>
              )}
              {projectTasks.map(t => {
                const agent = agents.find(a => a.id === t.agentId)
                return (
                  <div key={t.id} className="bg-surface-2 border border-transparent hover:border-surface-4 rounded-lg p-2.5 group">
                    <div className="flex items-start gap-2">
                      <button
                        onClick={() => startRun(t.id)}
                        title="Run with team"
                        className="mt-0.5 w-6 h-6 rounded bg-accent/20 hover:bg-accent text-accent-hover hover:text-white text-xs flex items-center justify-center transition-colors shrink-0"
                      >▶</button>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-white font-medium leading-snug">{t.title}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {t.status}{agent ? ` · ${agent.name}` : ''}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* ── CENTER: live conversation ────────────────────────────── */}
          <div className="col-span-6 bg-surface-1 border border-surface-3 rounded-xl flex flex-col max-h-[calc(100vh-220px)]">
            <div className="p-3 border-b border-surface-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-white uppercase tracking-widest">
                Conversation {activeRunId && `· run #${activeRunId}`}
              </span>
              {team && <span className="text-[10px] text-slate-500">{team.name}</span>}
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {!activeRunId && (
                <div className="text-slate-600 text-sm text-center py-12">
                  Click ▶ on a task to start a multi-agent workflow.
                </div>
              )}
              {messages.map(m => (
                <MessageBubble key={m.id} m={m} agents={agents} />
              ))}
            </div>
          </div>

          {/* ── RIGHT: pending suggestions + context ─────────────────── */}
          <div className="col-span-3 space-y-3 max-h-[calc(100vh-220px)] overflow-y-auto">
            <div className="bg-surface-1 border border-surface-3 rounded-xl">
              <div className="p-3 border-b border-surface-3">
                <span className="text-xs font-semibold text-white uppercase tracking-widest">
                  Pending decisions {pending.length > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 bg-warning/20 text-warning rounded text-[10px]">{pending.length}</span>
                  )}
                </span>
              </div>
              <div className="p-3 space-y-3">
                {pending.length === 0 && (
                  <p className="text-xs text-slate-600">Nothing to validate. Agents run autonomously unless a step requires approval.</p>
                )}
                {pending.map(s => (
                  <div key={s.id} className="bg-surface-2 border border-warning/20 rounded-lg p-3">
                    <div className="flex items-center gap-2 mb-1.5">
                      <span className={`text-[10px] uppercase tracking-widest ${roleColor[s.agentRole] ?? ''}`}>{s.agentRole}</span>
                    </div>
                    <div className="text-xs font-semibold text-white mb-1">{s.title}</div>
                    <pre className="text-[11px] text-slate-300 whitespace-pre-wrap leading-snug max-h-40 overflow-y-auto">{s.content}</pre>
                    {feedbackFor === s.id ? (
                      <div className="mt-2 space-y-2">
                        <textarea
                          value={feedbackText}
                          onChange={e => setFeedbackText(e.target.value)}
                          placeholder="What should change?"
                          rows={2}
                          className="w-full bg-surface-3 border border-surface-4 rounded px-2 py-1.5 text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-warning/50 resize-none"
                        />
                        <div className="flex gap-1.5">
                          <button onClick={() => decide(s.id, 'revised', feedbackText)} className="flex-1 px-2 py-1 bg-warning text-black text-[10px] rounded hover:opacity-90">Send revision</button>
                          <button onClick={() => { setFeedbackFor(null); setFeedbackText('') }} className="px-2 py-1 bg-surface-3 text-slate-400 text-[10px] rounded">Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex gap-1.5 mt-2">
                        <button onClick={() => decide(s.id, 'approved')} className="flex-1 px-2 py-1 bg-success/20 text-success border border-success/30 text-[10px] rounded hover:bg-success/30">✓ Approve</button>
                        <button onClick={() => setFeedbackFor(s.id)} className="flex-1 px-2 py-1 bg-warning/20 text-warning border border-warning/30 text-[10px] rounded hover:bg-warning/30">↺ Revise</button>
                        <button onClick={() => decide(s.id, 'rejected')} className="px-2 py-1 bg-danger/20 text-danger border border-danger/30 text-[10px] rounded hover:bg-danger/30">✕</button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Compiled context — Karpathy bundle */}
            {run?.contextBundle && (
              <div className="bg-surface-1 border border-surface-3 rounded-xl">
                <div className="p-3 border-b border-surface-3">
                  <span className="text-xs font-semibold text-white uppercase tracking-widest">Compiled context</span>
                  <div className="text-[10px] text-slate-600 mt-0.5">Karpathy-style — auto-distilled before run</div>
                </div>
                <pre className="p-3 text-[10px] text-slate-400 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto">{run.contextBundle}</pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

function MessageBubble({ m, agents }: { m: Message; agents: Agent[] }) {
  const agent = agents.find(a => a.id === m.agentId)
  const isUser   = m.role === 'user'
  const isSystem = m.role === 'system'
  if (isSystem) {
    return (
      <div className="text-[11px] text-slate-500 italic border-l-2 border-surface-4 pl-3 py-1 whitespace-pre-wrap">
        {m.content}
      </div>
    )
  }
  return (
    <div className={`flex gap-3 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-7 h-7 shrink-0 rounded-full flex items-center justify-center text-[10px] font-bold ${
        isUser ? 'bg-accent text-white' : 'bg-surface-3 text-accent-hover'
      }`}>
        {isUser ? 'U' : (agent?.name?.[0] ?? '◎')}
      </div>
      <div className={`flex-1 ${isUser ? 'text-right' : ''}`}>
        <div className="text-[10px] text-slate-500 mb-1">
          {isUser ? 'You' : (agent?.name ?? 'Agent')}
          {m.agentRole && <span className={`ml-2 ${roleColor[m.agentRole] ?? ''}`}>· {m.agentRole}</span>}
        </div>
        <div className={`inline-block max-w-[85%] text-xs whitespace-pre-wrap rounded-lg px-3 py-2 ${
          isUser ? 'bg-accent/20 text-white' : 'bg-surface-2 text-slate-200'
        }`}>
          {m.content}
        </div>
      </div>
    </div>
  )
}
