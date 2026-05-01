'use client'

import { useState, useEffect, useRef, useCallback } from 'react'
import type { Task, Project, Agent, Team, WorkflowRun, Message, Suggestion } from '@/lib/types'

// ── Display config ──────────────────────────────────────────────────────────────

const columns: { key: Task['status']; label: string; color: string; bg: string; border: string }[] = [
  { key: 'backlog',     label: 'Backlog',     color: 'text-slate-400',    bg: 'bg-slate-500/10', border: 'border-slate-500/20' },
  { key: 'todo',        label: 'To Do',       color: 'text-info',         bg: 'bg-info/10',       border: 'border-info/20' },
  { key: 'in-progress', label: 'In Progress', color: 'text-accent-hover', bg: 'bg-accent/10',     border: 'border-accent/20' },
  { key: 'blocked',     label: 'Blocked',     color: 'text-danger',       bg: 'bg-danger/10',     border: 'border-danger/20' },
  { key: 'done',        label: 'Done',        color: 'text-success',      bg: 'bg-success/10',    border: 'border-success/20' },
]

const priorityConfig: Record<Task['priority'], { label: string; color: string; dot: string }> = {
  low:      { label: 'Low',      color: 'text-slate-400', dot: 'bg-slate-400' },
  medium:   { label: 'Medium',   color: 'text-info',      dot: 'bg-info' },
  high:     { label: 'High',     color: 'text-warning',   dot: 'bg-warning' },
  critical: { label: 'Critical', color: 'text-danger',    dot: 'bg-danger animate-pulse' },
}

const runModeConfig: Record<Task['runMode'], { icon: string; color: string; label: string }> = {
  manual:    { icon: '▶',  color: 'text-slate-400', label: 'Manual' },
  immediate: { icon: '⚡', color: 'text-warning',   label: 'Immediate' },
  scheduled: { icon: '⏱', color: 'text-info',      label: 'Scheduled' },
}

const wfStatusConfig: Record<WorkflowRun['status'], { color: string; bg: string; label: string }> = {
  running:           { color: 'text-accent-hover', bg: 'bg-accent/10',  label: 'Running' },
  awaiting_approval: { color: 'text-warning',      bg: 'bg-warning/10', label: 'Awaiting approval' },
  done:              { color: 'text-success',      bg: 'bg-success/10', label: 'Done' },
  rejected:          { color: 'text-danger',       bg: 'bg-danger/10',  label: 'Rejected' },
  error:             { color: 'text-danger',       bg: 'bg-danger/10',  label: 'Error' },
}

const CRON_PRESETS = [
  { label: 'Every hour',     value: '0 * * * *' },
  { label: 'Every 6h',       value: '0 */6 * * *' },
  { label: 'Daily 9am',      value: '0 9 * * *' },
  { label: 'Daily midnight', value: '0 0 * * *' },
  { label: 'Mon 9am',        value: '0 9 * * 1' },
  { label: 'Custom',         value: 'custom' },
]

function formatDue(dueDate: string | null): string {
  if (!dueDate) return ''
  const diff = new Date(dueDate).getTime() - Date.now()
  const days = Math.ceil(diff / 86400000)
  if (days < 0) return `${Math.abs(days)}d overdue`
  if (days === 0) return 'due today'
  if (days === 1) return 'due tomorrow'
  return `due in ${days}d`
}

function formatTime(iso: string | null | number): string {
  if (!iso) return '—'
  const d = typeof iso === 'number' ? new Date(iso * 1000) : new Date(iso)
  return d.toLocaleString()
}

// ── Page ────────────────────────────────────────────────────────────────────────

export default function TasksPage() {
  const [tasks, setTasks]         = useState<Task[]>([])
  const [projects, setProjects]   = useState<Project[]>([])
  const [agents, setAgents]       = useState<Agent[]>([])
  const [teams, setTeams]         = useState<Team[]>([])
  const [loading, setLoading]     = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [filterProject, setFilterProject]   = useState<string>('all')
  const [filterPriority, setFilterPriority] = useState<string>('all')
  const [filterRunMode, setFilterRunMode]   = useState<string>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Live streaming logs per task: taskId -> string[]
  const [liveLogs, setLiveLogs]   = useState<Record<string, string[]>>({})
  const [running, setRunning]     = useState<Set<string>>(new Set())
  const esRefs = useRef<Record<string, EventSource>>({})

  const [newTask, setNewTask] = useState({
    title: '', description: '',
    priority: 'medium' as Task['priority'],
    projectId: '', dueDate: '', tags: '',
    runMode: 'manual' as Task['runMode'],
    cronPreset: '0 */6 * * *', cronCustom: '',
  })

  const resolvedCron = newTask.cronPreset === 'custom' ? newTask.cronCustom : newTask.cronPreset

  useEffect(() => {
    Promise.all([
      fetch('/api/tasks').then(r => r.json()),
      fetch('/api/projects').then(r => r.json()),
      fetch('/api/agents').then(r => r.json()),
      fetch('/api/teams').then(r => r.json()).catch(() => []),
    ])
      .then(([t, p, a, tm]) => {
        setTasks(t); setProjects(p); setAgents(a); setTeams(tm); setLoading(false)
      })
      .catch(() => setLoading(false))
  }, [])

  useEffect(() => {
    const refs = esRefs.current
    return () => { Object.values(refs).forEach(es => es.close()) }
  }, [])

  const refreshTasks = useCallback(() => {
    fetch('/api/tasks').then(r => r.json()).then((data: Task[]) => setTasks(data))
  }, [])

  const triggerTask = async (id: string) => {
    if (running.has(id)) return
    setTasks(prev => prev.map(t => t.id !== id ? t : {
      ...t, status: 'in-progress', lastRunAt: new Date().toISOString()
    }))
    setLiveLogs(prev => ({ ...prev, [id]: [] }))
    setRunning(prev => new Set(Array.from(prev).concat(id)))

    const res  = await fetch(`/api/tasks/${id}/run`, { method: 'POST' })
    const data = await res.json()
    if (!res.ok) {
      setRunning(prev => { const s = new Set(prev); s.delete(id); return s })
      return
    }
    const runId: number = data.runId

    const es = new EventSource(`/api/tasks/${id}/stream?runId=${runId}`)
    esRefs.current[id] = es
    es.onmessage = (e) => {
      const msg = JSON.parse(e.data)
      if (msg.lines) {
        setLiveLogs(prev => ({ ...prev, [id]: [...(prev[id] || []), ...msg.lines] }))
      }
      if (msg.done) {
        es.close()
        delete esRefs.current[id]
        setRunning(prev => { const s = new Set(prev); s.delete(id); return s })
        refreshTasks()
      }
    }
    es.onerror = () => {
      es.close()
      delete esRefs.current[id]
      setRunning(prev => { const s = new Set(prev); s.delete(id); return s })
      refreshTasks()
    }
  }

  const moveTask = async (id: string, status: Task['status']) => {
    setTasks(prev => prev.map(t => t.id !== id ? t : { ...t, status, updatedAt: new Date().toISOString() }))
    await fetch(`/api/tasks/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    })
  }

  const deleteTask = async (id: string) => {
    if (!confirm('Delete this task? This cannot be undone.')) return
    setTasks(prev => prev.filter(t => t.id !== id))
    if (selectedId === id) setSelectedId(null)
    await fetch(`/api/tasks/${id}`, { method: 'DELETE' })
  }

  const handleCreate = async () => {
    if (!newTask.title.trim()) return
    const isScheduled = newTask.runMode === 'scheduled'
    const body = {
      title: newTask.title.trim(),
      description: newTask.description.trim(),
      priority: newTask.priority,
      projectId: newTask.projectId || null,
      dueDate: newTask.dueDate ? new Date(newTask.dueDate).toISOString() : null,
      tags: newTask.tags.split(',').map((t: string) => t.trim()).filter(Boolean),
      runMode: newTask.runMode,
      cronExpression: isScheduled ? resolvedCron : null,
    }
    const res  = await fetch('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    const task = await res.json()
    setTasks(prev => [task, ...prev])
    setNewTask({ title: '', description: '', priority: 'medium', projectId: '', dueDate: '', tags: '', runMode: 'manual', cronPreset: '0 */6 * * *', cronCustom: '' })
    setShowCreate(false)
    if (newTask.runMode === 'immediate') {
      setTimeout(() => triggerTask(task.id), 200)
    }
  }

  const filtered = tasks.filter(t => {
    if (filterProject  !== 'all' && t.projectId !== filterProject) return false
    if (filterPriority !== 'all' && t.priority  !== filterPriority) return false
    if (filterRunMode  !== 'all' && t.runMode   !== filterRunMode)  return false
    return true
  })

  const selectedTask = tasks.find(t => t.id === selectedId) || null

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Tasks</h1>
          <p className="text-sm text-slate-500 mt-1">
            {tasks.filter(t => t.status === 'in-progress').length} running
            &nbsp;·&nbsp;{tasks.filter(t => t.status === 'blocked').length} blocked
            &nbsp;·&nbsp;{tasks.filter(t => t.status === 'done').length}/{tasks.length} done
            &nbsp;·&nbsp;{tasks.filter(t => t.runMode === 'scheduled').length} scheduled
            {running.size > 0 && (
              <span className="ml-2 inline-flex items-center gap-1 text-accent-hover">
                <span className="w-1.5 h-1.5 bg-accent rounded-full animate-pulse" />
                {running.size} executing
              </span>
            )}
          </p>
        </div>
        <button onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm font-medium rounded-lg transition-colors">
          + New Task
        </button>
      </div>

      {/* Create form */}
      {showCreate && (
        <div className="bg-surface-1 border border-accent/30 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Create New Task</h3>
          <div className="grid grid-cols-3 gap-4">
            <div className="col-span-2">
              <label className="text-xs text-slate-400 mb-1 block">Title</label>
              <input type="text" value={newTask.title} onChange={e => setNewTask({...newTask, title: e.target.value})}
                placeholder="What needs to be done?"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Priority</label>
              <select value={newTask.priority} onChange={e => setNewTask({...newTask, priority: e.target.value as Task['priority']})}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50">
                {Object.entries(priorityConfig).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
              </select>
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Description</label>
            <textarea value={newTask.description} onChange={e => setNewTask({...newTask, description: e.target.value})}
              placeholder="Details, context, acceptance criteria..." rows={2}
              className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50 resize-none" />
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-2 block">Execution Mode</label>
            <div className="flex gap-2 mb-2">
              {(['manual','immediate','scheduled'] as Task['runMode'][]).map(mode => {
                const m = runModeConfig[mode]
                return (
                  <button key={mode} onClick={() => setNewTask({...newTask, runMode: mode})}
                    className={`flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border transition-all ${newTask.runMode===mode ? 'bg-accent/20 text-accent-hover border-accent/40' : 'bg-surface-2 text-slate-400 border-transparent hover:text-white'}`}>
                    <span>{m.icon}</span>{m.label}
                  </button>
                )
              })}
            </div>
            <p className="text-xs text-slate-500">
              {newTask.runMode==='manual'    && 'Stays in "To Do" until you manually trigger it.'}
              {newTask.runMode==='immediate' && 'Triggers the agent immediately after creation.'}
              {newTask.runMode==='scheduled' && 'Runs automatically on the cron schedule below.'}
            </p>
          </div>
          {newTask.runMode === 'scheduled' && (
            <div className="bg-surface-2 border border-info/20 rounded-xl p-4 space-y-3">
              <label className="text-xs text-slate-400 block font-medium">⏱ Cron Schedule</label>
              <div className="flex gap-2 flex-wrap">
                {CRON_PRESETS.map(p => (
                  <button key={p.value} onClick={() => setNewTask({...newTask, cronPreset: p.value})}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${newTask.cronPreset===p.value ? 'bg-info/20 text-info border-info/40' : 'bg-surface-3 text-slate-400 border-transparent hover:text-white'}`}>
                    {p.label}
                  </button>
                ))}
              </div>
              {newTask.cronPreset === 'custom' && (
                <input type="text" value={newTask.cronCustom} onChange={e => setNewTask({...newTask, cronCustom: e.target.value})}
                  placeholder="e.g. 0 9 * * 1"
                  className="w-full bg-surface-3 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-info/50" />
              )}
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-slate-500">Expression:</span>
                <code className="text-[10px] text-info font-mono">{resolvedCron}</code>
              </div>
            </div>
          )}
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Project</label>
              <select value={newTask.projectId} onChange={e => setNewTask({...newTask, projectId: e.target.value})}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50">
                <option value="">No project</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Due Date</label>
              <input type="date" value={newTask.dueDate} onChange={e => setNewTask({...newTask, dueDate: e.target.value})}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Tags</label>
              <input type="text" value={newTask.tags} onChange={e => setNewTask({...newTask, tags: e.target.value})}
                placeholder="tag1, tag2"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50" />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">
              {newTask.runMode==='immediate' ? '⚡ Create & Run Now' : newTask.runMode==='scheduled' ? '⏱ Create & Schedule' : 'Create Task'}
            </button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">Cancel</button>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex gap-1 flex-wrap">
          <button onClick={() => setFilterProject('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterProject==='all' ? 'bg-accent/20 text-accent-hover border border-accent/30' : 'bg-surface-2 text-slate-400 hover:text-white border border-transparent'}`}>
            All Projects
          </button>
          {projects.map(p => (
            <button key={p.id} onClick={() => setFilterProject(p.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${filterProject===p.id ? 'bg-accent/20 text-accent-hover border border-accent/30' : 'bg-surface-2 text-slate-400 hover:text-white border border-transparent'}`}>
              <span className="w-2 h-2 rounded-full" style={{backgroundColor: p.color}} />{p.name}
            </button>
          ))}
        </div>
        <div className="h-4 w-px bg-surface-4" />
        <div className="flex gap-1">
          {['all','critical','high','medium','low'].map(p => (
            <button key={p} onClick={() => setFilterPriority(p)}
              className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterPriority===p ? 'bg-accent/20 text-accent-hover border border-accent/30' : 'bg-surface-2 text-slate-400 hover:text-white border border-transparent'}`}>
              {p==='all' ? 'All' : p.charAt(0).toUpperCase()+p.slice(1)}
            </button>
          ))}
        </div>
        <div className="h-4 w-px bg-surface-4" />
        <div className="flex gap-1">
          {['all','manual','immediate','scheduled'].map(m => (
            <button key={m} onClick={() => setFilterRunMode(m)}
              className={`px-2 py-1.5 rounded-lg text-xs font-medium transition-colors ${filterRunMode===m ? 'bg-accent/20 text-accent-hover border border-accent/30' : 'bg-surface-2 text-slate-400 hover:text-white border border-transparent'}`}>
              {m==='all' ? 'All Modes' : `${runModeConfig[m as Task['runMode']].icon} ${runModeConfig[m as Task['runMode']].label}`}
            </button>
          ))}
        </div>
      </div>

      {/* Kanban board — clean cards, click to open detail drawer */}
      {loading ? (
        <div className="flex items-center justify-center h-40">
          <span className="text-slate-500 text-sm">Loading tasks...</span>
        </div>
      ) : (
        <div className="grid grid-cols-5 gap-4 min-h-[500px]">
          {columns.map(col => {
            const colTasks = filtered.filter(t => t.status === col.key)
            return (
              <div key={col.key} className="flex flex-col">
                <div className={`flex items-center justify-between px-3 py-2 rounded-lg mb-3 ${col.bg} border ${col.border}`}>
                  <span className={`text-xs font-semibold ${col.color}`}>{col.label}</span>
                  <span className={`text-xs font-mono ${col.color}`}>{colTasks.length}</span>
                </div>
                <div className="flex-1 space-y-2">
                  {colTasks.map(task => {
                    const project  = projects.find(p => p.id === task.projectId)
                    const pri      = priorityConfig[task.priority]
                    const rm       = runModeConfig[task.runMode]
                    const overdue  = task.dueDate && new Date(task.dueDate) < new Date()
                    const isRunning = running.has(task.id)
                    const isSelected = selectedId === task.id
                    return (
                      <button
                        key={task.id}
                        onClick={() => setSelectedId(task.id)}
                        type="button"
                        className={`w-full text-left bg-surface-1 border rounded-xl p-3 transition-all hover:border-accent/40 hover:bg-surface-2 ${
                          isRunning ? 'border-accent/60 ring-1 ring-accent/30' :
                          isSelected ? 'border-accent/50 ring-1 ring-accent/20' :
                          'border-surface-3'
                        }`}
                      >
                        <div className="flex items-start gap-2 mb-2">
                          <div className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${isRunning ? 'bg-accent animate-pulse' : pri.dot}`} />
                          <h4 className="text-xs font-medium text-white leading-relaxed flex-1">{task.title}</h4>
                          <span className={`text-[10px] shrink-0 ${rm.color}`} title={rm.label}>{rm.icon}</span>
                        </div>
                        <div className="ml-4 space-y-1">
                          {project && (
                            <div className="flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full" style={{backgroundColor: project.color}} />
                              <span className="text-[10px] text-slate-500 truncate">{project.name}</span>
                            </div>
                          )}
                          {task.dueDate && (
                            <div className={`text-[10px] font-medium ${overdue ? 'text-danger' : 'text-slate-500'}`}>
                              {formatDue(task.dueDate)}
                            </div>
                          )}
                          {task.runMode === 'scheduled' && task.cronExpression && (
                            <div className="text-[10px] font-mono text-info truncate">⏱ {task.cronExpression}</div>
                          )}
                          {task.tags && task.tags.length > 0 && (
                            <div className="flex gap-1 flex-wrap pt-1">
                              {task.tags.slice(0, 3).map(tag => (
                                <span key={tag} className="px-1.5 py-0.5 bg-surface-3 text-slate-500 text-[10px] rounded">{tag}</span>
                              ))}
                            </div>
                          )}
                          {isRunning && (
                            <div className="flex items-center gap-1.5 pt-1">
                              <span className="w-1.5 h-1.5 bg-accent rounded-full animate-pulse" />
                              <span className="text-[10px] text-accent-hover font-medium">executing…</span>
                            </div>
                          )}
                        </div>
                      </button>
                    )
                  })}
                  {colTasks.length === 0 && (
                    <div className="border-2 border-dashed border-surface-3 rounded-xl h-20 flex items-center justify-center">
                      <span className="text-xs text-slate-700">empty</span>
                    </div>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Detail Drawer */}
      {selectedTask && (
        <TaskDetailDrawer
          task={selectedTask}
          projects={projects}
          agents={agents}
          teams={teams}
          isRunning={running.has(selectedTask.id)}
          liveLog={liveLogs[selectedTask.id] || []}
          onClose={() => setSelectedId(null)}
          onTrigger={() => triggerTask(selectedTask.id)}
          onMove={(s) => moveTask(selectedTask.id, s)}
          onDelete={() => deleteTask(selectedTask.id)}
          onPatch={async (patch) => {
            setTasks(prev => prev.map(t => t.id !== selectedTask.id ? t : { ...t, ...patch }))
            await fetch(`/api/tasks/${selectedTask.id}`, {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(patch),
            })
            refreshTasks()
          }}
        />
      )}
    </div>
  )
}

// ── Detail Drawer ───────────────────────────────────────────────────────────────

function TaskDetailDrawer({
  task, projects, agents, teams, isRunning, liveLog,
  onClose, onTrigger, onMove, onDelete, onPatch,
}: {
  task: Task
  projects: Project[]
  agents: Agent[]
  teams: Team[]
  isRunning: boolean
  liveLog: string[]
  onClose: () => void
  onTrigger: () => void
  onMove: (s: Task['status']) => void
  onDelete: () => void
  onPatch: (patch: Partial<Task>) => Promise<void>
}) {
  const project = projects.find(p => p.id === task.projectId)
  const agent   = agents.find(a => a.id === task.agentId)
  const pri     = priorityConfig[task.priority]
  const rm      = runModeConfig[task.runMode]

  const [editing, setEditing]       = useState(false)
  const [editTitle, setEditTitle]   = useState(task.title)
  const [editDesc, setEditDesc]     = useState(task.description)
  const [editPriority, setEditPriority] = useState<Task['priority']>(task.priority)
  const [editAgent, setEditAgent]   = useState<string>(task.agentId || '')

  const [wfRuns, setWfRuns]         = useState<WorkflowRun[]>([])
  const [activeRunId, setActiveRunId] = useState<number | null>(null)
  const [runDetail, setRunDetail]   = useState<{ run: WorkflowRun; messages: Message[]; suggestions: Suggestion[] } | null>(null)
  const [feedbackBySugg, setFeedback] = useState<Record<number, string>>({})
  const [selectedTeamId, setSelectedTeamId] = useState<string>('')

  // Refresh fields when task changes
  useEffect(() => {
    setEditTitle(task.title); setEditDesc(task.description)
    setEditPriority(task.priority); setEditAgent(task.agentId || '')
    setEditing(false)
  }, [task.id])  // eslint-disable-line react-hooks/exhaustive-deps

  // Load workflow runs for the task
  const loadRuns = useCallback(async () => {
    const res = await fetch(`/api/tasks/${task.id}/workflow`).catch(() => null)
    if (!res || !res.ok) return
    const runs: WorkflowRun[] = await res.json()
    setWfRuns(runs)
    if (runs.length > 0 && !activeRunId) setActiveRunId(runs[0].id)
  }, [task.id, activeRunId])

  useEffect(() => { loadRuns() }, [loadRuns])

  // Poll active workflow run every 2s if not finished
  useEffect(() => {
    if (!activeRunId) { setRunDetail(null); return }
    let stop = false
    const tick = async () => {
      const res = await fetch(`/api/workflows/${activeRunId}`).catch(() => null)
      if (!res || !res.ok || stop) return
      const data = await res.json()
      setRunDetail(data)
      if (data.run.status === 'running' || data.run.status === 'awaiting_approval') {
        setTimeout(tick, 2000)
      }
    }
    tick()
    return () => { stop = true }
  }, [activeRunId])

  const startWorkflow = async () => {
    const res = await fetch(`/api/tasks/${task.id}/workflow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(selectedTeamId ? { teamId: selectedTeamId } : {}),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({}))
      alert(`Could not start workflow: ${err.error || res.statusText}`)
      return
    }
    const { runId } = await res.json()
    setActiveRunId(runId)
    loadRuns()
  }

  const resolveSuggestion = async (id: number, decision: 'approved' | 'rejected' | 'revised') => {
    const feedback = feedbackBySugg[id] || undefined
    await fetch(`/api/suggestions/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, feedback }),
    })
    setFeedback(prev => { const n = { ...prev }; delete n[id]; return n })
    // refetch immediately
    if (activeRunId) {
      const res = await fetch(`/api/workflows/${activeRunId}`).catch(() => null)
      if (res && res.ok) setRunDetail(await res.json())
    }
  }

  const saveEdits = async () => {
    await onPatch({
      title: editTitle.trim() || task.title,
      description: editDesc.trim(),
      priority: editPriority,
      agentId: editAgent || null,
    })
    setEditing(false)
  }

  const allLogs = liveLog.length > 0 ? liveLog : (task.runLog || [])

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
        onClick={onClose}
      />
      {/* Drawer */}
      <aside className="fixed right-0 top-0 h-full w-full max-w-2xl bg-surface-1 border-l border-surface-3 z-50 overflow-y-auto shadow-2xl">
        {/* Header */}
        <div className="sticky top-0 bg-surface-1 border-b border-surface-3 px-6 py-4 flex items-start justify-between gap-4 z-10">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1 flex-wrap">
              <span className={`w-2 h-2 rounded-full ${pri.dot}`} />
              <span className={`text-[10px] uppercase font-semibold ${pri.color}`}>{pri.label}</span>
              <span className="text-slate-700">·</span>
              <span className={`text-[10px] ${rm.color}`}>{rm.icon} {rm.label}</span>
              <span className="text-slate-700">·</span>
              <span className="text-[10px] text-slate-500 capitalize">{task.status.replace('-', ' ')}</span>
            </div>
            {editing ? (
              <input
                value={editTitle}
                onChange={e => setEditTitle(e.target.value)}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-base font-semibold text-white focus:outline-none focus:border-accent/50"
              />
            ) : (
              <h2 className="text-lg font-bold text-white leading-tight">{task.title}</h2>
            )}
          </div>
          <button onClick={onClose} aria-label="Close"
            className="text-slate-500 hover:text-white text-xl px-2 -mt-1">×</button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6">
          {/* Action bar */}
          <div className="flex flex-wrap gap-2">
            {!isRunning && task.status !== 'done' && (
              <button onClick={onTrigger}
                className="px-3 py-1.5 bg-accent hover:bg-accent-hover text-white text-xs font-medium rounded-lg transition-colors">
                ▶ Run now
              </button>
            )}
            {isRunning && (
              <span className="px-3 py-1.5 bg-accent/20 text-accent-hover text-xs font-medium rounded-lg border border-accent/30 inline-flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 bg-accent rounded-full animate-pulse" />
                Executing…
              </span>
            )}
            {task.status !== 'done' && (
              <button onClick={() => onMove('done')}
                className="px-3 py-1.5 bg-success/15 hover:bg-success/25 text-success text-xs font-medium rounded-lg border border-success/30 transition-colors">
                ✓ Mark done
              </button>
            )}
            {task.status !== 'blocked' && task.status !== 'done' && (
              <button onClick={() => onMove('blocked')}
                className="px-3 py-1.5 bg-danger/10 hover:bg-danger/20 text-danger text-xs font-medium rounded-lg border border-danger/20 transition-colors">
                ⛔ Block
              </button>
            )}
            {task.status !== 'todo' && task.status !== 'done' && (
              <button onClick={() => onMove('todo')}
                className="px-3 py-1.5 bg-info/10 hover:bg-info/20 text-info text-xs font-medium rounded-lg border border-info/20 transition-colors">
                ↺ Reopen
              </button>
            )}
            <div className="ml-auto flex gap-2">
              {!editing ? (
                <button onClick={() => setEditing(true)}
                  className="px-3 py-1.5 bg-surface-2 hover:bg-surface-3 text-slate-300 text-xs rounded-lg transition-colors">
                  ✎ Edit
                </button>
              ) : (
                <>
                  <button onClick={saveEdits}
                    className="px-3 py-1.5 bg-accent hover:bg-accent-hover text-white text-xs rounded-lg transition-colors">
                    Save
                  </button>
                  <button onClick={() => setEditing(false)}
                    className="px-3 py-1.5 bg-surface-2 text-slate-400 text-xs rounded-lg hover:text-white transition-colors">
                    Cancel
                  </button>
                </>
              )}
              <button onClick={onDelete}
                className="px-3 py-1.5 bg-danger/10 hover:bg-danger/20 text-danger text-xs rounded-lg border border-danger/20 transition-colors">
                Delete
              </button>
            </div>
          </div>

          {/* Description */}
          <section>
            <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Description</h3>
            {editing ? (
              <textarea value={editDesc} onChange={e => setEditDesc(e.target.value)} rows={4}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50 resize-none" />
            ) : (
              <p className="text-sm text-slate-300 whitespace-pre-wrap leading-relaxed">
                {task.description || <span className="text-slate-600 italic">No description</span>}
              </p>
            )}
          </section>

          {/* Metadata */}
          <section className="grid grid-cols-2 gap-4">
            <div>
              <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Project</h3>
              {project ? (
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <span className="w-2 h-2 rounded-full" style={{backgroundColor: project.color}} />
                  {project.name}
                </div>
              ) : <span className="text-sm text-slate-600 italic">No project</span>}
            </div>
            <div>
              <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Assigned Agent</h3>
              {editing ? (
                <select value={editAgent} onChange={e => setEditAgent(e.target.value)}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent/50">
                  <option value="">— Unassigned —</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.name} ({a.model})</option>)}
                </select>
              ) : agent ? (
                <div className="text-sm text-slate-300">◎ {agent.name} <span className="text-slate-600">· {agent.model}</span></div>
              ) : <span className="text-sm text-slate-600 italic">Unassigned</span>}
            </div>
            <div>
              <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Priority</h3>
              {editing ? (
                <select value={editPriority} onChange={e => setEditPriority(e.target.value as Task['priority'])}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-accent/50">
                  {Object.entries(priorityConfig).map(([k,v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              ) : (
                <div className={`text-sm ${pri.color}`}>● {pri.label}</div>
              )}
            </div>
            <div>
              <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Due</h3>
              <div className={`text-sm ${task.dueDate && new Date(task.dueDate) < new Date() ? 'text-danger' : 'text-slate-300'}`}>
                {task.dueDate ? formatDue(task.dueDate) : <span className="text-slate-600 italic">No deadline</span>}
              </div>
            </div>
          </section>

          {task.runMode === 'scheduled' && task.cronExpression && (
            <section className="bg-info/5 border border-info/20 rounded-lg p-3">
              <h3 className="text-[10px] uppercase tracking-wider text-info font-semibold mb-1">Schedule</h3>
              <code className="text-xs text-info font-mono">⏱ {task.cronExpression}</code>
              {task.nextRunAt && (
                <div className="text-[11px] text-slate-500 mt-1" suppressHydrationWarning>
                  Next run: {formatTime(task.nextRunAt)}
                </div>
              )}
            </section>
          )}

          {task.tags && task.tags.length > 0 && (
            <section>
              <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2">Tags</h3>
              <div className="flex gap-1.5 flex-wrap">
                {task.tags.map(tag => (
                  <span key={tag} className="px-2 py-0.5 bg-surface-2 text-slate-400 text-xs rounded">{tag}</span>
                ))}
              </div>
            </section>
          )}

          {/* Live log / run history */}
          <section>
            <h3 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-2 flex items-center gap-2">
              <span>Execution Log</span>
              {isRunning && <span className="text-accent-hover normal-case font-normal">· streaming…</span>}
            </h3>
            <div className="bg-surface-0 border border-surface-3 rounded-lg p-3 max-h-64 overflow-y-auto font-mono text-[11px] leading-relaxed">
              {allLogs.length === 0 ? (
                <span className="text-slate-600 italic">No runs yet — click "Run now" to execute.</span>
              ) : (
                allLogs.map((line, i) => (
                  <div key={i} className={isRunning && i === allLogs.length - 1 ? 'text-accent-hover' : 'text-slate-400'}>
                    {line}
                  </div>
                ))
              )}
              {isRunning && (
                <div className="text-accent animate-pulse mt-1">● live</div>
              )}
            </div>
            <div className="text-[10px] text-slate-600 mt-1.5" suppressHydrationWarning>
              Last run: {formatTime(task.lastRunAt)}
            </div>
          </section>

          {/* Multi-agent workflow */}
          <section className="border-t border-surface-3 pt-5">
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-white">AI Workflow (Human-in-the-loop)</h3>
              {wfRuns.length === 0 && (
                <div className="flex gap-2 items-center">
                  {teams.length > 0 && (
                    <select value={selectedTeamId} onChange={e => setSelectedTeamId(e.target.value)}
                      className="bg-surface-2 border border-surface-4 rounded-lg px-2 py-1 text-xs text-white focus:outline-none focus:border-accent/50">
                      <option value="">Default team</option>
                      {teams.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                    </select>
                  )}
                  <button onClick={startWorkflow}
                    className="px-3 py-1.5 bg-purple-600/30 hover:bg-purple-600/50 text-purple-200 text-xs font-medium rounded-lg border border-purple-500/40 transition-colors">
                    ✦ Start AI Workflow
                  </button>
                </div>
              )}
            </div>
            <p className="text-[11px] text-slate-500 mb-3">
              Runs a multi-agent crew (planner → executor → reviewer → summarizer) and pauses for your approval at each checkpoint.
            </p>

            {wfRuns.length > 0 && (
              <div className="space-y-2 mb-3">
                <div className="flex gap-2 flex-wrap">
                  {wfRuns.map(r => {
                    const cfg = wfStatusConfig[r.status]
                    return (
                      <button key={r.id} onClick={() => setActiveRunId(r.id)}
                        className={`px-2.5 py-1 rounded-lg text-[10px] font-medium border transition-colors ${
                          activeRunId === r.id ? `${cfg.bg} ${cfg.color} border-current` : 'bg-surface-2 text-slate-400 border-transparent hover:text-white'
                        }`}>
                        Run #{r.id} · {cfg.label}
                      </button>
                    )
                  })}
                  <button onClick={startWorkflow}
                    className="px-2.5 py-1 bg-surface-2 hover:bg-surface-3 text-slate-300 text-[10px] rounded-lg transition-colors">
                    + New run
                  </button>
                </div>
              </div>
            )}

            {runDetail && (
              <div className="space-y-3">
                <div className={`rounded-lg p-2.5 text-[11px] ${wfStatusConfig[runDetail.run.status].bg} ${wfStatusConfig[runDetail.run.status].color}`}>
                  Run #{runDetail.run.id} · {wfStatusConfig[runDetail.run.status].label}
                  {' · '}step {runDetail.run.currentStep + 1} · iteration {runDetail.run.iteration}
                </div>

                {/* Pending suggestions = your action items */}
                {runDetail.suggestions.filter(s => s.status === 'pending').length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-[10px] uppercase tracking-wider text-warning font-semibold">⚠ Awaiting your decision</h4>
                    {runDetail.suggestions.filter(s => s.status === 'pending').map(sg => (
                      <div key={sg.id} className="bg-warning/5 border border-warning/30 rounded-lg p-3 space-y-2">
                        <div>
                          <div className="text-xs font-semibold text-white">{sg.title}</div>
                          <div className="text-[10px] text-slate-500">{sg.agentRole}</div>
                        </div>
                        <pre className="bg-surface-0 border border-surface-3 rounded p-2 text-[11px] text-slate-300 whitespace-pre-wrap font-mono max-h-40 overflow-y-auto">{sg.content}</pre>
                        <textarea
                          value={feedbackBySugg[sg.id] || ''}
                          onChange={e => setFeedback(prev => ({ ...prev, [sg.id]: e.target.value }))}
                          placeholder="Optional feedback / revision notes..."
                          rows={2}
                          className="w-full bg-surface-2 border border-surface-4 rounded px-2 py-1.5 text-[11px] text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50 resize-none"
                        />
                        <div className="flex gap-2">
                          <button onClick={() => resolveSuggestion(sg.id, 'approved')}
                            className="px-2.5 py-1 bg-success/20 hover:bg-success/30 text-success text-[11px] font-medium rounded border border-success/30">
                            ✓ Approve
                          </button>
                          <button onClick={() => resolveSuggestion(sg.id, 'revised')}
                            disabled={!feedbackBySugg[sg.id]}
                            className="px-2.5 py-1 bg-info/20 hover:bg-info/30 text-info text-[11px] font-medium rounded border border-info/30 disabled:opacity-40 disabled:cursor-not-allowed">
                            ✎ Request revision
                          </button>
                          <button onClick={() => resolveSuggestion(sg.id, 'rejected')}
                            className="px-2.5 py-1 bg-danger/15 hover:bg-danger/25 text-danger text-[11px] font-medium rounded border border-danger/30">
                            ✕ Reject
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* Conversation log */}
                {runDetail.messages.length > 0 && (
                  <div>
                    <h4 className="text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1.5">Conversation</h4>
                    <div className="bg-surface-0 border border-surface-3 rounded-lg p-2 max-h-72 overflow-y-auto space-y-1.5">
                      {runDetail.messages.map(m => (
                        <div key={m.id} className="text-[11px] leading-relaxed">
                          <span className={`font-semibold ${
                            m.role === 'system' ? 'text-slate-500' :
                            m.role === 'user'   ? 'text-accent-hover' :
                            m.role === 'agent'  ? 'text-success' : 'text-info'
                          }`}>
                            {m.role}{m.agentRole ? ` · ${m.agentRole}` : ''}:
                          </span>{' '}
                          <span className="text-slate-300 whitespace-pre-wrap">{m.content}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </aside>
    </>
  )
}
