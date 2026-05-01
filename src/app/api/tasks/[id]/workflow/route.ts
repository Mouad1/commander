/**
 * Start a multi-agent workflow on a task.
 * POST body (optional): { teamId?: string }
 * Returns the new workflow runId.
 */
import { NextResponse } from 'next/server'
import { startWorkflow } from '@/lib/orchestrator'
import { listWorkflowRunsForTask } from '@/lib/db'

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const body = await req.json().catch(() => ({} as { teamId?: string }))
    const runId = await startWorkflow(params.id, { teamId: body.teamId })
    return NextResponse.json({ runId }, { status: 202 })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }
}

// GET /api/tasks/[id]/workflow → list of workflow runs for this task (newest first)
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  return NextResponse.json(listWorkflowRunsForTask(params.id))
}
