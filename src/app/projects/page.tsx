'use client'

import { useState, useEffect } from 'react'
import type { Project, Agent, Skill, Hook, KnowledgeEntry, Task } from '@/lib/types'

// ─── helpers ──────────────────────────────────────────────────────────────────

const statusColors: Record<string, string> = {
  active:   'bg-success/20 text-success border-success/30',
  archived: 'bg-slate-500/20 text-slate-400 border-slate-500/30',
  draft:    'bg-warning/20 text-warning border-warning/30',
}

const tabs = [
  { key: 'overview',   icon: '◈', label: 'Overview' },
  { key: 'agents',     icon: '◎', label: 'Agents' },
  { key: 'skills',     icon: '⚡', label: 'Skills' },
  { key: 'hooks',      icon: '⟡', label: 'Hooks' },
  { key: 'tasks',      icon: '✦', label: 'Tasks' },
  { key: 'knowledge',  icon: '◆', label: 'Knowledge' },
  { key: 'settings',   icon: '⚙', label: 'Settings' },
] as const
type Tab = typeof tabs[number]['key']

const priorityDot: Record<string, string> = {
  critical: 'bg-danger animate-pulse', high: 'bg-warning',
  medium: 'bg-info', low: 'bg-slate-400',
}
const taskStatusColor: Record<string, string> = {
  backlog: 'text-slate-400', todo: 'text-info', 'in-progress': 'text-accent-hover',
  blocked: 'text-danger', done: 'text-success',
}
const runModeIcon: Record<string, string> = {
  manual: '▶', immediate: '⚡', scheduled: '⏱',
}

// ─── component ────────────────────────────────────────────────────────────────

export default function ProjectsPage() {
  const [projects, setProjects]       = useState<Project[]>([])
  const [agents, setAgents]           = useState<Agent[]>([])
  const [skills, setSkills]            = useState<Skill[]>([])
  const [hooks, setHooks]             = useState<Hook[]>([])
  const [knowledge, setKnowledge]     = useState<KnowledgeEntry[]>([])
  const [tasks, setTasks]             = useState<Task[]>([])
  const [loading, setLoading]         = useState(true)

  const [selectedId, setSelectedId]   = useState<string | null>(null)
  const [activeTab, setActiveTab]     = useState<Tab>('overview')
  const [showCreate, setShowCreate]   = useState(false)

  // Load all data from DB on mount
  useEffect(() => {
    Promise.all([
      fetch('/api/projects').then(r => r.json()),
      fetch('/api/agents').then(r => r.json()),
      fetch('/api/skills').then(r => r.json()),
      fetch('/api/hooks').then(r => r.json()),
      fetch('/api/knowledge').then(r => r.json()),
      fetch('/api/tasks').then(r => r.json()),
    ]).then(([p, a, s, h, k, t]) => {
      setProjects(p); setAgents(a); setSkills(s); setHooks(h); setKnowledge(k); setTasks(t)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])
  const [filter, setFilter]           = useState<string>('all')
  const [newProject, setNewProject]   = useState({ name: '', description: '', color: '#6366f1' })
  const [editProject, setEditProject] = useState<{ name: string; description: string; color: string } | null>(null)

  const selected = projects.find(p => p.id === selectedId) ?? null

  // ── project CRUD ──────────────────────────────────────────────────────────
  const handleCreate = async () => {
    if (!newProject.name.trim()) return
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newProject),
    })
    if (!res.ok) return
    const p: Project = await res.json()
    setProjects([p, ...projects])
    setNewProject({ name: '', description: '', color: '#6366f1' })
    setShowCreate(false)
    setSelectedId(p.id)
  }
  const deleteProject = async (id: string) => {
    if (!confirm('Delete this project?')) return
    await fetch(`/api/projects/${id}`, { method: 'DELETE' })
    setProjects(projects.filter(p => p.id !== id))
    if (selectedId === id) setSelectedId(null)
  }

  const saveProjectEdit = async () => {
    if (!selected || !editProject) return
    const res = await fetch(`/api/projects/${selected.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editProject),
    })
    if (!res.ok) return
    const updated: Project = await res.json()
    setProjects(projects.map(p => p.id === updated.id ? updated : p))
    setEditProject(null)
  }
  const toggleStatus = async (id: string) => {
    const p = projects.find(x => x.id === id)
    if (!p) return
    const next = p.status === 'active' ? 'archived' : p.status === 'archived' ? 'draft' : 'active'
    const res = await fetch(`/api/projects/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    })
    if (!res.ok) return
    const updated: Project = await res.json()
    setProjects(projects.map(x => x.id === id ? updated : x))
  }

  // ── helpers scoped to selected project ───────────────────────────────────
  const proj = selected
  const projAgents    = proj ? agents.filter(a => proj.agents.includes(a.id)) : []
  const projSkills    = proj ? skills.filter(s => proj.skills.includes(s.id)) : []
  const projHooks     = proj ? hooks.filter(h => proj.hooks.includes(h.id)) : []
  const projTasks     = proj ? tasks.filter(t => t.projectId === proj.id) : []
  const projKnowledge = proj ? knowledge.filter(k => k.projectId === proj.id) : []

  const filtered = filter === 'all' ? projects : projects.filter(p => p.status === filter)

  // ── task quick-trigger ───────────────────────────────────────────────────
  const triggerTask = async (id: string) => {
    await fetch(`/api/tasks/${id}/run`, { method: 'POST' })
    setTasks(tasks.map(t => t.id !== id ? t : {
      ...t, status: 'in-progress', lastRunAt: new Date().toISOString(),
    }))
  }

  // ── delete child from project ─────────────────────────────────────────────
  const removeAgent = async (agentId: string) => {
    const p = projects.find(x => x.id === proj!.id)!
    const updated = { ...p, agents: p.agents.filter(id => id !== agentId) }
    await fetch(`/api/projects/${proj!.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ agents: updated.agents }) })
    setProjects(projects.map(x => x.id === proj!.id ? updated : x))
  }
  const removeHook = async (hookId: string) => {
    const p = projects.find(x => x.id === proj!.id)!
    const updated = { ...p, hooks: p.hooks.filter(id => id !== hookId) }
    await fetch(`/api/projects/${proj!.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ hooks: updated.hooks }) })
    setProjects(projects.map(x => x.id === proj!.id ? updated : x))
    setHooks(hooks.map(h => h.id === hookId ? { ...h, projectId: null } : h))
  }
  const removeKb = (kbId: string) => {
    setKnowledge(knowledge.map(k => k.id === kbId ? { ...k, projectId: null } : k))
  }
  const deleteTask = async (id: string) => {
    setTasks(tasks.filter(t => t.id !== id))
  }

  if (loading) return (
    <div className="flex items-center justify-center h-48 text-slate-500 text-sm">Loading projects…</div>
  )

  return (
    <div className="flex gap-5 h-full">

      {/* ── LEFT: project list ─────────────────────────────────────────────── */}
      <div className="w-72 shrink-0 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-white">Projects</span>
          <button
            onClick={() => setShowCreate(!showCreate)}
            className="px-3 py-1 bg-accent hover:bg-accent-hover text-white text-xs font-medium rounded-lg transition-colors"
          >+ New</button>
        </div>

        {showCreate && (
          <div className="bg-surface-1 border border-accent/30 rounded-xl p-4 space-y-3">
            <input
              type="text" value={newProject.name}
              onChange={e => setNewProject({ ...newProject, name: e.target.value })}
              placeholder="Project name"
              className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
            />
            <textarea
              value={newProject.description}
              onChange={e => setNewProject({ ...newProject, description: e.target.value })}
              placeholder="Description"
              rows={2}
              className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50 resize-none"
            />
            <div className="flex gap-2">
              {['#6366f1','#22c55e','#f59e0b','#ef4444','#3b82f6','#ec4899'].map(c => (
                <button key={c} onClick={() => setNewProject({ ...newProject, color: c })}
                  className={`w-6 h-6 rounded-full border-2 transition-all ${newProject.color === c ? 'border-white scale-110' : 'border-transparent'}`}
                  style={{ backgroundColor: c }} />
              ))}
            </div>
            <div className="flex gap-2">
              <button onClick={handleCreate} className="flex-1 px-3 py-1.5 bg-accent text-white text-xs rounded-lg hover:bg-accent-hover transition-colors">Create</button>
              <button onClick={() => setShowCreate(false)} className="px-3 py-1.5 bg-surface-3 text-slate-400 text-xs rounded-lg hover:text-white transition-colors">Cancel</button>
            </div>
          </div>
        )}

        {/* Filter pills */}
        <div className="flex gap-1">
          {['all','active','draft','archived'].map(f => (
            <button key={f} onClick={() => setFilter(f)}
              className={`px-2 py-1 rounded text-[10px] font-medium transition-colors ${filter === f ? 'bg-accent/20 text-accent-hover border border-accent/30' : 'bg-surface-2 text-slate-500 border border-transparent hover:text-white'}`}>
              {f.charAt(0).toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>

        {/* Project cards */}
        <div className="space-y-2">
          {filtered.map(p => {
            const pTasks = tasks.filter(t => t.projectId === p.id)
            const done = pTasks.filter(t => t.status === 'done').length
            const isSelected = p.id === selectedId
            return (
              <button
                key={p.id}
                onClick={() => { setSelectedId(p.id); setActiveTab('overview') }}
                className={`w-full text-left p-3 rounded-xl border transition-all ${isSelected ? 'bg-accent/10 border-accent/40' : 'bg-surface-1 border-surface-3 hover:border-surface-4'}`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <div className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                  <span className="text-xs font-semibold text-white truncate">{p.name}</span>
                  <span className={`ml-auto px-1.5 py-0.5 rounded text-[10px] border ${statusColors[p.status]}`}>{p.status}</span>
                </div>
                <p className="text-[10px] text-slate-500 line-clamp-1 mb-2 ml-4">{p.description}</p>
                <div className="flex items-center gap-3 ml-4 text-[10px] text-slate-600">
                  <span>◎ {p.agents.length}</span>
                  <span>⚡ {p.skills.length}</span>
                  <span>⟡ {p.hooks.length}</span>
                  <span>✦ {done}/{pTasks.length}</span>
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* ── RIGHT: detail panel ────────────────────────────────────────────── */}
      <div className="flex-1 min-w-0">
        {!selected ? (
          <div className="h-full flex items-center justify-center text-slate-600">
            <div className="text-center">
              <span className="text-4xl block mb-3">◈</span>
              <p className="text-sm">Select a project to manage it</p>
            </div>
          </div>
        ) : (
          <div className="space-y-4">

            {/* Project header */}
            <div className="bg-surface-1 border border-surface-3 rounded-xl p-5">
              <div className="flex items-start justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-4 h-4 rounded-full mt-0.5" style={{ backgroundColor: selected.color }} />
                  <div>
                    <h2 className="text-lg font-bold text-white">{selected.name}</h2>
                    <p className="text-sm text-slate-500 mt-0.5">{selected.description}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`px-2 py-1 rounded text-xs border ${statusColors[selected.status]}`}>{selected.status}</span>
                  <button onClick={() => toggleStatus(selected.id)} className="px-3 py-1.5 text-xs bg-surface-3 text-slate-400 rounded-lg hover:text-white transition-colors">Toggle</button>
                  <button onClick={() => deleteProject(selected.id)} className="px-3 py-1.5 text-xs bg-danger/10 text-danger rounded-lg hover:bg-danger/20 transition-colors">Delete</button>
                </div>
              </div>

              {/* Summary counters */}
              <div className="mt-4 grid grid-cols-6 gap-3">
                {[
                  { icon: '◎', count: projAgents.length,    label: 'Agents',    tab: 'agents' },
                  { icon: '⚡', count: projSkills.length,    label: 'Skills',    tab: 'skills' },
                  { icon: '⟡', count: projHooks.length,     label: 'Hooks',     tab: 'hooks' },
                  { icon: '✦', count: projTasks.length,     label: 'Tasks',     tab: 'tasks' },
                  { icon: '◆', count: projKnowledge.length, label: 'Knowledge', tab: 'knowledge' },
                  { icon: '⚙', count: null,                 label: 'Settings',  tab: 'settings' },
                ].map(s => (
                  <button key={s.tab} onClick={() => setActiveTab(s.tab as Tab)}
                    className={`p-3 rounded-lg text-center transition-all ${activeTab === s.tab ? 'bg-accent/15 border border-accent/30' : 'bg-surface-2 border border-transparent hover:border-surface-4'}`}>
                    <div className="text-base">{s.icon}</div>
                    {s.count !== null && <div className="text-lg font-bold text-white">{s.count}</div>}
                    <div className="text-[10px] text-slate-500">{s.label}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Tab bar */}
            <div className="flex gap-1">
              {tabs.map(t => (
                <button key={t.key} onClick={() => setActiveTab(t.key)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${activeTab === t.key ? 'bg-accent/20 text-accent-hover border border-accent/30' : 'bg-surface-2 text-slate-400 hover:text-white border border-transparent'}`}>
                  <span>{t.icon}</span>{t.label}
                </button>
              ))}
            </div>

            {/* ── Tab content ─────────────────────────────────────────────── */}

            {/* OVERVIEW */}
            {activeTab === 'overview' && (
              <div className="grid grid-cols-2 gap-4">
                <div className="bg-surface-1 border border-surface-3 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Agents</h4>
                  {projAgents.length === 0 && <p className="text-xs text-slate-600">No agents assigned</p>}
                  {projAgents.map(a => (
                    <div key={a.id} className="flex items-center gap-2 p-2 bg-surface-2 rounded-lg">
                      <div className={`w-2 h-2 rounded-full ${a.status === 'active' ? 'bg-success animate-pulse' : 'bg-slate-600'}`} />
                      <span className="text-xs text-white flex-1">{a.name}</span>
                      <span className="text-[10px] text-slate-500">{a.model}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-surface-1 border border-surface-3 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Active Tasks</h4>
                  {projTasks.filter(t => t.status === 'in-progress' || t.status === 'blocked').length === 0 && (
                    <p className="text-xs text-slate-600">Nothing running</p>
                  )}
                  {projTasks.filter(t => t.status === 'in-progress' || t.status === 'blocked').map(t => (
                    <div key={t.id} className="flex items-center gap-2 p-2 bg-surface-2 rounded-lg">
                      <div className={`w-2 h-2 rounded-full shrink-0 ${priorityDot[t.priority]}`} />
                      <span className="text-xs text-white flex-1 truncate">{t.title}</span>
                      <span className={`text-[10px] ${taskStatusColor[t.status]}`}>{t.status}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-surface-1 border border-surface-3 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Hooks</h4>
                  {projHooks.length === 0 && <p className="text-xs text-slate-600">No hooks configured</p>}
                  {projHooks.map(h => (
                    <div key={h.id} className="flex items-center gap-2 p-2 bg-surface-2 rounded-lg">
                      <div className={`w-2 h-2 rounded-full ${h.enabled ? 'bg-success' : 'bg-slate-600'}`} />
                      <span className="text-xs text-white flex-1">{h.name}</span>
                      <span className="text-[10px] text-slate-500 font-mono">{h.type}</span>
                    </div>
                  ))}
                </div>
                <div className="bg-surface-1 border border-surface-3 rounded-xl p-4 space-y-3">
                  <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-widest">Knowledge Base</h4>
                  {projKnowledge.length === 0 && <p className="text-xs text-slate-600">No entries yet</p>}
                  {projKnowledge.map(k => (
                    <div key={k.id} className="p-2 bg-surface-2 rounded-lg">
                      <div className="text-xs text-white">{k.title}</div>
                      <div className="text-[10px] text-slate-500 mt-0.5">{k.category} · {k.tags.join(', ')}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* AGENTS */}
            {activeTab === 'agents' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">Agents assigned to <span className="text-white">{selected.name}</span></p>
                {projAgents.length === 0 && (
                  <div className="border-2 border-dashed border-surface-3 rounded-xl p-10 text-center text-slate-600 text-sm">No agents — go to the global Agents page to create one and assign it here.</div>
                )}
                {projAgents.map(a => (
                  <div key={a.id} className="bg-surface-1 border border-surface-3 rounded-xl p-4 flex items-start gap-4">
                    <div className={`mt-1 w-2.5 h-2.5 rounded-full shrink-0 ${a.status === 'active' ? 'bg-success animate-pulse' : 'bg-slate-600'}`} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold text-white">{a.name}</div>
                      <div className="text-xs text-slate-500">{a.provider} · {a.model}</div>
                      <p className="text-xs text-slate-500 mt-1">{a.description}</p>
                      <div className="flex gap-1 mt-2 flex-wrap">
                        {a.skills.map(sid => {
                          const s = skills.find(sk => sk.id === sid)
                          return s ? <span key={sid} className="px-1.5 py-0.5 bg-warning/10 text-warning text-[10px] rounded border border-warning/20">⚡ {s.name}</span> : null
                        })}
                      </div>
                    </div>
                    <button onClick={() => removeAgent(a.id)} className="text-[10px] px-2 py-1 bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors">Remove</button>
                  </div>
                ))}
              </div>
            )}

            {/* SKILLS */}
            {activeTab === 'skills' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">Skills active in <span className="text-white">{selected.name}</span></p>
                {projSkills.length === 0 && (
                  <div className="border-2 border-dashed border-surface-3 rounded-xl p-10 text-center text-slate-600 text-sm">No skills installed — visit the Skills marketplace to install.</div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  {projSkills.map(s => (
                    <div key={s.id} className="bg-surface-1 border border-surface-3 rounded-xl p-4">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-semibold text-white">{s.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 bg-success/20 text-success rounded border border-success/30">installed</span>
                      </div>
                      <p className="text-xs text-slate-500">{s.description}</p>
                      <code className="text-[10px] text-slate-600 font-mono mt-2 block truncate">{s.installCmd}</code>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* HOOKS */}
            {activeTab === 'hooks' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">Automation hooks for <span className="text-white">{selected.name}</span></p>
                {projHooks.length === 0 && (
                  <div className="border-2 border-dashed border-surface-3 rounded-xl p-10 text-center text-slate-600 text-sm">No hooks — go to the Hooks page to create one.</div>
                )}
                {projHooks.map(h => (
                  <div key={h.id} className="bg-surface-1 border border-surface-3 rounded-xl p-4">
                    <div className="flex items-center gap-3 mb-2">
                      <div className={`w-8 h-4 rounded-full relative transition-colors ${h.enabled ? 'bg-success' : 'bg-surface-4'}`}>
                        <div className={`absolute top-0.5 w-3 h-3 rounded-full bg-white transition-transform ${h.enabled ? 'left-4' : 'left-0.5'}`} />
                      </div>
                      <span className="text-sm font-semibold text-white">{h.name}</span>
                      <span className="ml-auto text-[10px] px-1.5 py-0.5 bg-accent/10 text-accent-hover rounded">{h.type}</span>
                    </div>
                    <p className="text-xs text-slate-500 mb-2">{h.description}</p>
                    <div className="flex gap-4 text-xs">
                      <span><span className="text-slate-600">Trigger: </span><code className="text-slate-300">{h.trigger}</code></span>
                      <span><span className="text-slate-600">Action: </span><code className="text-slate-300">{h.action}</code></span>
                    </div>
                    <div className="mt-2">
                      <button onClick={() => removeHook(h.id)} className="text-[10px] px-2 py-1 bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors">Remove from project</button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* TASKS */}
            {activeTab === 'tasks' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">Tasks belonging to <span className="text-white">{selected.name}</span></p>
                {projTasks.length === 0 && (
                  <div className="border-2 border-dashed border-surface-3 rounded-xl p-10 text-center text-slate-600 text-sm">No tasks — go to the Tasks board to create one.</div>
                )}
                {projTasks.map(t => {
                  const agent = agents.find(a => a.id === t.agentId)
                  return (
                    <div key={t.id} className="bg-surface-1 border border-surface-3 rounded-xl p-4">
                      <div className="flex items-start gap-3">
                        <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${priorityDot[t.priority]}`} />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-sm font-semibold text-white">{t.title}</span>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded ${taskStatusColor[t.status]} bg-surface-3`}>{t.status}</span>
                            {/* run-mode badge */}
                            <span className="ml-auto text-[10px] px-1.5 py-0.5 bg-surface-3 text-slate-400 rounded font-mono">
                              {runModeIcon[t.runMode]} {t.runMode}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mb-2">{t.description}</p>

                          {/* cron */}
                          {t.runMode === 'scheduled' && t.cronExpression && (
                            <div className="text-[10px] text-info font-mono mb-2">
                              ⏱ cron: {t.cronExpression}
                              {t.nextRunAt && <span className="text-slate-500 ml-2">next: {new Date(t.nextRunAt).toLocaleString()}</span>}
                            </div>
                          )}

                          {/* last run log */}
                          {t.runLog.length > 0 && (
                            <div className="bg-surface-0 rounded-lg p-2 mb-2 space-y-0.5 max-h-20 overflow-y-auto">
                              {t.runLog.map((line, i) => (
                                <div key={i} className="text-[10px] font-mono text-slate-500">{line}</div>
                              ))}
                            </div>
                          )}

                          <div className="flex items-center gap-2 mt-2">
                            {agent && <span className="text-[10px] text-slate-500">◎ {agent.name}</span>}
                            {t.dueDate && (
                              <span className={`text-[10px] ${new Date(t.dueDate) < new Date() ? 'text-danger' : 'text-slate-500'}`}>
                                ⏱ due {new Date(t.dueDate).toLocaleDateString()}
                              </span>
                            )}
                            {t.tags.map(tag => (
                              <span key={tag} className="text-[10px] px-1.5 py-0.5 bg-surface-3 text-slate-500 rounded">{tag}</span>
                            ))}
                          </div>
                        </div>
                        <div className="flex gap-1 shrink-0">
                          {t.status !== 'in-progress' && t.status !== 'done' && (
                            <button onClick={() => triggerTask(t.id)} className="px-2 py-1 text-[10px] bg-accent/20 text-accent-hover rounded border border-accent/30 hover:bg-accent/30 transition-colors">▶ Run</button>
                          )}
                          <button onClick={() => deleteTask(t.id)} className="px-2 py-1 text-[10px] bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors">✕</button>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            {/* KNOWLEDGE */}
            {activeTab === 'knowledge' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500">
                  The knowledge base is the <span className="text-white font-medium">persistent memory</span> of this project —
                  concepts, decisions, sources, and agent-compiled summaries are stored here so context is never lost between sessions.
                </p>
                {projKnowledge.length === 0 && (
                  <div className="border-2 border-dashed border-surface-3 rounded-xl p-10 text-center text-slate-600 text-sm">No knowledge entries for this project. Go to the Knowledge Base page to create one.</div>
                )}
                {projKnowledge.map(k => (
                  <div key={k.id} className="bg-surface-1 border border-surface-3 rounded-xl p-4">
                    <div className="flex items-start justify-between mb-2">
                      <div>
                        <span className="text-sm font-semibold text-white">{k.title}</span>
                        <span className="ml-2 text-[10px] px-1.5 py-0.5 bg-accent/10 text-accent-hover rounded">{k.category}</span>
                      </div>
                      <button onClick={() => removeKb(k.id)} className="text-[10px] px-2 py-1 bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors">Unlink</button>
                    </div>
                    <p className="text-xs text-slate-500 line-clamp-3 font-mono">{k.content.slice(0, 200)}…</p>
                    <div className="flex gap-1 mt-2 flex-wrap">
                      {k.tags.map(tag => <span key={tag} className="text-[10px] px-1.5 py-0.5 bg-surface-3 text-slate-500 rounded">{tag}</span>)}
                    </div>
                    <div className="text-[10px] text-slate-600 mt-2">Updated {new Date(k.updatedAt).toLocaleDateString()}</div>
                  </div>
                ))}
              </div>
            )}

            {/* SETTINGS */}
            {activeTab === 'settings' && (
              <div className="space-y-4 max-w-xl">
                <div className="bg-surface-1 border border-surface-3 rounded-xl p-5 space-y-4">
                  <h4 className="text-sm font-semibold text-white">Project Settings</h4>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block">Name</label>
                    <input
                      value={editProject?.name ?? selected.name}
                      onChange={e => setEditProject({ ...(editProject ?? { name: selected.name, description: selected.description, color: selected.color }), name: e.target.value })}
                      className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block">Description</label>
                    <textarea
                      value={editProject?.description ?? selected.description}
                      onChange={e => setEditProject({ ...(editProject ?? { name: selected.name, description: selected.description, color: selected.color }), description: e.target.value })}
                      rows={3} className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50 resize-none" />
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 mb-2 block">Color</label>
                    <div className="flex gap-2">
                      {['#6366f1','#22c55e','#f59e0b','#ef4444','#3b82f6','#ec4899'].map(c => (
                        <button key={c}
                          onClick={() => setEditProject({ ...(editProject ?? { name: selected.name, description: selected.description, color: selected.color }), color: c })}
                          className={`w-8 h-8 rounded-full border-2 transition-transform ${(editProject?.color ?? selected.color) === c ? 'border-white scale-110' : 'border-transparent'}`}
                          style={{ backgroundColor: c }} />
                      ))}
                    </div>
                  </div>
                  <div>
                    <label className="text-xs text-slate-400 mb-1 block">Status</label>
                    <div className="flex gap-2">
                      {(['active','draft','archived'] as const).map(s => (
                        <button key={s} onClick={() => toggleStatus(selected.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs border transition-colors ${selected.status === s ? statusColors[s] : 'bg-surface-2 text-slate-500 border-transparent hover:text-white'}`}>
                          {s}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button
                    onClick={saveProjectEdit}
                    disabled={!editProject}
                    className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed">
                    Save Changes
                  </button>
                </div>
                <div className="bg-surface-1 border border-danger/30 rounded-xl p-5">
                  <h4 className="text-sm font-semibold text-danger mb-3">Danger Zone</h4>
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-sm text-white">Delete Project</div>
                      <div className="text-xs text-slate-500">Permanently remove this project and unlink all its resources.</div>
                    </div>
                    <button onClick={() => deleteProject(selected.id)} className="px-3 py-1.5 bg-danger/10 text-danger text-xs rounded-lg border border-danger/30 hover:bg-danger/20 transition-colors">Delete</button>
                  </div>
                </div>
              </div>
            )}

          </div>
        )}
      </div>
    </div>
  )
}

