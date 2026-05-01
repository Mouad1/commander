/**
 * Resolve a pending agent suggestion.
 * POST /api/suggestions/[id]
 * body: { decision: 'approved' | 'rejected' | 'revised', feedback?: string }
 */
import { NextResponse } from 'next/server'
import { resolvePendingSuggestion } from '@/lib/orchestrator'

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const id = parseInt(params.id, 10)
  const body = await req.json()
  const decision = body?.decision
  if (!['approved', 'rejected', 'revised'].includes(decision)) {
    return NextResponse.json({ error: 'invalid decision' }, { status: 400 })
  }
  try {
    await resolvePendingSuggestion(id, decision, body.feedback)
    return NextResponse.json({ ok: true })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 400 })
  }
}
