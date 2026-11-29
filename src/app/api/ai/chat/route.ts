import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_BACKEND_URL ?? 'http://127.0.0.1:8000';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const auth = req.headers.get('authorization');
    const resp = await fetch(`${BACKEND_URL}/api/ai/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(auth ? { Authorization: auth } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch {
    return NextResponse.json(
      {
        error:
          'Unable to reach the local Medical AI service on port 8000. Start FastAPI (uvicorn app.main:app --port 8000) and retry.',
      },
      { status: 503 },
    );
  }
}
