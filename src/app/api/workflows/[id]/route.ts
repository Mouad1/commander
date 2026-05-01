import { NextResponse } from 'next/server'
import { getWorkflowRun, listSuggestions, listMessages } from '@/lib/db'

// GET /api/workflows/[id] → { run, messages, suggestions }
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = parseInt(params.id, 10)
  const run = getWorkflowRun(id)
  if (!run) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({
    run,
    messages: listMessages(id),
    suggestions: listSuggestions(id),
  })
}
