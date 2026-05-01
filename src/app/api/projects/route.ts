import { NextResponse } from 'next/server'
import { getAllEntities, upsertEntity } from '@/lib/db'
import type { Project } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<Project>('projects'))
}

export async function POST(request: Request) {
  const body = await request.json()
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 })
  }
  const project: Project = {
    id: `proj-${Date.now()}`,
    name: body.name.trim(),
    description: body.description?.trim() || '',
    status: 'draft',
    color: body.color || '#6366f1',
    agents: [],
    skills: [],
    hooks: [],
    tasks: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('projects', project.id, project)
  return NextResponse.json(project, { status: 201 })
}
