'use client'

/**
 * Teams — define multi-agent crews and the order they execute in.
 * A team is a project-scoped sequence of (agent, role, requiresApproval) steps.
 */

import { useEffect, useState } from 'react'
import type { Team, TeamMember, Agent, Project, AgentRole } from '@/lib/types'

const ROLES: AgentRole[] = ['planner', 'researcher', 'executor', 'reviewer', 'critic', 'summarizer']

const roleColor: Record<AgentRole, string> = {
  planner: 'text-info bg-info/10 border-info/20',
  researcher: 'text-purple-400 bg-purple-500/10 border-purple-500/20',
  executor: 'text-accent-hover bg-accent/10 border-accent/20',
  reviewer: 'text-success bg-success/10 border-success/20',
  critic: 'text-warning bg-warning/10 border-warning/20',
  summarizer: 'text-slate-400 bg-slate-500/10 border-slate-500/20',
}

export default function TeamsPage() {
  const [teams, setTeams]       = useState<Team[]>([])
  const [agents, setAgents]     = useState<Agent[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [newTeam, setNewTeam] = useState({ name: '', description: '', projectId: '' })

  useEffect(() => {
    Promise.all([
      fetch('/api/teams').then(r => r.json()),
      fetch('/api/agents').then(r => r.json()),
      fetch('/api/projects').then(r => r.json()),
    ]).then(([t, a, p]) => { setTeams(t); setAgents(a); setProjects(p) })
  }, [])

  const selected = teams.find(t => t.id === selectedId) ?? null

  const refresh = () => fetch('/api/teams').then(r => r.json()).then(setTeams)

  const handleCreate = async () => {
    if (!newTeam.name.trim()) return
    const r = await fetch('/api/teams', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: newTeam.name,
        description: newTeam.description,
        projectId: newTeam.projectId || null,
        members: [],
      }),
    })
    const t = await r.json()
    setTeams(prev => [t, ...prev])
    setSelectedId(t.id)
    setNewTeam({ name: '', description: '', projectId: '' })
    setShowCreate(false)
  }

  const updateTeam = async (patch: Partial<Team>) => {
    if (!selected) return
    const r = await fetch(`/api/teams/${selected.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    const updated = await r.json()
    setTeams(prev => prev.map(t => t.id === updated.id ? updated : t))
  }

  const addMember = (agentId: string, role: AgentRole) => {
    if (!selected) return
    const next: TeamMember[] = [
      ...selected.members,
      { agentId, role, order: selected.members.length, requiresApproval: role === 'executor' },
    ]
    updateTeam({ members: next })
  }

  const removeMember = (i: number) => {
    if (!selected) return
    const next = selected.members.filter((_, idx) => idx !== i).map((m, idx) => ({ ...m, order: idx }))
    updateTeam({ members: next })
  }

  const moveMember = (i: number, dir: -1 | 1) => {
    if (!selected) return
    const j = i + dir
    if (j < 0 || j >= selected.members.length) return
    const next = [...selected.members]
    ;[next[i], next[j]] = [next[j], next[i]]
    updateTeam({ members: next.map((m, idx) => ({ ...m, order: idx })) })
  }

  const toggleApproval = (i: number) => {
    if (!selected) return
    const next = selected.members.map((m, idx) =>
      idx === i ? { ...m, requiresApproval: !m.requiresApproval } : m
    )
    updateTeam({ members: next })
  }

  const deleteTeam = async () => {
    if (!selected) return
    await fetch(`/api/teams/${selected.id}`, { method: 'DELETE' })
    setTeams(prev => prev.filter(t => t.id !== selected.id))
    setSelectedId(null)
  }

  return (
    <div className="flex gap-5 h-full">
      {/* Left: list */}
      <div className="w-72 shrink-0 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Teams</span>
          <button onClick={() => setShowCreate(!showCreate)}
            className="px-3 py-1 bg-accent hover:bg-accent-hover text-white text-xs rounded-lg">+ New</button>
        </div>

        {showCreate && (
          <div className="bg-surface-1 border border-accent/30 rounded-xl p-3 space-y-2">
            <input value={newTeam.name} onChange={e => setNewTeam({ ...newTeam, name: e.target.value })}
              placeholder="Team name"
              className="w-full bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-xs text-white" />
            <input value={newTeam.description} onChange={e => setNewTeam({ ...newTeam, description: e.target.value })}
              placeholder="Description"
              className="w-full bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-xs text-white" />
            <select value={newTeam.projectId} onChange={e => setNewTeam({ ...newTeam, projectId: e.target.value })}
              className="w-full bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-xs text-white">
              <option value="">No project</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <div className="flex gap-1.5">
              <button onClick={handleCreate} className="flex-1 px-2 py-1 bg-accent text-white text-xs rounded">Create</button>
              <button onClick={() => setShowCreate(false)} className="px-2 py-1 bg-surface-3 text-slate-400 text-xs rounded">Cancel</button>
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          {teams.length === 0 && <p className="text-xs text-slate-600">No teams yet.</p>}
          {teams.map(t => {
            const proj = projects.find(p => p.id === t.projectId)
            return (
              <button key={t.id} onClick={() => setSelectedId(t.id)}
                className={`w-full text-left p-3 rounded-lg border transition-colors ${
                  t.id === selectedId
                    ? 'bg-accent/10 border-accent/40'
                    : 'bg-surface-1 border-surface-3 hover:border-surface-4'
                }`}>
                <div className="text-xs font-semibold text-white">{t.name}</div>
                <div className="text-[10px] text-slate-500 mt-0.5">
                  {t.members.length} member{t.members.length === 1 ? '' : 's'}
                  {proj && <> · {proj.name}</>}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Right: detail */}
      <div className="flex-1 min-w-0">
        {!selected ? (
          <div className="h-full flex items-center justify-center text-slate-600 text-sm">
            Select a team to configure its members and execution order.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="bg-surface-1 border border-surface-3 rounded-xl p-5">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-lg font-bold text-white">{selected.name}</h2>
                  <p className="text-sm text-slate-500">{selected.description || 'No description'}</p>
                </div>
                <button onClick={deleteTeam} className="px-3 py-1.5 bg-danger/10 text-danger text-xs rounded-lg hover:bg-danger/20">Delete</button>
              </div>
              <div className="mt-4 grid grid-cols-3 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="text-slate-500">Project</span>
                  <select value={selected.projectId ?? ''}
                    onChange={e => updateTeam({ projectId: e.target.value || null })}
                    className="w-full bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-white">
                    <option value="">— none —</option>
                    {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-500">Max iterations</span>
                  <input type="number" min={1} max={10} value={selected.maxIterations}
                    onChange={e => updateTeam({ maxIterations: parseInt(e.target.value) || 1 })}
                    className="w-full bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-white" />
                </label>
                <label className="flex items-center gap-2 mt-5">
                  <input type="checkbox" checked={selected.autoCompileKnowledge}
                    onChange={e => updateTeam({ autoCompileKnowledge: e.target.checked })} />
                  <span className="text-slate-400">Auto-compile knowledge after run</span>
                </label>
              </div>
            </div>

            {/* Member sequence */}
            <div className="bg-surface-1 border border-surface-3 rounded-xl">
              <div className="p-4 border-b border-surface-3">
                <div className="text-xs font-semibold text-white uppercase tracking-widest">Execution sequence</div>
                <div className="text-[11px] text-slate-500 mt-1">
                  Agents run top to bottom, sharing a scratchpad. Toggle ⏸ to require human approval after a step.
                </div>
              </div>
              <div className="p-4 space-y-2">
                {selected.members.length === 0 && (
                  <p className="text-xs text-slate-600">No members yet — add agents below.</p>
                )}
                {selected.members.map((m, i) => {
                  const a = agents.find(x => x.id === m.agentId)
                  return (
                    <div key={i} className="flex items-center gap-2 bg-surface-2 rounded-lg p-2.5">
                      <div className="text-xs text-slate-500 w-6 text-center">{i + 1}</div>
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-white font-medium">{a?.name ?? '(unknown agent)'}</div>
                        <div className="text-[10px] text-slate-500">{a?.model ?? ''}</div>
                      </div>
                      <select value={m.role}
                        onChange={e => {
                          const next = [...selected.members]
                          next[i] = { ...next[i], role: e.target.value as AgentRole }
                          updateTeam({ members: next })
                        }}
                        className={`text-[10px] uppercase tracking-widest px-2 py-1 rounded border ${roleColor[m.role]}`}>
                        {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                      </select>
                      <button onClick={() => toggleApproval(i)}
                        title="Require human approval after this step"
                        className={`text-xs px-2 py-1 rounded border ${m.requiresApproval ? 'bg-warning/20 text-warning border-warning/30' : 'bg-surface-3 text-slate-500 border-transparent'}`}>
                        {m.requiresApproval ? '⏸ gate' : '↻ auto'}
                      </button>
                      <div className="flex flex-col">
                        <button onClick={() => moveMember(i, -1)} className="text-[10px] text-slate-500 hover:text-white">▲</button>
                        <button onClick={() => moveMember(i, 1)}  className="text-[10px] text-slate-500 hover:text-white">▼</button>
                      </div>
                      <button onClick={() => removeMember(i)} className="text-danger hover:text-danger text-xs px-2">✕</button>
                    </div>
                  )
                })}
              </div>
              {/* Add member */}
              <div className="p-4 border-t border-surface-3 flex items-center gap-2">
                <select id="new-member-agent" defaultValue=""
                  className="flex-1 bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-xs text-white">
                  <option value="">— pick agent —</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.name} · {a.model}</option>)}
                </select>
                <select id="new-member-role" defaultValue="executor"
                  className="bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-xs text-white uppercase">
                  {ROLES.map(r => <option key={r} value={r}>{r}</option>)}
                </select>
                <button onClick={() => {
                  const agentEl = document.getElementById('new-member-agent') as HTMLSelectElement
                  const roleEl  = document.getElementById('new-member-role') as HTMLSelectElement
                  if (agentEl.value) addMember(agentEl.value, roleEl.value as AgentRole)
                  agentEl.value = ''
                }} className="px-3 py-1.5 bg-accent text-white text-xs rounded">+ Add</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
