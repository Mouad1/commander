'use client'

import { useState, useEffect } from 'react'
import type { Agent, Project, Skill } from '@/lib/types'

const statusConfig: Record<string, { dot: string; label: string; badge: string }> = {
  active: { dot: 'bg-success animate-pulse', label: 'Active', badge: 'bg-success/20 text-success border-success/30' },
  inactive: { dot: 'bg-slate-600', label: 'Inactive', badge: 'bg-slate-500/20 text-slate-400 border-slate-500/30' },
  error: { dot: 'bg-danger', label: 'Error', badge: 'bg-danger/20 text-danger border-danger/30' },
}

const providerIcons: Record<string, string> = {
  anthropic: '🅰',
  openai: '⊙',
  google: '◆',
  local: '⌂',
  custom: '⚙',
}

export default function AgentsPage() {
  const [agents, setAgents] = useState<Agent[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [skills, setSkills] = useState<Skill[]>([])
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null)
  const [editingAgent, setEditingAgent] = useState<Agent | null>(null)
  const [newAgent, setNewAgent] = useState({
    name: '', description: '', model: 'claude-opus-4', provider: 'anthropic' as Agent['provider']
  })

  useEffect(() => {
    Promise.all([
      fetch('/api/agents').then(r => r.json()),
      fetch('/api/projects').then(r => r.json()),
      fetch('/api/skills').then(r => r.json()),
    ]).then(([a, p, s]) => {
      setAgents(a); setProjects(p); setSkills(s); setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  const handleCreate = async () => {
    if (!newAgent.name.trim()) return
    const res = await fetch('/api/agents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newAgent),
    })
    if (!res.ok) return
    const agent: Agent = await res.json()
    setAgents([agent, ...agents])
    setNewAgent({ name: '', description: '', model: 'claude-opus-4', provider: 'anthropic' })
    setShowCreate(false)
  }

  const toggleStatus = async (id: string) => {
    const a = agents.find(x => x.id === id)
    if (!a) return
    const next = a.status === 'active' ? 'inactive' : 'active'
    const res = await fetch(`/api/agents/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    })
    if (!res.ok) return
    const updated: Agent = await res.json()
    setAgents(agents.map(x => x.id === id ? updated : x))
  }

  const deleteAgent = async (id: string) => {
    if (!confirm('Delete this agent?')) return
    await fetch(`/api/agents/${id}`, { method: 'DELETE' })
    setAgents(agents.filter(a => a.id !== id))
    if (selectedAgent === id) setSelectedAgent(null)
  }

  const saveEdit = async () => {
    if (!editingAgent) return
    const res = await fetch(`/api/agents/${editingAgent.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingAgent),
    })
    if (!res.ok) return
    const updated: Agent = await res.json()
    setAgents(agents.map(a => a.id === updated.id ? updated : a))
    setEditingAgent(null)
  }

  const selected = agents.find(a => a.id === selectedAgent)

  if (loading) return (
    <div className="flex items-center justify-center h-48 text-slate-500 text-sm">Loading agents…</div>
  )

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Agents</h1>
          <p className="text-sm text-slate-500 mt-1">Configure and manage AI agents across your projects</p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm font-medium rounded-lg transition-colors"
        >
          + New Agent
        </button>
      </div>

      {showCreate && (
        <div className="bg-surface-1 border border-accent/30 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Create New Agent</h3>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Agent Name</label>
              <input
                type="text"
                value={newAgent.name}
                onChange={(e) => setNewAgent({ ...newAgent, name: e.target.value })}
                placeholder="My Agent"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Provider</label>
              <select
                value={newAgent.provider}
                onChange={(e) => setNewAgent({ ...newAgent, provider: e.target.value as Agent['provider'] })}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50"
              >
                <option value="anthropic">Anthropic</option>
                <option value="openai">OpenAI</option>
                <option value="google">Google</option>
                <option value="local">Local</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Model</label>
              <input
                type="text"
                value={newAgent.model}
                onChange={(e) => setNewAgent({ ...newAgent, model: e.target.value })}
                placeholder="claude-opus-4"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Description</label>
              <input
                type="text"
                value={newAgent.description}
                onChange={(e) => setNewAgent({ ...newAgent, description: e.target.value })}
                placeholder="What does this agent do?"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">
              Create Agent
            </button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-3 gap-6">
        {/* Agent List */}
        <div className="col-span-2 space-y-3">
          {agents.map((agent) => {
            const project = projects.find(p => p.id === agent.projectId)
            const agentSkills = skills.filter(s => agent.skills.includes(s.id))
            const config = statusConfig[agent.status]

            return (
              <div
                key={agent.id}
                onClick={() => setSelectedAgent(agent.id)}
                className={`bg-surface-1 border rounded-xl p-5 cursor-pointer transition-all ${
                  selectedAgent === agent.id ? 'border-accent/40 bg-accent/5' : 'border-surface-3 hover:border-surface-4'
                }`}
              >
                <div className="flex items-start justify-between mb-3">
                  <div className="flex items-center gap-3">
                    <span className="text-lg">{providerIcons[agent.provider]}</span>
                    <div>
                      <h3 className="text-sm font-semibold text-white">{agent.name}</h3>
                      <p className="text-xs text-slate-500">{agent.model}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-medium border ${config.badge}`}>
                      <span className={`inline-block w-1.5 h-1.5 rounded-full mr-1 ${config.dot}`} />
                      {config.label}
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-500 mb-3">{agent.description}</p>

                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    {project && (
                      <span className="px-2 py-0.5 bg-accent/10 text-accent-hover text-[10px] rounded border border-accent/20">
                        ◈ {project.name}
                      </span>
                    )}
                    {agentSkills.map(s => (
                      <span key={s.id} className="px-2 py-0.5 bg-warning/10 text-warning text-[10px] rounded border border-warning/20">
                        ⚡ {s.name}
                      </span>
                    ))}
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={(e) => { e.stopPropagation(); toggleStatus(agent.id) }}
                      className="px-2 py-1 text-[10px] bg-surface-3 text-slate-400 rounded hover:text-white transition-colors"
                    >
                      {agent.status === 'active' ? 'Deactivate' : 'Activate'}
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); deleteAgent(agent.id) }}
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

        {/* Agent Detail Panel */}
        <div className="bg-surface-1 border border-surface-3 rounded-xl p-5 h-fit sticky top-20">
          {editingAgent ? (
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-white mb-2">Edit Agent</h3>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Name</label>
                <input value={editingAgent.name} onChange={e => setEditingAgent({...editingAgent, name: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Description</label>
                <input value={editingAgent.description} onChange={e => setEditingAgent({...editingAgent, description: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Provider</label>
                <select value={editingAgent.provider} onChange={e => setEditingAgent({...editingAgent, provider: e.target.value as Agent['provider']})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50">
                  <option value="anthropic">Anthropic</option>
                  <option value="openai">OpenAI</option>
                  <option value="google">Google</option>
                  <option value="local">Local</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Model</label>
                <input value={editingAgent.model} onChange={e => setEditingAgent({...editingAgent, model: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={saveEdit} className="flex-1 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">Save</button>
                <button onClick={() => setEditingAgent(null)} className="flex-1 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">Cancel</button>
              </div>
            </div>
          ) : selected ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <span className="text-2xl">{providerIcons[selected.provider]}</span>
                  <div>
                    <h3 className="text-base font-semibold text-white">{selected.name}</h3>
                    <p className="text-xs text-slate-500">{selected.provider} · {selected.model}</p>
                  </div>
                </div>
                <button onClick={() => setEditingAgent({...selected})}
                  className="px-2 py-1 text-[10px] bg-accent/10 text-accent-hover rounded hover:bg-accent/20 transition-colors">
                  Edit
                </button>
              </div>

              <div>
                <h4 className="text-xs text-slate-400 font-medium mb-2">Description</h4>
                <p className="text-sm text-slate-300">{selected.description}</p>
              </div>

              <div>
                <h4 className="text-xs text-slate-400 font-medium mb-2">Configuration</h4>
                <div className="space-y-1">
                  {Object.entries(selected.config).map(([key, value]) => (
                    <div key={key} className="flex justify-between text-xs">
                      <span className="text-slate-500">{key}</span>
                      <span className="text-slate-300 font-mono">{value}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-xs text-slate-400 font-medium mb-2">Skills ({selected.skills.length})</h4>
                <div className="space-y-1">
                  {skills.filter(s => selected.skills.includes(s.id)).map(s => (
                    <div key={s.id} className="flex items-center gap-2 p-2 bg-surface-2 rounded-lg">
                      <span className="text-warning">⚡</span>
                      <span className="text-xs text-slate-300">{s.name}</span>
                    </div>
                  ))}
                  {selected.skills.length === 0 && (
                    <p className="text-xs text-slate-600">No skills assigned</p>
                  )}
                </div>
              </div>

              <div>
                <h4 className="text-xs text-slate-400 font-medium mb-1">Timestamps</h4>
                <div className="text-[10px] text-slate-600 space-y-0.5">
                  <div>Created: {new Date(selected.createdAt).toLocaleString()}</div>
                  <div>Updated: {new Date(selected.updatedAt).toLocaleString()}</div>
                </div>
              </div>
            </div>
          ) : (
            <div className="text-center py-10 text-slate-600">
              <span className="text-3xl block mb-2">◎</span>
              <p className="text-sm">Select an agent to view details</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
