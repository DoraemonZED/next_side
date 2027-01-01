import type { ContentKind } from './contentGitService';

// Shared across route bundles and instrumentation; different content repositories
// have independent queues so a slow blog fetch does not block game writes.
const processState = globalThis as typeof globalThis & {
  __nextSiteContentLocks?: Partial<Record<ContentKind, Promise<void>>>;
};
const pending = processState.__nextSiteContentLocks ??= {};

export async function withContentLock<T>(kind: ContentKind, work: () => Promise<T>): Promise<T> {
  const previous = pending[kind] ?? Promise.resolve();
  let release!: () => void;
  pending[kind] = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}
