import { NextResponse } from 'next/server'
import { getAllEntities, upsertEntity } from '@/lib/db'
import type { Hook } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<Hook>('hooks'))
}

export async function POST(request: Request) {
  const body = await request.json()
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 })
  }
  const validTypes = ['pre-tool', 'post-tool', 'pre-commit', 'post-commit', 'on-save', 'on-error', 'scheduled', 'webhook', 'custom']
  if (body.type && !validTypes.includes(body.type)) {
    return NextResponse.json({ error: 'Invalid hook type' }, { status: 400 })
  }
  const hook = {
    id: `hook-${Date.now()}`,
    name: body.name.trim(),
    description: body.description?.trim() || '',
    type: body.type || 'custom',
    trigger: body.trigger || '',
    action: body.action || '',
    enabled: false,
    projectId: body.projectId || null,
    agentId: body.agentId || null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('hooks', hook.id, hook)
  return NextResponse.json(hook, { status: 201 })
}
