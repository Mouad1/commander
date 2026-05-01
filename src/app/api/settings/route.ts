import { NextResponse } from 'next/server'
import { getAllSettings, setAllSettings } from '@/lib/db'

// GET /api/settings
export async function GET() {
  const settings = getAllSettings()
  // Never expose raw API keys in the response body — mask them
  const safe: Record<string, string> = {}
  for (const [k, v] of Object.entries(settings)) {
    if (k.toLowerCase().startsWith('apikey') && v) {
      safe[k] = v.slice(0, 4) + '••••••••' + v.slice(-4)
    } else {
      safe[k] = v
    }
  }
  return NextResponse.json(safe)
}

// POST /api/settings  — saves all key/value pairs
// Sensitive keys sent as-is (not masked) will be stored.
// Frontend only sends unmasked values when user has edited them.
export async function POST(req: Request) {
  const body = await req.json()
  if (typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Expected JSON object' }, { status: 400 })
  }
  // Sanitise: only accept string values, ignore masked placeholders
  const filtered: Record<string, string> = {}
  for (const [k, v] of Object.entries(body)) {
    if (typeof v === 'string' && !v.includes('••••••••')) {
      filtered[k] = v
    }
  }
  setAllSettings(filtered)
  return NextResponse.json({ ok: true })
}
