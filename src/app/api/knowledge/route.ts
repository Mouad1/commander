import { NextResponse } from 'next/server'
import { getAllEntities, upsertEntity } from '@/lib/db'
import type { KnowledgeEntry } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<KnowledgeEntry>('knowledge'))
}

export async function POST(request: Request) {
  const body = await request.json()
  if (!body.title || typeof body.title !== 'string' || body.title.trim().length === 0) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 })
  }
  const validCategories = ['entity', 'concept', 'source', 'synthesis', 'log']
  if (body.category && !validCategories.includes(body.category)) {
    return NextResponse.json({ error: 'Invalid category' }, { status: 400 })
  }
  const entry = {
    id: `kb-${Date.now()}`,
    title: body.title.trim(),
    content: body.content || `# ${body.title.trim()}\n\nNew knowledge entry.`,
    category: body.category || 'concept',
    tags: Array.isArray(body.tags) ? body.tags.map((t: string) => String(t).trim()) : [],
    links: [],
    projectId: body.projectId || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('knowledge', entry.id, entry)
  return NextResponse.json(entry, { status: 201 })
}
