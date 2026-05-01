import { NextResponse } from 'next/server'
import { getEntity, upsertEntity, deleteEntity } from '@/lib/db'
import type { KnowledgeEntry } from '@/lib/types'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  const existing = getEntity<KnowledgeEntry>('knowledge', params.id)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await request.json()
  const updated: KnowledgeEntry = {
    ...existing,
    ...body,
    id: params.id,
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('knowledge', params.id, updated)
  return NextResponse.json(updated)
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const existing = getEntity('knowledge', params.id)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  deleteEntity('knowledge', params.id)
  return NextResponse.json({ ok: true })
}
