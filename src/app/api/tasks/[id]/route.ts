import { NextResponse } from 'next/server'
import { getEntity, upsertEntity } from '@/lib/db'
import type { Task } from '@/lib/types'

// GET /api/tasks/[id]
export async function GET(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const task = getEntity<Task>('tasks', params.id)
  if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json(task)
}

// PATCH /api/tasks/[id]  — update status / any field
export async function PATCH(
  req: Request,
  { params }: { params: { id: string } }
) {
  const task = getEntity<Task>('tasks', params.id)
  if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const body = await req.json()
  const updated: Task = {
    ...task,
    ...body,
    id: params.id, // prevent id override
    updatedAt: new Date().toISOString(),
  }
  upsertEntity('tasks', params.id, updated)
  return NextResponse.json(updated)
}

// DELETE /api/tasks/[id]
export async function DELETE(
  _req: Request,
  { params }: { params: { id: string } }
) {
  const task = getEntity<Task>('tasks', params.id)
  if (!task) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const { deleteEntity } = await import('@/lib/db')
  deleteEntity('tasks', params.id)
  return NextResponse.json({ ok: true })
}
