import { NextResponse } from 'next/server';
import path from 'node:path';
import { runtimeDataDirectory } from '@/lib/runtimePaths';
import { readContentFile } from '@/lib/contentPaths';

const MIME_TYPES: Record<string, string> = {
  '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.wasm': 'application/wasm',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
};

export async function GET(_request: Request, { params }: { params: Promise<{ gameName: string; filePath: string[] }> }) {
  const { gameName, filePath } = await params;
  try {
    const file = await readContentFile(runtimeDataDirectory('game'), [gameName, ...filePath]);
    return new NextResponse(new Uint8Array(file), {
      headers: {
        'Content-Type': MIME_TYPES[path.extname(filePath[filePath.length - 1]).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'X-Content-Type-Options': 'nosniff',
      },
    });
  } catch {
    return new NextResponse('Game asset not found', { status: 404 });
  }
}
