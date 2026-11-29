import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_BACKEND_URL ?? 'http://127.0.0.1:8000';

const ALLOWED_TOOLS = new Set([
  'analyze-labs',
  'analyze-document',
  'analyze-medications',
  'analyze-imaging-report',
  'doctor-copilot',
]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ tool: string }> },
) {
  const { tool } = await context.params;
  if (tool !== 'eval-summary' && tool !== 'anatomy-audit') {
    return NextResponse.json({ detail: 'Method not supported for this tool.' }, { status: 404 });
  }
  try {
    const resp = await fetch(`${BACKEND_URL}/api/ai/${tool}`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Evaluation endpoint unreachable.' },
      { status: 503 },
    );
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ tool: string }> },
) {
  const { tool } = await context.params;
  if (!ALLOWED_TOOLS.has(tool)) {
    return NextResponse.json({ detail: 'Unknown AI clinical tool.' }, { status: 404 });
  }

  try {
    const headers: Record<string, string> = {};
    const auth = req.headers.get('authorization');
    if (auth) headers['Authorization'] = auth;
    const contentType = req.headers.get('content-type') || 'application/json';
    headers['Content-Type'] = contentType;

    const rawBody = await req.arrayBuffer();
    const resp = await fetch(`${BACKEND_URL}/api/ai/${tool}`, {
      method: 'POST',
      headers,
      body: rawBody,
      signal: AbortSignal.timeout(30000),
    });
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Medical AI backend unreachable.' },
      { status: 503 },
    );
  }
}
