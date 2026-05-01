/**
 * SSE endpoint for live task run logs.
 * Pattern borrowed from claude-mem's progressive disclosure approach:
 * - Polls the task_run record for new log lines (DB is source of truth)
 * - Delivers only new lines since last check (delta streaming)
 * - Closes when run finishes (status = done | error)
 *
 * Usage: GET /api/tasks/[id]/stream?runId=<n>
 */
import { getTaskRun } from '@/lib/db'

export const dynamic = 'force-dynamic'

export async function GET(
  req: Request,
  { params }: { params: { id: string } }
) {
  const url    = new URL(req.url)
  const runId  = parseInt(url.searchParams.get('runId') ?? '0', 10)

  if (!runId) {
    return new Response('Missing runId', { status: 400 })
  }

  let sentLines = 0

  const stream = new ReadableStream({
    async start(controller) {
      const enc  = new TextEncoder()
      const send = (payload: object) => {
        controller.enqueue(enc.encode(`data: ${JSON.stringify(payload)}\n\n`))
      }

      // Keep alive every 15 s so proxies don't drop the connection
      const keepAliveInterval = setInterval(() => {
        controller.enqueue(enc.encode(': ping\n\n'))
      }, 15_000)

      try {
        while (true) {
          const run = getTaskRun(runId)

          if (!run) {
            send({ error: 'Run not found' })
            break
          }

          // Delta: send only new lines (progressive disclosure)
          const newLines = run.log.slice(sentLines)
          if (newLines.length > 0) {
            send({ lines: newLines, status: run.status })
            sentLines += newLines.length
          }

          if (run.status === 'done' || run.status === 'error') {
            send({ done: true, status: run.status })
            break
          }

          await new Promise(r => setTimeout(r, 300))
        }
      } finally {
        clearInterval(keepAliveInterval)
        controller.close()
      }
    },
  })

  return new Response(stream, {
    headers: {
      'Content-Type':  'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection':    'keep-alive',
      'X-Accel-Buffering': 'no', // disable nginx buffering
    },
  })
}
