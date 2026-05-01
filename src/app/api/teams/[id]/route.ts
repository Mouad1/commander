import { NextResponse } from 'next/server'
import { getEntity, upsertEntity, deleteEntity } from '@/lib/db'
import type { Team } from '@/lib/types'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const team = getEntity<Team>('teams', params.id)
  if (!team) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(team)
}

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const team = getEntity<Team>('teams', params.id)
  if (!team) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const patch = await req.json()
  const updated: Team = {
    ...team, ...patch, id: params.id,
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('teams', params.id, updated)
  return NextResponse.json(updated)
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const team = getEntity<Team>('teams', params.id)
  if (!team) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  deleteEntity('teams', params.id)
  return NextResponse.json({ ok: true })
}
