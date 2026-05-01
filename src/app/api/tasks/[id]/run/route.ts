import { NextResponse } from 'next/server'
import { executeTask } from '@/lib/executor'

// POST /api/tasks/[id]/run
// Triggers real execution. Returns runId immediately; client subscribes to /stream.
export async function POST(
  _req: Request,
  { params }: { params: { id: string } }
) {
  try {
    const runId = await executeTask(params.id)
    return NextResponse.json({ runId }, { status: 202 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }
}
