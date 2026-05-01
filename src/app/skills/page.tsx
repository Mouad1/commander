'use client'

import { useEffect, useState } from 'react'
import type { Skill } from '@/lib/types'

const categoryConfig: Record<string, { color: string; bg: string; border: string }> = {
  development: { color: 'text-info', bg: 'bg-info/10', border: 'border-info/20' },
  testing: { color: 'text-purple-400', bg: 'bg-purple-500/10', border: 'border-purple-500/20' },
  security: { color: 'text-danger', bg: 'bg-danger/10', border: 'border-danger/20' },
  productivity: { color: 'text-success', bg: 'bg-success/10', border: 'border-success/20' },
  context: { color: 'text-accent-hover', bg: 'bg-accent/10', border: 'border-accent/20' },
  automation: { color: 'text-warning', bg: 'bg-warning/10', border: 'border-warning/20' },
  data: { color: 'text-cyan-400', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' },
  custom: { color: 'text-slate-400', bg: 'bg-slate-500/10', border: 'border-slate-500/20' },
}

export default function SkillsPage() {
  const [skills, setSkills] = useState<Skill[]>([])
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [editingSkill, setEditingSkill] = useState<Skill | null>(null)

  useEffect(() => {
    fetch('/api/skills').then(r => r.json()).then((data: Skill[]) => {
      setSkills(data)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  const toggleInstall = async (id: string) => {
    const target = skills.find(s => s.id === id)
    if (!target) return
    const next = !target.installed
    setSkills(skills.map(s => s.id === id ? { ...s, installed: next } : s))
    await fetch(`/api/skills/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ installed: next }),
    }).catch(() => {})
  }

  const deleteSkill = async (id: string) => {
    if (!confirm('Delete this skill?')) return
    setSkills(skills.filter(s => s.id !== id))
    await fetch(`/api/skills/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  const saveEdit = async () => {
    if (!editingSkill) return
    const res = await fetch(`/api/skills/${editingSkill.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingSkill),
    })
    if (!res.ok) return
    const updated: Skill = await res.json()
    setSkills(skills.map(s => s.id === updated.id ? updated : s))
    setEditingSkill(null)
  }

  const categories = ['all', ...Array.from(new Set(skills.map(s => s.category)))]

  const filtered = skills.filter(s => {
    const matchesFilter = filter === 'all' || s.category === filter
    const matchesSearch = !search ||
      s.name.toLowerCase().includes(search.toLowerCase()) ||
      s.description.toLowerCase().includes(search.toLowerCase()) ||
      s.author.toLowerCase().includes(search.toLowerCase())
    return matchesFilter && matchesSearch
  })

  const installedCount = skills.filter(s => s.installed).length

  return (
    <div className="space-y-6">
      {/* Edit Modal */}
      {editingSkill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="bg-surface-1 border border-surface-3 rounded-xl p-6 w-full max-w-lg space-y-4">
            <h3 className="text-sm font-semibold text-white">Edit Skill</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Name</label>
                <input value={editingSkill.name} onChange={e => setEditingSkill({...editingSkill, name: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Category</label>
                <select value={editingSkill.category} onChange={e => setEditingSkill({...editingSkill, category: e.target.value as Skill['category']})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50">
                  {Object.keys(categoryConfig).map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Author</label>
                <input value={editingSkill.author} onChange={e => setEditingSkill({...editingSkill, author: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Version</label>
                <input value={editingSkill.version} onChange={e => setEditingSkill({...editingSkill, version: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Description</label>
              <textarea value={editingSkill.description} onChange={e => setEditingSkill({...editingSkill, description: e.target.value})} rows={2}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50 resize-none" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={saveEdit} className="flex-1 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">Save</button>
              <button onClick={() => setEditingSkill(null)} className="flex-1 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Skills</h1>
          <p className="text-sm text-slate-500 mt-1">
            {installedCount} installed · {skills.length} available
          </p>
        </div>
      </div>

      {/* Search & Filters */}
      <div className="flex items-center gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search skills..."
          className="flex-1 max-w-xs bg-surface-2 border border-surface-4 rounded-lg px-4 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
        />
        <div className="flex gap-1 flex-wrap">
          {categories.map((cat) => {
            const conf = cat !== 'all' ? categoryConfig[cat] : null
            return (
              <button
                key={cat}
                onClick={() => setFilter(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  filter === cat
                    ? 'bg-accent/20 text-accent-hover border border-accent/30'
                    : 'bg-surface-2 text-slate-400 hover:text-white border border-transparent'
                }`}
              >
                {cat.charAt(0).toUpperCase() + cat.slice(1)}
              </button>
            )
          })}
        </div>
      </div>

      {/* Skills Grid */}
      <div className="grid grid-cols-2 gap-4">
        {filtered.map((skill) => {
          const cat = categoryConfig[skill.category]
          return (
            <div key={skill.id} className="bg-surface-1 border border-surface-3 rounded-xl p-5 hover:border-surface-4 transition-all">
              <div className="flex items-start justify-between mb-3">
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h3 className="text-sm font-semibold text-white">{skill.name}</h3>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium border ${cat.bg} ${cat.color} ${cat.border}`}>
                      {skill.category}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500">by {skill.author} · v{skill.version}</p>
                </div>
                <button
                  onClick={() => toggleInstall(skill.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    skill.installed
                      ? 'bg-success/20 text-success border border-success/30 hover:bg-danger/20 hover:text-danger hover:border-danger/30'
                      : 'bg-accent text-white hover:bg-accent-hover'
                  }`}
                >
                  {skill.installed ? 'Installed' : 'Install'}
                </button>
              </div>

              <p className="text-xs text-slate-400 mb-3 line-clamp-2">{skill.description}</p>

              <div className="flex items-center gap-2 mb-3">
                <span className="text-[10px] text-slate-600">Platforms:</span>
                <div className="flex gap-1 flex-wrap">
                  {skill.platform.map(p => (
                    <span key={p} className="px-1.5 py-0.5 bg-surface-3 text-slate-500 text-[10px] rounded">
                      {p}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between pt-3 border-t border-surface-3">
                <code className="text-[10px] text-slate-600 font-mono truncate max-w-[60%]">
                  {skill.installCmd}
                </code>
                <div className="flex items-center gap-2">
                  {skill.url && (
                    <a href={skill.url} target="_blank" rel="noopener noreferrer"
                      className="text-[10px] text-accent-hover hover:underline">Source ↗</a>
                  )}
                  <button onClick={() => setEditingSkill({...skill})}
                    className="text-[10px] px-2 py-0.5 bg-accent/10 text-accent-hover rounded hover:bg-accent/20 transition-colors">Edit</button>
                  <button onClick={() => deleteSkill(skill.id)}
                    className="text-[10px] px-2 py-0.5 bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors">Delete</button>
                </div>
              </div>
            </div>
          )
        })}
      </div>

      {filtered.length === 0 && (
        <div className="text-center py-16 text-slate-600">
          <span className="text-3xl block mb-2">⚡</span>
          <p className="text-sm">No skills found matching your criteria</p>
        </div>
      )}
    </div>
  )
}
