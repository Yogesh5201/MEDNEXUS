import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_AI_BACKEND_URL || 'http://127.0.0.1:8000';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const q = searchParams.get('q') || '';
    const source = searchParams.get('source') || 'all';
    const limit = searchParams.get('limit') || '4';
    const resp = await fetch(
      `${BACKEND_URL}/api/research/search?q=${encodeURIComponent(q)}&source=${encodeURIComponent(source)}&limit=${encodeURIComponent(limit)}`,
      { cache: 'no-store' },
    );
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Research backend unavailable.' },
      { status: 503 },
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const resp = await fetch(`${BACKEND_URL}/api/research/summarize-evidence`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Research synthesis backend unavailable.' },
      { status: 503 },
    );
  }
}
