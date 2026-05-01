/**
 * SSE stream for a workflow run — emits new messages + suggestions + status.
 * GET /api/workflows/[id]/stream
 */
import { getWorkflowRun, listMessages, listSuggestions } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const id = parseInt(params.id, 10)
  if (!id) return new Response('Bad runId', { status: 400 })

  let lastMsgId = 0
  let lastSugCount = 0
  let lastStatus = ''

  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder()
      const send = (p: object) => controller.enqueue(enc.encode(`data: ${JSON.stringify(p)}\n\n`))
      const ping = setInterval(() => controller.enqueue(enc.encode(': ping\n\n')), 15000)
      try {
        // Initial snapshot
        const run0 = getWorkflowRun(id)
        if (!run0) { send({ error: 'Not found' }); return }
        send({ snapshot: { run: run0, messages: listMessages(id), suggestions: listSuggestions(id) } })
        lastMsgId    = listMessages(id).at(-1)?.id ?? 0
        lastSugCount = listSuggestions(id).length
        lastStatus   = run0.status

        while (true) {
          await new Promise(r => setTimeout(r, 400))
          const run = getWorkflowRun(id)
          if (!run) { send({ error: 'Run vanished' }); break }

          const newMsgs = listMessages(id, lastMsgId)
          if (newMsgs.length) {
            send({ messages: newMsgs })
            lastMsgId = newMsgs[newMsgs.length - 1].id
          }
          const sugs = listSuggestions(id)
          if (sugs.length !== lastSugCount) {
            send({ suggestions: sugs })
            lastSugCount = sugs.length
          }
          if (run.status !== lastStatus) {
            send({ status: run.status, run })
            lastStatus = run.status
          }
          if (run.status === 'done' || run.status === 'rejected' || run.status === 'error') {
            send({ done: true, status: run.status })
            break
          }
        }
      } finally {
        clearInterval(ping)
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection':    'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
