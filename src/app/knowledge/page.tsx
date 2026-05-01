'use client'

import { useEffect, useState } from 'react'
import type { KnowledgeEntry, Project } from '@/lib/types'

const categoryConfig: Record<string, { color: string; bg: string; border: string; icon: string }> = {
  entity: { color: 'text-accent-hover', bg: 'bg-accent/10', border: 'border-accent/20', icon: '●' },
  concept: { color: 'text-info', bg: 'bg-info/10', border: 'border-info/20', icon: '◆' },
  source: { color: 'text-success', bg: 'bg-success/10', border: 'border-success/20', icon: '▣' },
  synthesis: { color: 'text-warning', bg: 'bg-warning/10', border: 'border-warning/20', icon: '◈' },
  log: { color: 'text-slate-400', bg: 'bg-slate-500/10', border: 'border-slate-500/20', icon: '▸' },
}

function renderMarkdown(content: string): string {
  return content
    .replace(/^### (.+)$/gm, '<h3>$1</h3>')
    .replace(/^## (.+)$/gm, '<h2>$1</h2>')
    .replace(/^# (.+)$/gm, '<h1>$1</h1>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[\[(.+?)\]\]/g, '<a href="#" class="text-accent-hover hover:underline">$1</a>')
    .replace(/^\- (.+)$/gm, '<li>$1</li>')
    .replace(/^(\d+)\. (.+)$/gm, '<li>$2</li>')
    .replace(/\n\n/g, '</p><p>')
    .replace(/\n/g, '<br/>')
}

export default function KnowledgePage() {
  const [entries, setEntries] = useState<KnowledgeEntry[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [showCreate, setShowCreate] = useState(false)
  const [filter, setFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [editingEntry, setEditingEntry] = useState<KnowledgeEntry | null>(null)
  const [newEntry, setNewEntry] = useState({
    title: '', content: '', category: 'concept' as KnowledgeEntry['category'], tags: ''
  })

  useEffect(() => {
    Promise.all([
      fetch('/api/knowledge').then(r => r.json()),
      fetch('/api/projects').then(r => r.json()),
    ]).then(([k, p]: [KnowledgeEntry[], Project[]]) => {
      setEntries(k)
      setProjects(p)
      setSelected(k[0]?.id || null)
      setLoading(false)
    }).catch(() => setLoading(false))
  }, [])

  const handleCreate = async () => {
    if (!newEntry.title.trim()) return
    const res = await fetch('/api/knowledge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: newEntry.title,
        content: newEntry.content,
        category: newEntry.category,
        tags: newEntry.tags.split(',').map(t => t.trim()).filter(Boolean),
      }),
    })
    if (!res.ok) return
    const entry: KnowledgeEntry = await res.json()
    setEntries([entry, ...entries])
    setSelected(entry.id)
    setNewEntry({ title: '', content: '', category: 'concept', tags: '' })
    setShowCreate(false)
  }

  const deleteEntry = async (id: string) => {
    if (!confirm('Delete this knowledge entry?')) return
    setEntries(entries.filter(e => e.id !== id))
    if (selected === id) setSelected(entries.find(e => e.id !== id)?.id || null)
    await fetch(`/api/knowledge/${id}`, { method: 'DELETE' }).catch(() => {})
  }

  const saveEdit = async () => {
    if (!editingEntry) return
    const res = await fetch(`/api/knowledge/${editingEntry.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(editingEntry),
    })
    if (!res.ok) return
    const updated: KnowledgeEntry = await res.json()
    setEntries(entries.map(e => e.id === updated.id ? updated : e))
    setEditingEntry(null)
  }

  const filtered = entries.filter(e => {
    const matchesFilter = filter === 'all' || e.category === filter
    const matchesSearch = !search ||
      e.title.toLowerCase().includes(search.toLowerCase()) ||
      e.tags.some(t => t.toLowerCase().includes(search.toLowerCase()))
    return matchesFilter && matchesSearch
  })

  const selectedEntry = entries.find(e => e.id === selected)

  return (
    <div className="space-y-6">
      {/* Edit Modal */}
      {editingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
          <div className="bg-surface-1 border border-surface-3 rounded-xl p-6 w-full max-w-2xl space-y-4">
            <h3 className="text-sm font-semibold text-white">Edit Entry</h3>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Title</label>
                <input value={editingEntry.title} onChange={e => setEditingEntry({...editingEntry, title: e.target.value})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1 block">Category</label>
                <select value={editingEntry.category} onChange={e => setEditingEntry({...editingEntry, category: e.target.value as KnowledgeEntry['category']})}
                  className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50">
                  <option value="entity">entity</option>
                  <option value="concept">concept</option>
                  <option value="source">source</option>
                  <option value="synthesis">synthesis</option>
                  <option value="log">log</option>
                </select>
              </div>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Tags (comma-separated)</label>
              <input value={editingEntry.tags.join(', ')}
                onChange={e => setEditingEntry({...editingEntry, tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean)})}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50" />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Content (Markdown)</label>
              <textarea value={editingEntry.content} onChange={e => setEditingEntry({...editingEntry, content: e.target.value})} rows={8}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white font-mono focus:outline-none focus:border-accent/50 resize-y" />
            </div>
            <div className="flex gap-2 pt-1">
              <button onClick={saveEdit} className="flex-1 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">Save</button>
              <button onClick={() => setEditingEntry(null)} className="flex-1 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">Cancel</button>
            </div>
          </div>
        </div>
      )}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-white">Knowledge Base</h1>
          <p className="text-sm text-slate-500 mt-1">
            Persistent wiki — {entries.length} entries across {new Set(entries.map(e => e.category)).size} categories
          </p>
        </div>
        <button
          onClick={() => setShowCreate(!showCreate)}
          className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm font-medium rounded-lg transition-colors"
        >
          + New Entry
        </button>
      </div>

      {showCreate && (
        <div className="bg-surface-1 border border-accent/30 rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-white">Create Knowledge Entry</h3>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Title</label>
              <input
                type="text"
                value={newEntry.title}
                onChange={(e) => setNewEntry({ ...newEntry, title: e.target.value })}
                placeholder="Entry title"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Category</label>
              <select
                value={newEntry.category}
                onChange={(e) => setNewEntry({ ...newEntry, category: e.target.value as KnowledgeEntry['category'] })}
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-accent/50"
              >
                {Object.keys(categoryConfig).map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-xs text-slate-400 mb-1 block">Tags (comma-separated)</label>
              <input
                type="text"
                value={newEntry.tags}
                onChange={(e) => setNewEntry({ ...newEntry, tags: e.target.value })}
                placeholder="tag1, tag2"
                className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
              />
            </div>
          </div>
          <div>
            <label className="text-xs text-slate-400 mb-1 block">Content (Markdown)</label>
            <textarea
              value={newEntry.content}
              onChange={(e) => setNewEntry({ ...newEntry, content: e.target.value })}
              placeholder="# Title\n\nWrite your knowledge entry in markdown..."
              rows={6}
              className="w-full bg-surface-2 border border-surface-4 rounded-lg px-3 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50 resize-none font-mono"
            />
          </div>
          <div className="flex gap-2">
            <button onClick={handleCreate} className="px-4 py-2 bg-accent hover:bg-accent-hover text-white text-sm rounded-lg transition-colors">
              Create Entry
            </button>
            <button onClick={() => setShowCreate(false)} className="px-4 py-2 bg-surface-3 text-slate-400 text-sm rounded-lg hover:text-white transition-colors">
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center gap-4">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search knowledge base..."
          className="flex-1 max-w-xs bg-surface-2 border border-surface-4 rounded-lg px-4 py-2 text-sm text-white placeholder:text-slate-600 focus:outline-none focus:border-accent/50"
        />
        <div className="flex gap-1">
          {['all', ...Object.keys(categoryConfig)].map((cat) => {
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
                {conf && <span className="mr-1">{conf.icon}</span>}
                {cat.charAt(0).toUpperCase() + cat.slice(1)}
              </button>
            )
          })}
        </div>
      </div>

      {/* Two-panel layout */}
      <div className="grid grid-cols-12 gap-6 min-h-[600px]">
        {/* Entry List */}
        <div className="col-span-4 space-y-2 max-h-[700px] overflow-y-auto pr-2">
          {filtered.map((entry) => {
            const conf = categoryConfig[entry.category]
            const project = projects.find(p => p.id === entry.projectId)
            return (
              <div
                key={entry.id}
                onClick={() => setSelected(entry.id)}
                className={`p-3 rounded-lg cursor-pointer transition-all ${
                  selected === entry.id
                    ? 'bg-accent/10 border border-accent/30'
                    : 'bg-surface-1 border border-surface-3 hover:border-surface-4'
                }`}
              >
                <div className="flex items-center gap-2 mb-1">
                  <span className={`${conf.color} text-xs`}>{conf.icon}</span>
                  <h4 className="text-sm font-medium text-white truncate">{entry.title}</h4>
                </div>
                <div className="flex items-center gap-2 mb-1.5">
                  <span className={`px-1.5 py-0.5 rounded text-[10px] ${conf.bg} ${conf.color} ${conf.border} border`}>
                    {entry.category}
                  </span>
                  {project && (
                    <span className="text-[10px] text-slate-600">◈ {project.name}</span>
                  )}
                </div>
                <div className="flex gap-1 flex-wrap">
                  {entry.tags.slice(0, 3).map(tag => (
                    <span key={tag} className="px-1.5 py-0.5 bg-surface-3 text-slate-500 text-[10px] rounded">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )
          })}
        </div>

        {/* Content View */}
        <div className="col-span-8 bg-surface-1 border border-surface-3 rounded-xl overflow-hidden">
          {selectedEntry ? (
            <div>
              <div className="p-5 border-b border-surface-3 flex items-center justify-between">
                <div>
                  <h2 className="text-base font-semibold text-white">{selectedEntry.title}</h2>
                  <div className="flex items-center gap-2 mt-1">
                    <span className={`px-1.5 py-0.5 rounded text-[10px] border ${categoryConfig[selectedEntry.category].bg} ${categoryConfig[selectedEntry.category].color} ${categoryConfig[selectedEntry.category].border}`}>
                      {selectedEntry.category}
                    </span>
                    <span className="text-[10px] text-slate-600">
                      Updated {new Date(selectedEntry.updatedAt).toLocaleDateString()}
                    </span>
                  </div>
                </div>
              <div className="flex gap-1">
                  <button
                    onClick={() => setEditingEntry({...selectedEntry})}
                    className="px-2 py-1 text-[10px] bg-accent/10 text-accent-hover rounded hover:bg-accent/20 transition-colors"
                  >
                    Edit
                  </button>
                  <button
                    onClick={() => deleteEntry(selectedEntry.id)}
                    className="px-2 py-1 text-[10px] bg-danger/10 text-danger rounded hover:bg-danger/20 transition-colors"
                  >
                    Delete
                  </button>
                </div>
              </div>
              <div className="p-6 prose max-h-[550px] overflow-y-auto" dangerouslySetInnerHTML={{ __html: renderMarkdown(selectedEntry.content) }} />
              <div className="p-4 border-t border-surface-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] text-slate-600">Tags:</span>
                  {selectedEntry.tags.map(tag => (
                    <span key={tag} className="px-2 py-0.5 bg-surface-3 text-slate-400 text-[10px] rounded">
                      {tag}
                    </span>
                  ))}
                  {selectedEntry.links.length > 0 && (
                    <>
                      <span className="text-[10px] text-slate-600 ml-3">Links:</span>
                      {selectedEntry.links.map(linkId => {
                        const linked = entries.find(e => e.id === linkId)
                        return linked ? (
                          <button
                            key={linkId}
                            onClick={() => setSelected(linkId)}
                            className="px-2 py-0.5 bg-accent/10 text-accent-hover text-[10px] rounded border border-accent/20 hover:bg-accent/20 transition-colors"
                          >
                            {linked.title}
                          </button>
                        ) : null
                      })}
                    </>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-center h-full text-slate-600">
              <div className="text-center">
                <span className="text-3xl block mb-2">◆</span>
                <p className="text-sm">Select an entry to view its content</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
