'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const navItems = [
  { name: 'Dashboard', href: '/', icon: '⬡' },
  { name: 'Workspace', href: '/workspace', icon: '⌘' },
  { name: 'Projects', href: '/projects', icon: '◈' },
  { name: 'Teams', href: '/teams', icon: '◐' },
  { name: 'Agents', href: '/agents', icon: '◎' },
  { name: 'Skills', href: '/skills', icon: '⚡' },
  { name: 'Hooks', href: '/hooks', icon: '⟡' },
  { name: 'Knowledge', href: '/knowledge', icon: '◆' },
  { name: 'Tasks', href: '/tasks', icon: '✦' },
  { name: 'Settings', href: '/settings', icon: '⚙' },
]

export default function Sidebar() {
  const pathname = usePathname()

  return (
    <aside className="fixed left-0 top-0 h-full w-60 bg-surface-1 border-r border-surface-3 flex flex-col z-30">
      <div className="p-5 border-b border-surface-3">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-accent flex items-center justify-center text-white font-bold text-sm">
            C
          </div>
          <div>
            <h1 className="text-base font-bold text-white tracking-tight">Commander</h1>
            <p className="text-[10px] text-slate-500 uppercase tracking-widest">Control Center</p>
          </div>
        </div>
      </div>

      <nav className="flex-1 p-3 space-y-1">
        {navItems.map((item) => {
          const isActive = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all duration-150 ${
                isActive
                  ? 'bg-accent/15 text-accent-hover border border-accent/20'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-surface-2 border border-transparent'
              }`}
            >
              <span className="text-base">{item.icon}</span>
              <span className="font-medium">{item.name}</span>
            </Link>
          )
        })}
      </nav>

      <div className="p-4 border-t border-surface-3">
        <div className="bg-surface-2 rounded-lg p-3">
          <div className="flex items-center gap-2 mb-2">
            <div className="w-2 h-2 rounded-full bg-success animate-pulse" />
            <span className="text-xs text-slate-400">System Status</span>
          </div>
          <div className="text-xs text-slate-500">
            <div className="flex justify-between">
              <span>Agents</span>
              <span className="text-success">3 active</span>
            </div>
            <div className="flex justify-between mt-1">
              <span>Hooks</span>
              <span className="text-info">3 enabled</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  )
}
