import { NextResponse } from 'next/server'
import { getAllEntities, upsertEntity } from '@/lib/db'
import type { Team } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<Team>('teams'))
}

export async function POST(req: Request) {
  const body = await req.json()
  if (!body.name || typeof body.name !== 'string') {
    return NextResponse.json({ error: 'name is required' }, { status: 400 })
  }
  const now = new Date().toISOString()
  const team: Team = {
    id: `team-${Date.now()}`,
    name: body.name.trim(),
    description: body.description?.trim() || '',
    projectId: body.projectId || null,
    members: Array.isArray(body.members) ? body.members : [],
    maxIterations: typeof body.maxIterations === 'number' ? body.maxIterations : 3,
    autoCompileKnowledge: body.autoCompileKnowledge !== false,
    createdAt: now,
    updatedAt: now,
  }
  upsertEntity('teams', team.id, team)
  return NextResponse.json(team, { status: 201 })
}
