import { contentConfig, contentGitFailureReason, type ContentKind } from './contentGitService';
import { blogGitService } from './blogGitService';
import { gameGitService } from './gameGitService';
import { withBlogLock } from './blogLock';
import { withGameLock } from './gameLock';

const DEFAULT_INTERVAL_SECONDS = 60;
const WARNING_INTERVAL_MS = 10 * 60 * 1000;
const warningReasons = {
  'repository-missing': '持久化目录尚未初始化为 Git 仓库',
  'credentials-missing': '缺少 Git 认证配置',
  'origin-mismatch': 'origin 与仓库配置不一致',
  'branch-mismatch': '当前分支与配置不一致',
  'dirty-worktree': '存在未提交的本地改动，已保留全部文件',
  'not-fast-forward': '本地分支领先远端、分叉或无法快进，已保留本地提交',
  'git-operation': 'Git 检查或网络认证失败',
} as const;

interface SyncState {
  needsIndex: boolean;
  lastWarningAt: number;
  running: boolean;
  timer?: ReturnType<typeof setTimeout>;
}

const processState = globalThis as typeof globalThis & {
  __nextSiteContentAutoSync?: Partial<Record<ContentKind, SyncState>>;
};

function readInterval(kind: ContentKind): number | null {
  if (process.env.NODE_ENV !== 'production' || process.env.NEXT_PHASE === 'phase-production-build') return null;
  const { repository } = contentConfig(kind);
  if (!repository) return null;
  const prefix = kind.toUpperCase();
  const enabled = (process.env[`${prefix}_AUTO_SYNC_ENABLED`] ?? 'true').trim().toLowerCase();
  if (['false', '0', 'off', 'no'].includes(enabled)) return null;
  if (!['true', '1', 'on', 'yes'].includes(enabled)) {
    console.warn(`[${kind}-auto-sync] ${prefix}_AUTO_SYNC_ENABLED 配置无效，已禁用自动同步。`);
    return null;
  }
  const value = process.env[`${prefix}_AUTO_SYNC_INTERVAL_SECONDS`]?.trim();
  if (!value) return DEFAULT_INTERVAL_SECONDS;
  const seconds = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(seconds) || seconds < 10 || seconds > 86400) {
    console.warn(`[${kind}-auto-sync] 同步间隔无效，使用默认 60 秒。`);
    return DEFAULT_INTERVAL_SECONDS;
  }
  return seconds;
}

/** Separate pull-only polling loops for each repository, shared across Node route bundles. */
export function startContentAutoSync(kind: ContentKind): void {
  const states = processState.__nextSiteContentAutoSync ??= {};
  if (states[kind]) return;
  const configuredInterval = readInterval(kind);
  if (configuredInterval === null) return;
  const interval: number = configuredInterval;
  const state: SyncState = { needsIndex: kind === 'blog', lastWarningAt: 0, running: false };
  states[kind] = state;
  const withLock = kind === 'blog' ? withBlogLock : withGameLock;
  const service = kind === 'blog' ? blogGitService : gameGitService;
  const label = kind === 'blog' ? '博客' : '游戏';

  function schedule(delay: number) {
    state.timer = setTimeout(() => { void tick(); }, delay);
    state.timer.unref();
  }

  async function tick() {
    if (state.running) return;
    state.running = true;
    try {
      await withLock(async () => {
        const changed = await service.pullBeforeWrite({ automatic: true });
        if (kind === 'blog') {
          if (changed) state.needsIndex = true;
          if (!state.needsIndex) return;
          // Blog search uses SQLite; game listings read games.json live.
          const { blogService } = await import('./blogService');
          const count = await blogService.refreshPostIndex();
          state.needsIndex = false;
          console.info(`[blog-auto-sync] ${changed ? '已获取博客新提交' : '博客索引已初始化或补刷'}，索引 ${count} 篇。`);
        } else if (changed) {
          console.info('[game-auto-sync] 已获取游戏新提交。');
        }
      });
      if (state.lastWarningAt) {
        console.info(`[${kind}-auto-sync] 自动同步已恢复。`);
        state.lastWarningAt = 0;
      }
    } catch (error) {
      const now = Date.now();
      if (!state.lastWarningAt || now - state.lastWarningAt >= WARNING_INTERVAL_MS) {
        const reason = contentGitFailureReason(error);
        console.warn(`[${kind}-auto-sync] ${label}${reason ? warningReasons[reason] : '同步后处理失败'}；将按配置间隔重试。`);
        state.lastWarningAt = now;
      }
    } finally {
      state.running = false;
      schedule(interval * 1000);
    }
  }
  console.info(`[${kind}-auto-sync] 已启用：每次检查结束后等待 ${interval} 秒。`);
  schedule(0);
}
