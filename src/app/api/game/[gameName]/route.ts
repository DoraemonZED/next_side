import { NextRequest, NextResponse } from 'next/server';
import { runtimeDataDirectory } from '@/lib/runtimePaths';
import { readContentFile } from '@/lib/contentPaths';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ gameName: string }> }
) {
  const { gameName } = await params;
  try {
    const file = await readContentFile(runtimeDataDirectory('game'), [gameName, 'index.html']);
    return new NextResponse(file.toString('utf8'), {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse('Game not found', { status: 404 });
  }
}
