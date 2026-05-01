import { NextResponse } from 'next/server'
import { getAllEntities, upsertEntity } from '@/lib/db'
import type { Agent } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<Agent>('agents'))
}

export async function POST(request: Request) {
  const body = await request.json()
  if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
    return NextResponse.json({ error: 'Name is required' }, { status: 400 })
  }
  const validProviders = ['anthropic', 'openai', 'google', 'local', 'custom']
  if (body.provider && !validProviders.includes(body.provider)) {
    return NextResponse.json({ error: 'Invalid provider' }, { status: 400 })
  }
  const agent: Agent = {
    id: `agent-${Date.now()}`,
    name: body.name.trim(),
    description: body.description?.trim() || '',
    model: body.model || 'claude-opus-4',
    provider: body.provider || 'anthropic',
    status: 'inactive',
    skills: [],
    projectId: body.projectId || null,
    config: body.config || { maxTokens: '4096', temperature: '0.3' },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('agents', agent.id, agent)
  return NextResponse.json(agent, { status: 201 })
}
