import { NextResponse } from 'next/server'
import { getEntity, upsertEntity, deleteEntity } from '@/lib/db'
import type { Project } from '@/lib/types'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  const existing = getEntity<Project>('projects', params.id)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await request.json()
  const updated: Project = {
    ...existing,
    ...body,
    id: params.id, // prevent id override
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('projects', params.id, updated)
  return NextResponse.json(updated)
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const existing = getEntity('projects', params.id)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  deleteEntity('projects', params.id)
  return NextResponse.json({ ok: true })
}
