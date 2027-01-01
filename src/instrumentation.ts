/** Next.js invokes register once per server runtime; never start polling in build workers or Edge. */
export async function register() {
  if (
    process.env.NEXT_RUNTIME !== 'nodejs' ||
    process.env.NODE_ENV !== 'production' ||
    process.env.NEXT_PHASE === 'phase-production-build'
  ) return;

  const { startContentAutoSync } = await import('./lib/contentAutoSync');
  startContentAutoSync('blog');
  startContentAutoSync('game');
}
