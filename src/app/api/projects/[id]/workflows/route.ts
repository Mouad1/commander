/**
 * GET /api/projects/[id]/workflows  — recent workflow runs for a project
 *      with attached pending suggestions count.
 */
import { NextResponse } from 'next/server'
import { listWorkflowRunsForProject, listSuggestions, getEntity } from '@/lib/db'
import type { Task } from '@/lib/types'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const runs = listWorkflowRunsForProject(params.id)
  const enriched = runs.map(run => {
    const sugs = listSuggestions(run.id)
    const task = getEntity<Task>('tasks', run.taskId)
    return {
      ...run,
      taskTitle: task?.title ?? '(deleted)',
      pendingSuggestions: sugs.filter(s => s.status === 'pending').length,
      totalSuggestions: sugs.length,
    }
  })
  return NextResponse.json(enriched)
}
