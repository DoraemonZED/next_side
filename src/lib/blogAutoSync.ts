import { startContentAutoSync } from './contentAutoSync';

/** Preserve the existing entry point; polling now shares implementation with games. */
export function startBlogAutoSync(): void {
  startContentAutoSync('blog');
}
