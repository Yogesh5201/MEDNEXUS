import { NextRequest, NextResponse } from 'next/server';

const BACKEND_URL = process.env.MEDNEXUS_AI_BACKEND_URL || 'http://127.0.0.1:8000';

export async function POST(req: NextRequest) {
  try {
    const buf = await req.arrayBuffer();
    const contentType = req.headers.get('content-type') || 'application/octet-stream';
    const resp = await fetch(`${BACKEND_URL}/api/imaging/inspect-dicom`, {
      method: 'POST',
      headers: { 'content-type': contentType },
      body: buf,
    });
    const data = await resp.json();
    return NextResponse.json(data, { status: resp.status });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : 'Local FastAPI imaging backend unavailable.' },
      { status: 503 },
    );
  }
}
