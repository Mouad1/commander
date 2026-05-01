import { NextResponse } from 'next/server'
import { getEntity, upsertEntity, deleteEntity } from '@/lib/db'
import type { Hook } from '@/lib/types'

export async function PUT(request: Request, { params }: { params: { id: string } }) {
  const existing = getEntity<Hook>('hooks', params.id)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const body = await request.json()
  const updated: Hook = { ...existing, ...body, id: params.id }
  upsertEntity('hooks', params.id, updated)
  return NextResponse.json(updated)
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const existing = getEntity('hooks', params.id)
  if (!existing) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  deleteEntity('hooks', params.id)
  return NextResponse.json({ ok: true })
}
