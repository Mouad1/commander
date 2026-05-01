import { NextResponse } from 'next/server'
import { getAllEntities, upsertEntity } from '@/lib/db'
import type { Task } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<Task>('tasks'))
}

export async function POST(request: Request) {
  const body = await request.json()
  if (!body.title || typeof body.title !== 'string' || body.title.trim().length === 0) {
    return NextResponse.json({ error: 'Title is required' }, { status: 400 })
  }
  const now = new Date().toISOString()
  const task: Task = {
    id: `task-${Date.now()}`,
    title: body.title.trim(),
    description: body.description?.trim() || '',
    status: body.runMode === 'immediate' ? 'in-progress' : 'todo',
    priority: body.priority || 'medium',
    projectId: body.projectId || null,
    agentId: body.agentId || null,
    dueDate: body.dueDate || null,
    tags: Array.isArray(body.tags) ? body.tags : [],
    runMode: body.runMode || 'manual',
    cronExpression: body.cronExpression || null,
    lastRunAt: null,
    nextRunAt: null,
    runLog: [],
    createdAt: now,
    updatedAt: now,
  }
  upsertEntity('tasks', task.id, task)
  return NextResponse.json(task, { status: 201 })
}
