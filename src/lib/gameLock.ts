const processState = globalThis as typeof globalThis & {
  __nextSiteGameLock?: { pending: Promise<void> };
};
const state = processState.__nextSiteGameLock ??= { pending: Promise.resolve() };

/** Serialize game writes and Git across route bundles and instrumentation. */
export async function withGameLock<T>(work: () => Promise<T>): Promise<T> {
  const previous = state.pending;
  let release!: () => void;
  state.pending = new Promise<void>((resolve) => { release = resolve; });
  await previous;
  try {
    return await work();
  } finally {
    release();
  }
}
