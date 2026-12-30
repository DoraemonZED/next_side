// A single lock across route bundles, instrumentation and module reloads in
// one Next.js Node process. Never hold it across the polling delay.
const processState = globalThis as typeof globalThis & {
  __nextSiteBlogLock?: { pending: Promise<void> };
};
const state = processState.__nextSiteBlogLock ??= { pending: Promise.resolve() };

/** Serialize blog writes and Git operations in this single application process. */
export async function withBlogLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = state.pending;
  let release!: () => void;
  state.pending = new Promise<void>((resolve) => {
    release = resolve;
  });

  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}
