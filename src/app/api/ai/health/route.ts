import { NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_BACKEND_URL ?? 'http://127.0.0.1:8000';

export async function GET() {
  try {
    const resp = await fetch(`${BACKEND_URL}/api/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(2500),
    });
    if (!resp.ok) {
      return NextResponse.json(
        { backend_connected: false, status: 'unavailable' },
        { status: 200 },
      );
    }
    const data = await resp.json();
    return NextResponse.json({ backend_connected: true, ...data });
  } catch {
    return NextResponse.json(
      {
        backend_connected: false,
        status: 'offline',
        ollama_available: false,
        available_models: [],
        active_adapter: 'offline',
      },
      { status: 200 },
    );
  }
}
