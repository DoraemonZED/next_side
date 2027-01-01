import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import path from 'node:path';

/** Public content uses ordinary, non-hidden path segments only. */
export function safeContentSegment(value: string): string | null {
  const segment = value.trim();
  if (!segment || segment !== value || segment.startsWith('.') || /[\\/\0]/.test(segment)) return null;
  return segment;
}

export function requiredContentSegment(value: string, label: string): string {
  const segment = safeContentSegment(value);
  if (!segment) throw new Error(`无效的${label}`);
  return segment;
}

/** The mounted repository itself must be a directory, not a symlink. */
export async function contentRoot(root: string): Promise<string> {
  const stat = await fs.lstat(root);
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw new Error('无效的内容目录');
  return fs.realpath(root);
}

/**
 * Reject every symlink below the content root, including links to hidden files
 * inside the same checkout as well as links to private data outside it.
 */
export async function resolveContentFile(root: string, segments: string[]): Promise<string> {
  const base = await contentRoot(root);
  if (!segments.length) throw new Error('无效的资源路径');
  let current = base;
  for (const [i, segment] of segments.entries()) {
    current = path.join(current, requiredContentSegment(segment, '资源路径'));
    const stat = await fs.lstat(current);
    if (stat.isSymbolicLink() || (i === segments.length - 1 ? !stat.isFile() : !stat.isDirectory())) {
      throw new Error('无效的资源路径');
    }
  }
  const resolved = await fs.realpath(current);
  if (!resolved.startsWith(base + path.sep)) throw new Error('无效的资源路径');
  return resolved;
}

export async function readContentFile(root: string, segments: string[]): Promise<Buffer> {
  const resolved = await resolveContentFile(root, segments);
  // Guard against a final-component symlink swap and avoid reading directories.
  const handle = await fs.open(resolved, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    if (!(await handle.stat()).isFile()) throw new Error('无效的资源路径');
    return await handle.readFile();
  } finally {
    await handle.close();
  }
}
