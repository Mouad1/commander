/**
 * Provider-agnostic LLM router.
 *
 * Supports: anthropic · openai · google (Gemini) · local (Ollama)
 *
 * Usage:
 *   const text = await callLLM({ provider, model, apiKey, system, messages })
 *   for await (const chunk of streamLLM({ ... })) { ... }
 *
 * All providers normalise to the same streaming interface so callers don't
 * have to branch on provider logic.
 */

export interface LLMMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export interface LLMCallOptions {
  provider: 'anthropic' | 'openai' | 'google' | 'local' | 'custom'
  model: string
  apiKey?: string | null
  /** Ollama base URL or custom OpenAI-compatible base URL */
  baseUrl?: string
  system?: string
  messages: LLMMessage[]
  maxTokens?: number
  temperature?: number
  tools?: LLMTool[]
}

export interface LLMTool {
  name: string
  description: string
  parameters: Record<string, unknown>   // JSON Schema object
}

export interface LLMResponse {
  content: string
  inputTokens?: number
  outputTokens?: number
  toolCalls?: Array<{ name: string; input: Record<string, unknown> }>
}

// ── Non-streaming call ────────────────────────────────────────────────────────

export async function callLLM(opts: LLMCallOptions): Promise<LLMResponse> {
  switch (opts.provider) {
    case 'anthropic': return callAnthropic(opts)
    case 'openai':    return callOpenAI(opts)
    case 'google':    return callGemini(opts)
    case 'local':
    case 'custom':    return callOllamaCompat(opts)
    default:          throw new Error(`Unknown provider: ${opts.provider}`)
  }
}

// ── Streaming call (yields text chunks) ──────────────────────────────────────

export async function* streamLLM(opts: LLMCallOptions): AsyncGenerator<string> {
  switch (opts.provider) {
    case 'anthropic': yield* streamAnthropic(opts); break
    case 'openai':    yield* streamOpenAI(opts);    break
    case 'google':    yield* streamGemini(opts);    break
    case 'local':
    case 'custom':    yield* streamOllamaCompat(opts); break
    default: throw new Error(`Unknown provider: ${opts.provider}`)
  }
}

// ── Anthropic ─────────────────────────────────────────────────────────────────

async function callAnthropic(opts: LLMCallOptions): Promise<LLMResponse> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: opts.apiKey! })
  const tools = opts.tools?.map(t => ({
    name: t.name,
    description: t.description,
    input_schema: t.parameters as Parameters<typeof client.messages.create>[0] extends { tools?: Array<infer T> } ? T extends { input_schema: infer S } ? S : never : never,
  }))
  const resp = await client.messages.create({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 2048,
    system: opts.system,
    messages: opts.messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
    ...(tools?.length ? { tools: tools as Parameters<typeof client.messages.create>[0]['tools'] } : {}),
  })
  const textBlocks = resp.content.filter(b => b.type === 'text')
  const toolBlocks = resp.content.filter(b => b.type === 'tool_use')
  return {
    content: textBlocks.map(b => (b as { type: 'text'; text: string }).text).join(''),
    inputTokens: resp.usage.input_tokens,
    outputTokens: resp.usage.output_tokens,
    toolCalls: toolBlocks.map(b => ({
      name: (b as { type: 'tool_use'; name: string; input: Record<string, unknown> }).name,
      input: (b as { type: 'tool_use'; name: string; input: Record<string, unknown> }).input,
    })),
  }
}

async function* streamAnthropic(opts: LLMCallOptions): AsyncGenerator<string> {
  const { default: Anthropic } = await import('@anthropic-ai/sdk')
  const client = new Anthropic({ apiKey: opts.apiKey! })
  const stream = client.messages.stream({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 2048,
    system: opts.system,
    messages: opts.messages.filter(m => m.role !== 'system').map(m => ({
      role: m.role as 'user' | 'assistant',
      content: m.content,
    })),
  })
  for await (const chunk of stream) {
    if (chunk.type === 'content_block_delta' && chunk.delta.type === 'text_delta') {
      yield chunk.delta.text
    }
  }
}

// ── OpenAI ────────────────────────────────────────────────────────────────────

async function callOpenAI(opts: LLMCallOptions): Promise<LLMResponse> {
  const { default: OpenAI } = await import('openai')
  const client = new OpenAI({
    apiKey: opts.apiKey!,
    ...(opts.baseUrl ? { baseURL: opts.baseUrl } : {}),
  })
  const msgs: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = []
  if (opts.system) msgs.push({ role: 'system', content: opts.system })
  msgs.push(...opts.messages.filter(m => m.role !== 'system') as typeof msgs)

  const tools = opts.tools?.map(t => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description,
      parameters: t.parameters,
    },
  }))

  const resp = await client.chat.completions.create({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 2048,
    temperature: opts.temperature ?? 0.3,
    messages: msgs,
    ...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
  })
  const choice = resp.choices[0]
  const toolCalls = choice.message.tool_calls
    ?.filter(tc => tc.type === 'function')
    .map(tc => ({
      name: (tc as { type: 'function'; function: { name: string; arguments: string } }).function.name,
      input: JSON.parse((tc as { type: 'function'; function: { name: string; arguments: string } }).function.arguments || '{}') as Record<string, unknown>,
    }))
  return {
    content: choice.message.content ?? '',
    inputTokens: resp.usage?.prompt_tokens,
    outputTokens: resp.usage?.completion_tokens,
    toolCalls,
  }
}

async function* streamOpenAI(opts: LLMCallOptions): AsyncGenerator<string> {
  const { default: OpenAI } = await import('openai')
  const client = new OpenAI({
    apiKey: opts.apiKey!,
    ...(opts.baseUrl ? { baseURL: opts.baseUrl } : {}),
  })
  const msgs: Array<{ role: 'system' | 'user' | 'assistant'; content: string }> = []
  if (opts.system) msgs.push({ role: 'system', content: opts.system })
  msgs.push(...opts.messages.filter(m => m.role !== 'system') as typeof msgs)

  const stream = await client.chat.completions.create({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 2048,
    temperature: opts.temperature ?? 0.3,
    messages: msgs,
    stream: true,
  })
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content
    if (delta) yield delta
  }
}

// ── Google Gemini (REST) ──────────────────────────────────────────────────────

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta'

function buildGeminiBody(opts: LLMCallOptions) {
  const parts: Array<{ text: string }> = []
  if (opts.system) parts.push({ text: `[System] ${opts.system}` })
  for (const m of opts.messages) {
    parts.push({ text: `[${m.role}] ${m.content}` })
  }
  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      maxOutputTokens: opts.maxTokens ?? 2048,
      temperature: opts.temperature ?? 0.3,
    },
  }
}

async function callGemini(opts: LLMCallOptions): Promise<LLMResponse> {
  const url = `${GEMINI_BASE}/models/${opts.model}:generateContent?key=${opts.apiKey}`
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildGeminiBody(opts)),
  })
  if (!resp.ok) throw new Error(`Gemini API error ${resp.status}: ${await resp.text()}`)
  const data = await resp.json() as {
    candidates: Array<{ content: { parts: Array<{ text: string }> } }>
    usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number }
  }
  const text = data.candidates?.[0]?.content?.parts?.map(p => p.text).join('') ?? ''
  return {
    content: text,
    inputTokens: data.usageMetadata?.promptTokenCount,
    outputTokens: data.usageMetadata?.candidatesTokenCount,
  }
}

async function* streamGemini(opts: LLMCallOptions): AsyncGenerator<string> {
  const url = `${GEMINI_BASE}/models/${opts.model}:streamGenerateContent?alt=sse&key=${opts.apiKey}`
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildGeminiBody(opts)),
  })
  if (!resp.ok) throw new Error(`Gemini stream error ${resp.status}: ${await resp.text()}`)
  const reader = resp.body!.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const json = line.slice(6).trim()
      if (json === '[DONE]') return
      try {
        const chunk = JSON.parse(json) as { candidates?: Array<{ content: { parts: Array<{ text: string }> } }> }
        const text = chunk.candidates?.[0]?.content?.parts?.map(p => p.text).join('') ?? ''
        if (text) yield text
      } catch { /* ignore malformed lines */ }
    }
  }
}

// ── Ollama / OpenAI-compatible ────────────────────────────────────────────────

const OLLAMA_BASE = 'http://localhost:11434'

function ollamaBase(opts: LLMCallOptions): string {
  return opts.baseUrl ?? OLLAMA_BASE
}

interface OllamaMessage { role: string; content: string }

function buildOllamaMsgs(opts: LLMCallOptions): OllamaMessage[] {
  const out: OllamaMessage[] = []
  if (opts.system) out.push({ role: 'system', content: opts.system })
  out.push(...opts.messages.filter(m => m.role !== 'system'))
  return out
}

async function callOllamaCompat(opts: LLMCallOptions): Promise<LLMResponse> {
  const base = ollamaBase(opts)
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (opts.apiKey) headers['Authorization'] = `Bearer ${opts.apiKey}`

  const tools = opts.tools?.map(t => ({
    type: 'function' as const,
    function: { name: t.name, description: t.description, parameters: t.parameters },
  }))

  const resp = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: opts.model,
      messages: buildOllamaMsgs(opts),
      stream: false,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
      ...(tools?.length ? { tools, tool_choice: 'auto' } : {}),
    }),
  })
  if (!resp.ok) throw new Error(`Ollama API error ${resp.status}: ${await resp.text()}`)
  const data = await resp.json() as {
    choices: Array<{
      message: {
        content?: string | null
        tool_calls?: Array<{ function: { name: string; arguments: string } }>
      }
    }>
    usage?: { prompt_tokens?: number; completion_tokens?: number }
  }
  const choice = data.choices[0]
  const toolCalls = choice.message.tool_calls?.map(tc => ({
    name: tc.function.name,
    input: JSON.parse(tc.function.arguments || '{}') as Record<string, unknown>,
  }))
  return {
    content: choice.message.content ?? '',
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
    toolCalls,
  }
}

async function* streamOllamaCompat(opts: LLMCallOptions): AsyncGenerator<string> {
  const base = ollamaBase(opts)
  const headers: Record<string, string> = { 'Content-Type': 'application/json' }
  if (opts.apiKey) headers['Authorization'] = `Bearer ${opts.apiKey}`

  const resp = await fetch(`${base}/v1/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: opts.model,
      messages: buildOllamaMsgs(opts),
      stream: true,
      ...(opts.maxTokens ? { max_tokens: opts.maxTokens } : {}),
    }),
  })
  if (!resp.ok) throw new Error(`Ollama stream error ${resp.status}: ${await resp.text()}`)
  const reader = resp.body!.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    const lines = buf.split('\n')
    buf = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const json = line.slice(6).trim()
      if (json === '[DONE]') return
      try {
        const chunk = JSON.parse(json) as { choices?: Array<{ delta?: { content?: string } }> }
        const text = chunk.choices?.[0]?.delta?.content ?? ''
        if (text) yield text
      } catch { /* skip */ }
    }
  }
}
