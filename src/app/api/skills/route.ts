import { NextResponse } from 'next/server'
import { getAllEntities } from '@/lib/db'
import type { Skill } from '@/lib/types'

export async function GET() {
  return NextResponse.json(getAllEntities<Skill>('skills'))
}
