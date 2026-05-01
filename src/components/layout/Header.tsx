'use client'

import { usePathname } from 'next/navigation'

const pageTitles: Record<string, string> = {
  '/': 'Dashboard',
  '/workspace': 'Workspace',
  '/projects': 'Projects',
  '/teams': 'Teams',
  '/agents': 'Agents',
  '/skills': 'Skills',
  '/hooks': 'Hooks',
  '/knowledge': 'Knowledge Base',
  '/tasks': 'Tasks',
  '/settings': 'Settings',
}

export default function Header() {
  const pathname = usePathname()
  const title = pageTitles[pathname] || 'Commander'

  return (
    <header className="h-14 bg-surface-1/80 backdrop-blur-md border-b border-surface-3 flex items-center justify-between px-6 sticky top-0 z-20">
      <div className="flex items-center gap-4">
        <h2 className="text-lg font-semibold text-white">{title}</h2>
        <span className="text-xs text-slate-500" suppressHydrationWarning>
          {new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}
        </span>
      </div>
      <div className="flex items-center gap-3">
        <div className="relative">
          <input
            type="text"
            placeholder="Search everything..."
            className="bg-surface-2 border border-surface-4 rounded-lg px-4 py-1.5 text-sm text-slate-300 placeholder:text-slate-500 w-64 focus:outline-none focus:border-accent/50 transition-colors"
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-600 border border-surface-4 rounded px-1.5 py-0.5">⌘K</span>
        </div>
        <button className="relative p-2 text-slate-400 hover:text-white transition-colors">
          <span className="text-lg">◉</span>
          <span className="absolute top-1 right-1 w-2 h-2 bg-accent rounded-full" />
        </button>
        <div className="w-8 h-8 rounded-full bg-gradient-to-br from-accent to-purple-500 flex items-center justify-center text-white text-xs font-bold">
          U
        </div>
      </div>
    </header>
  )
}
