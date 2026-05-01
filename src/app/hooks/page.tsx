'use client'

import { useEffect, useState } from 'react'
import type { Hook, Project, Agent } from '@/lib/types'

const typeConfig: Record<string, { color: string; bg: string; border: string; icon: string }> = {
  'pre-tool': { color: 'text-accent-hover', bg: 'bg-accent/10', border: 'border-accent/20', icon: '→' },
  'post-tool': { color: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/20', icon: '←' },
  'pre-commit': { color: 'text-warning', bg: 'bg-warning/10', border: 'border-warning/20', icon: '↑' },
  'post-commit': { color: 'text-success', bg: 'bg-success/10', border: 'border-success/20', icon: '↓' },
  'on-save': { color: 'text-info', bg: 'bg-info/10', border: 'border-info/20', icon: '◇' },
  'on-error': { color: 'text-danger', bg: 'bg-danger/10', border: 'border-danger/20', icon: '✕' },
  'scheduled': { color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20', icon: '◷' },
  'webhook': { color: 'text-pink-400', bg: 'bg-pink-500/10', border: 'border-pink-500/20', icon: '⇶' },
  'custom': { color: 'text-slate-400', bg: 'bg-slate-500/10', border: 'border-slate-500/20', icon: '⚙' },
}

export default function HooksPage() {
  const [hooks, setHooks] = useState<Hook[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [agents, setAgents] = useState<Agent[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [newHook, setNewHook] = useState({
    name: '', description: '', type: 'post-commit' as Hook['type'], trigger: '', action: ''
  })
  const [editingHook, setEditingHook] = useState<Hook | null>(null)

  useEffect(() => {
    Promise.all([
      fetch('/api/hooks').then(r => r.json()),
      fetch('/api/projects').then(r => r.json()),
      fetch('/api/agents').then(r => r.json()),
    ]).then(([h, p, a]) => {
      setHooks(h); setProjects(p); setAgents(a); setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  const toggleEnabled = async (id: string) => {
    const target = hooks.find(h => h.id === id)
    if (!target) return
    const next = !target.enabled
    setHooks(hooks.map(h => h.id === id ? { ...h, enabled: next, updatedAt: new Date().toISOString() } : h))
    await fetch(`/api/hooks/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: next }),
    }).catch(() => {})
  }

  const deleteHook = async (id: string) => {
    if (!confirm('Delete this hook?')) return
    setHooks(hooks.filter(h => h.id !== id))
    await fetch(`/api/hooks/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  const saveEdit = async () => {
    if (!editingHook) return
    const res = await fetch(`/api/hooks/${editingHook.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingHook),
    })
    if (!res.ok) return
    const updated: Hook = await res.json()
    setHooks(hooks.map(h => h.id === updated.id ? updated : h))
    setEditingHook(null)
  }

  const handleCreate = async () => {
    if (!newHook.name.trim()) return
    const res = await fetch('/api/hooks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newHook),
    })
    if (!res.ok) return
    const hook: Hook = await res.json()
    setHooks([hook, ...hooks])
    setNewHook({ name: '', description: '', type: 'post-commit', trigger: '', action: '' })
    setShowCreate(false)
  }

  return (
    <div className="space-y-6">
      {/* Edit Modal */}
      {editingHook && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="bg-surface-1 border border-surface-3 rounded-xl p-6 w-full max-w-lg space-y-4">
            <h3 className="text-sm font-semibold text-white">Edit Hook</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Name</label>
                <input value={editingHook.name} onChange={e => setEditingHook({...editingHook, name: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Type</label>
                <select value={editingHook.type} onChange={e => setEditingHook({...editingHook, type: e.target.value as Hook['type']})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50">
                  {Object.keys(typeConfig).map(t => <option key={t} value={t}>{t}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Trigger</label>
                <input value={editingHook.trigger} onChange={e => setEditingHook({...editingHook, trigger: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Action</label>
                <input value={editingHook.action} onChange={e => setEditingHook({...editingHook, action: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Description</label>
              <input value={editingHook.description} onChange={e => setEditingHook({...editingHook, description: e.target.value})}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={saveEdit} className="flex-1 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">Save</button>
              <button onClick={() => setEditingHook(null)} className="flex-1 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Hooks</h1>
          <p className="text-sm text-slate-500 mt-1">
            Event-driven automation — {hooks.filter(h => h.enabled).length} enabled · {hooks.length} total
          </p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm font-medium rounded-lg transition-colors"
        >
          + New Hook
        </button>
      </div>

      {showCreate && (
        <div className="bg-surface-1 border border-accent/30 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Create New Hook</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Hook Name</label>
              <input
                type="text"
                value={newHook.name}
                onChange={(e) => setNewHook({ ...newHook, name: e.target.value })}
                placeholder="My Hook"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Type</label>
              <select
                value={newHook.type}
                onChange={(e) => setNewHook({ ...newHook, type: e.target.value as Hook['type'] })}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50"
              >
                {Object.keys(typeConfig).map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Trigger</label>
              <input
                type="text"
                value={newHook.trigger}
                onChange={(e) => setNewHook({ ...newHook, trigger: e.target.value })}
                placeholder="e.g., git commit, file.save"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Action</label>
              <input
                type="text"
                value={newHook.action}
                onChange={(e) => setNewHook({ ...newHook, action: e.target.value })}
                placeholder="e.g., graphify update ."
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Description</label>
            <input
              type="text"
              value={newHook.description}
              onChange={(e) => setNewHook({ ...newHook, description: e.target.value })}
              placeholder="What does this hook do?"
              className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
            />
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">
              Create Hook
            </button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Hook Type Legend */}
      <div className="flex gap-2 flex-wrap">
        {Object.entries(typeConfig).map(([type, conf]) => (
          <span key={type} className={`px-2 py-1 rounded text-[10px] ${conf.bg} ${conf.color} ${conf.border} border`}>
            {conf.icon} {type}
          </span>
        ))}
      </div>

      {/* Hooks List */}
      <div className="space-y-3">
        {hooks.map((hook) => {
          const conf = typeConfig[hook.type]
          const project = projects.find(p => p.id === hook.projectId)
          const agent = agents.find(a => a.id === hook.agentId)

          return (
            <div
              key={hook.id}
              className={`bg-surface-1 border rounded-xl p-5 transition-all ${
                hook.enabled ? 'border-surface-3' : 'border-surface-3 opacity-60'
              }`}
            >
              <div className="flex items-start justify-between">
                <div className="flex items-start gap-4">
                  {/* Toggle */}
                  <button
                    onClick={() => toggleEnabled(hook.id)}
                    className={`mt-0.5 w-10 h-5 rounded-full transition-colors relative ${
                      hook.enabled ? 'bg-success' : 'bg-surface-4'
                    }`}
                  >
                    <div className={`absolute top-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                      hook.enabled ? 'left-5' : 'left-0.5'
                    }`} />
                  </button>

                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <h3 className="text-sm font-semibold text-white">{hook.name}</h3>
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${conf.bg} ${conf.color} ${conf.border}`}>
                        {conf.icon} {hook.type}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mb-2">{hook.description}</p>

                    <div className="flex items-center gap-4 text-xs">
                      <div>
                        <span className="text-slate-600">Trigger: </span>
                        <span className="text-slate-300 font-mono">{hook.trigger}</span>
                      </div>
                      <div>
                        <span className="text-slate-600">Action: </span>
                        <span className="text-slate-300 font-mono">{hook.action}</span>
                      </div>
                    </div>

                    {(project || agent) && (
                      <div className="flex items-center gap-2 mt-2">
                        {project && (
                          <span className="px-2 py-0.5 bg-accent/10 text-accent-hover text-[10px] rounded border border-accent/20">
                            ◈ {project.name}
                          </span>
                        )}
                        {agent && (
                          <span className="px-2 py-0.5 bg-success/10 text-success text-[10px] rounded border border-success/20">
                            ◎ {agent.name}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex gap-1">
                  <button
                    onClick={() => setEditingHook({...hook})}
                    className="px-2 py-1 text-[10px] bg-accent/10 text-accent-hover rounded hover:bg-accent/20 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => deleteHook(hook.id)}
                    className="px-2 py-1 text-[10px] bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
