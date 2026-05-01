import type { Metadata } from 'next'
import './globals.css'
import Sidebar from '@/components/layout/Sidebar'
import Header from '@/components/layout/Header'

export const metadata: Metadata = {
  title: 'Commander — Control Center',
  description: 'Manage your projects, agents, hooks, skills, and knowledge in one dashboard.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="antialiased">
        <Sidebar />
        <div className="ml-60 min-h-screen flex flex-col">
          <Header />
          <main className="flex-1 p-6 page-enter">
            {children}
          </main>
        </div>
      </body>
    </html>
  )
}
