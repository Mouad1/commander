'use client'

import { useState, useEffect } from 'react'
import { seedActivity } from '@/lib/store'
import type { Project, Agent, Skill, Hook, Task } from '@/lib/types'

type Stat = { label: string; value: number; total: number; icon: string; color: string; bgColor: string; borderColor: string }

function buildStats(projects: Project[], agents: Agent[], skills: Skill[], hooks: Hook[], tasks: Task[]): Stat[] {
  return [
    { label: 'Projects', value: projects.filter(p => p.status === 'active').length, total: projects.length, icon: '◈', color: 'text-accent-hover', bgColor: 'bg-accent/10', borderColor: 'border-accent/20' },
    { label: 'Agents',   value: agents.filter(a => a.status === 'active').length,   total: agents.length,   icon: '◎', color: 'text-success',      bgColor: 'bg-success/10', borderColor: 'border-success/20' },
    { label: 'Skills',   value: skills.filter(s => s.installed).length,             total: skills.length,   icon: '⚡', color: 'text-warning',      bgColor: 'bg-warning/10', borderColor: 'border-warning/20' },
    { label: 'Hooks',    value: hooks.filter(h => h.enabled).length,                total: hooks.length,    icon: '⟡', color: 'text-info',         bgColor: 'bg-info/10', borderColor: 'border-info/20' },
    { label: 'Tasks',    value: tasks.filter(t => t.status === 'done').length,      total: tasks.length,    icon: '✦', color: 'text-purple-400',   bgColor: 'bg-purple-500/10', borderColor: 'border-purple-500/20' },
  ]
}

const typeColors: Record<string, string> = {
  project: 'bg-accent/20 text-accent-hover',
  agent: 'bg-success/20 text-success',
  skill: 'bg-warning/20 text-warning',
  hook: 'bg-info/20 text-info',
  knowledge: 'bg-purple-500/20 text-purple-400',
}

function timeAgo(timestamp: string): string {
  const diff = Date.now() - new Date(timestamp).getTime()
  const hours = Math.floor(diff / (1000 * 60 * 60))
  if (hours < 1) return 'just now'
  if (hours < 24) return `${hours}h ago`
  const days = Math.floor(hours / 24)
  return `${days}d ago`
}

export default function DashboardPage() {
  const [projects, setProjects] = useState<Project[]>([])
  const [agents,   setAgents]   = useState<Agent[]>([])
  const [skills,   setSkills]   = useState<Skill[]>([])
  const [hooks,    setHooks]    = useState<Hook[]>([])
  const [tasks,    setTasks]    = useState<Task[]>([])

  useEffect(() => {
    Promise.all([
      fetch('/api/projects').then(r => r.json()),
      fetch('/api/agents').then(r => r.json()),
      fetch('/api/skills').then(r => r.json()),
      fetch('/api/hooks').then(r => r.json()),
      fetch('/api/tasks').then(r => r.json()),
    ]).then(([p, a, s, h, t]) => {
      setProjects(p); setAgents(a); setSkills(s); setHooks(h); setTasks(t)
    }).catch(() => {})
  }, [])

  const stats = buildStats(projects, agents, skills, hooks, tasks)

  return (
    <div className="space-y-6">
      {/* Stats Grid */}
      <div className="grid grid-cols-5 gap-4">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className={`${stat.bgColor} border ${stat.borderColor} rounded-xl p-5 transition-all hover:scale-[1.02]`}
          >
            <div className="flex items-center justify-between mb-3">
              <span className={`text-2xl ${stat.color}`}>{stat.icon}</span>
              <span className="text-xs text-slate-500">{stat.value}/{stat.total}</span>
            </div>
            <div className={`text-3xl font-bold ${stat.color} mb-1`}>{stat.value}</div>
            <div className="text-sm text-slate-400">{stat.label} active</div>
            <div className="mt-3 w-full bg-surface-3 rounded-full h-1.5">
              <div
                className={`h-1.5 rounded-full ${stat.color.replace('text-', 'bg-')}`}
                style={{ width: `${(stat.value / stat.total) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Active Projects */}
        <div className="col-span-2 bg-surface-1 border border-surface-3 rounded-xl">
          <div className="p-5 border-b border-surface-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Active Projects</h3>
            <a href="/projects" className="text-xs text-accent-hover hover:underline">View all</a>
          </div>
          <div className="p-5 space-y-3">
            {projects.filter(p => p.status === 'active').map((project) => (
              <div key={project.id} className="flex items-center gap-4 p-3 rounded-lg bg-surface-2 hover:bg-surface-3 transition-colors">
                <div className="w-3 h-3 rounded-full" style={{ backgroundColor: project.color }} />
                <div className="flex-1">
                  <div className="text-sm font-medium text-white">{project.name}</div>
                  <div className="text-xs text-slate-500 mt-0.5">{project.description}</div>
                </div>
                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <span>◎ {project.agents.length}</span>
                  <span>⚡ {project.skills.length}</span>
                  <span>⟡ {project.hooks.length}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Activity Feed */}
        <div className="bg-surface-1 border border-surface-3 rounded-xl">
          <div className="p-5 border-b border-surface-3">
            <h3 className="text-sm font-semibold text-white">Recent Activity</h3>
          </div>
          <div className="p-4 space-y-3 max-h-80 overflow-y-auto">
            {seedActivity.map((item) => (
              <div key={item.id} className="flex gap-3">
                <div className={`mt-1 px-1.5 py-0.5 rounded text-[10px] font-medium shrink-0 ${typeColors[item.type]}`}>
                  {item.type}
                </div>
                <div>
                  <div className="text-xs text-slate-300 leading-relaxed">{item.action}</div>
                  <div className="text-[10px] text-slate-600 mt-0.5" suppressHydrationWarning>{timeAgo(item.timestamp)}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Quick Actions & Agent Status */}
      <div className="grid grid-cols-3 gap-6">
        {/* Quick Actions */}
        <div className="bg-surface-1 border border-surface-3 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-white mb-4">Quick Actions</h3>
          <div className="grid grid-cols-2 gap-2">
            {[
              { label: 'New Project', icon: '◈', href: '/projects' },
              { label: 'Add Agent', icon: '◎', href: '/agents' },
              { label: 'Install Skill', icon: '⚡', href: '/skills' },
              { label: 'Create Hook', icon: '⟡', href: '/hooks' },
              { label: 'Wiki Entry', icon: '◆', href: '/knowledge' },
              { label: 'Run Graph', icon: '⬡', href: '/projects' },
            ].map((action) => (
              <a
                key={action.label}
                href={action.href}
                className="flex items-center gap-2 p-3 rounded-lg bg-surface-2 hover:bg-surface-3 border border-transparent hover:border-surface-4 transition-all text-sm text-slate-400 hover:text-white"
              >
                <span>{action.icon}</span>
                <span>{action.label}</span>
              </a>
            ))}
          </div>
        </div>

        {/* Agent Status */}
        <div className="col-span-2 bg-surface-1 border border-surface-3 rounded-xl">
          <div className="p-5 border-b border-surface-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Agent Status</h3>
            <a href="/agents" className="text-xs text-accent-hover hover:underline">Manage</a>
          </div>
          <div className="p-5">
            <div className="grid grid-cols-2 gap-3">
              {agents.map((agent) => (
                <div key={agent.id} className="flex items-center gap-3 p-3 rounded-lg bg-surface-2">
                  <div className={`w-2.5 h-2.5 rounded-full ${
                    agent.status === 'active' ? 'bg-success animate-pulse' :
                    agent.status === 'inactive' ? 'bg-slate-600' : 'bg-danger'
                  }`} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-white truncate">{agent.name}</div>
                    <div className="text-xs text-slate-500">{agent.model} · {agent.provider}</div>
                  </div>
                  <div className="text-xs text-slate-500">
                    {agent.skills.length} skills
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Tasks Summary */}
      <div className="bg-surface-1 border border-surface-3 rounded-xl">
        <div className="p-5 border-b border-surface-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">Tasks</h3>
          <a href="/tasks" className="text-xs text-accent-hover hover:underline">Open board</a>
        </div>
        <div className="p-5 grid grid-cols-5 gap-3">
          {(['backlog','todo','in-progress','blocked','done'] as const).map(status => {
            const count = tasks.filter(t => t.status === status).length
            const colors: Record<string, string> = {
              backlog: 'text-slate-400', todo: 'text-info', 'in-progress': 'text-accent-hover',
              blocked: 'text-danger', done: 'text-success'
            }
            const bgs: Record<string, string> = {
              backlog: 'bg-slate-500/10', todo: 'bg-info/10', 'in-progress': 'bg-accent/10',
              blocked: 'bg-danger/10', done: 'bg-success/10'
            }
            return (
              <div key={status} className={`${bgs[status]} rounded-lg p-3 text-center`}>
                <div className={`text-2xl font-bold ${colors[status]}`}>{count}</div>
                <div className="text-[10px] text-slate-500 mt-1 capitalize">{status.replace('-', ' ')}</div>
              </div>
            )
          })}
        </div>
        <div className="px-5 pb-4 space-y-2">
          {tasks.filter(t => t.status === 'in-progress' || t.status === 'blocked').slice(0, 3).map(task => {
            const proj = projects.find(p => p.id === task.projectId)
            const isBlocked = task.status === 'blocked'
            return (
              <div key={task.id} className="flex items-center gap-3 p-2 rounded-lg bg-surface-2">
                <div className={`w-2 h-2 rounded-full shrink-0 ${
                  task.priority === 'critical' ? 'bg-danger animate-pulse' :
                  task.priority === 'high' ? 'bg-warning' : 'bg-info'
                }`} />
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-medium text-white truncate">{task.title}</div>
                  {proj && <div className="text-[10px] text-slate-600">{proj.name}</div>}
                </div>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                  isBlocked ? 'bg-danger/20 text-danger' : 'bg-accent/20 text-accent-hover'
                }`}>
                  {task.status}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
