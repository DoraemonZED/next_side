import { blogGitFailureReason, blogGitService } from './blogGitService';
import { withBlogLock } from './blogLock';

const DEFAULT_INTERVAL_SECONDS = 60;
const WARNING_INTERVAL_MS = 10 * 60 * 1000;

const warningReasons = {
  'repository-missing': '博客持久化目录尚未初始化为 Git 仓库',
  'credentials-missing': '缺少博客 Git 认证配置',
  'origin-mismatch': '博客 origin 与 BLOG_REPO 配置不一致',
  'branch-mismatch': '博客当前分支与 BLOG_GIT_BRANCH 配置不一致',
  'dirty-worktree': '博客目录存在未提交的本地改动，已保留全部文件',
  'not-fast-forward': '博客本地分支领先远端、分叉或无法快进，已保留本地提交',
  'git-operation': 'Git 检查或网络认证失败',
} as const;

interface SyncState {
  needsIndex: boolean;
  lastWarningAt: number;
  running: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const processState = globalThis as typeof globalThis & {
  __nextSiteBlogAutoSync?: SyncState;
};

function readInterval(): number | null {
  // Defense in depth: instrumentation is also evaluated by Next build/dev.
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') return null;
  if (!process.env.GITHUB_PAT?.trim() || !process.env.BLOG_REPO?.trim()) return null;
  const enabled = (process.env.BLOG_AUTO_SYNC_ENABLED ?? 'true').trim().toLowerCase();
  if (['false', '0', 'off', 'no'].includes(enabled)) return null;
  if (!['true', '1', 'on', 'yes'].includes(enabled)) {
    console.warn('[blog-auto-sync] BLOG_AUTO_SYNC_ENABLED 配置无效，已禁用自动同步。');
    return null;
  }
  const value = process.env.BLOG_AUTO_SYNC_INTERVAL_SECONDS?.trim();
  if (!value) return DEFAULT_INTERVAL_SECONDS;
  const seconds = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(seconds) || seconds < 10 || seconds > 86400) {
    console.warn('[blog-auto-sync] 同步间隔无效，使用默认 60 秒。');
    return DEFAULT_INTERVAL_SECONDS;
  }
  return seconds;
}

/** Start one pull-only polling loop in the long-lived standalone Node server. */
export function startBlogAutoSync(): void {
  if (processState.__nextSiteBlogAutoSync) return;
  const configuredInterval = readInterval();
  if (configuredInterval === null) return;
  const interval: number = configuredInterval;

  const state: SyncState = { needsIndex: true, lastWarningAt: 0, running: false };
  processState.__nextSiteBlogAutoSync = state;

  function schedule(delay: number): void {
    state.timer = setTimeout(() => { void tick(); }, delay);
    state.timer.unref(); // A background timer must not prevent normal server shutdown.
  }

  async function tick(): Promise<void> {
    if (state.running) return;
    state.running = true;
    try {
      await withBlogLock(async () => {
        const changed = await blogGitService.pullBeforeWrite({ automatic: true });
        if (changed) state.needsIndex = true;
        if (!state.needsIndex) return;

        // Load the database only at runtime, after a clean, successful Git check.
        // Keep the flag set until the index transaction succeeds so it can be retried.
        const { blogService } = await import('./blogService');
        const indexedPosts = await blogService.refreshPostIndex();
        state.needsIndex = false;
        console.info(`[blog-auto-sync] ${changed ? '已获取博客新提交' : '博客索引已初始化或补刷'}，索引 ${indexedPosts} 篇。`);
      });
      if (state.lastWarningAt) {
        console.info('[blog-auto-sync] 自动同步已恢复。');
        state.lastWarningAt = 0;
      }
    } catch (error) {
      const now = Date.now();
      if (!state.lastWarningAt || now - state.lastWarningAt >= WARNING_INTERVAL_MS) {
        const reason = blogGitFailureReason(error);
        // No raw exception, command output, origin URL, path or credentials in background logs.
        console.warn(`[blog-auto-sync] ${reason ? warningReasons[reason] : '博客索引刷新或初始化失败'}；将按配置间隔重试。`);
        state.lastWarningAt = now;
      }
    } finally {
      state.running = false;
      // Schedule after completion instead of setInterval: never queue overlapping pulls.
      schedule(interval * 1000);
    }
  }

  console.info(`[blog-auto-sync] 已启用：每次检查结束后等待 ${interval} 秒。`);
  schedule(0);
}
