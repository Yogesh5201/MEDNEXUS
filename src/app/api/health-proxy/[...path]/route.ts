import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_BACKEND_URL ?? 'http://127.0.0.1:8000';

const ALLOWED_PREFIXES = ['auth/', 'health-platform/'];

async function forward(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  const joined = path.join('/');
  if (!ALLOWED_PREFIXES.some((prefix) => joined.startsWith(prefix))) {
    return NextResponse.json({ detail: 'Unsupported proxy path.' }, { status: 400 });
  }

  const search = req.nextUrl.search;
  const targetUrl = `${BACKEND_URL}/api/${joined}${search}`;
  const headers: Record<string, string> = {};
  const auth = req.headers.get('authorization');
  if (auth) headers['Authorization'] = auth;

  const hasBody = req.method !== 'GET' && req.method !== 'HEAD';
  let body: string | undefined;
  if (hasBody) {
    body = await req.text();
    if (body) headers['Content-Type'] = 'application/json';
  }

  try {
    const resp = await fetch(targetUrl, {
      method: req.method,
      headers,
      body: hasBody && body ? body : undefined,
      cache: 'no-store',
      signal: AbortSignal.timeout(15000),
    });
    const text = await resp.text();
    try {
      const json = JSON.parse(text);
      return NextResponse.json(json, { status: resp.status });
    } catch {
      return new NextResponse(text, { status: resp.status });
    }
  } catch {
    return NextResponse.json(
      {
        detail:
          'Unable to reach the local MEDNEXUS FastAPI server on port 8000. Start it with uvicorn app.main:app --port 8000.',
      },
      { status: 503 },
    );
  }
}

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(req, context);
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(req, context);
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> },
) {
  return forward(req, context);
}
