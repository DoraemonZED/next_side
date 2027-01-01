import { execFile } from 'node:child_process';
import { access, chmod, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
export type ContentKind = 'blog' | 'game';
export type ContentGitFailure = 'repository-missing' | 'credentials-missing' | 'origin-mismatch' | 'branch-mismatch' | 'dirty-worktree' | 'not-fast-forward' | 'git-operation';

class ContentGitError extends Error {
  constructor(message: string, readonly reason: ContentGitFailure = 'git-operation') {
    super(message);
  }
}

export function contentGitFailureReason(error: unknown): ContentGitFailure | null {
  return error instanceof ContentGitError ? error.reason : null;
}

export function contentConfig(kind: ContentKind) {
  const prefix = kind.toUpperCase();
  return {
    repository: process.env[`${prefix}_REPO`]?.trim() || '',
    branch: process.env[`${prefix}_GIT_BRANCH`]?.trim() || 'main',
    token: process.env.GITHUB_PAT?.trim() || '',
  };
}

function normalizedOrigin(value: string): string {
  const origin = value.trim().replace(/\/+$/, '');
  return /^https:\/\/github\.com\/[^/]+\/[^/]+$/i.test(origin)
    ? origin.replace(/\.git$/i, '').toLowerCase()
    : origin;
}

export function createContentGitService(kind: ContentKind, root: string) {
  const title = kind === 'blog' ? '博客' : '游戏';
  const prefix = kind.toUpperCase();
  const fail = (reason: ContentGitFailure, detail: string) => new ContentGitError(`${title}${detail}`, reason);

  async function hasRepository(): Promise<boolean> {
    return access(path.join(root, '.git')).then(() => true).catch(() => false);
  }

  // Never propagate Git stderr (which may include credentials or remote URLs).
  async function git(args: string[], network = false): Promise<string> {
    if (!(await hasRepository())) throw fail('repository-missing', ' Git 仓库尚未初始化，请先配置并部署内容仓库');
    const perform = async (env: NodeJS.ProcessEnv) => {
      try {
        return (await execFileAsync('git', ['-c', 'credential.helper=', '-c', 'core.hooksPath=/dev/null', ...args], {
          cwd: root, env, maxBuffer: 4 * 1024 * 1024, timeout: 120_000,
        })).stdout.trim();
      } catch {
        throw fail('git-operation', ' Git 操作失败，请检查仓库状态或远程认证');
      }
    };
    // Do not accept Git's ambient directory overrides in a server process.
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_INDEX_FILE', 'GIT_COMMON_DIR', 'GIT_ASKPASS', 'SSH_ASKPASS']) {
      delete (env as NodeJS.ProcessEnv)[key];
    }
    if (!network) return perform(env);
    const { token } = contentConfig(kind);
    if (!token) {
      if (args[0] !== 'fetch') throw fail('credentials-missing', '缺少 GITHUB_PAT 配置');
      return perform({ ...env, GIT_ASKPASS: '/bin/false' });
    }
    const directory = await mkdtemp(path.join(os.tmpdir(), 'content-git-'));
    const askpass = path.join(directory, 'askpass');
    try {
      await writeFile(askpass, '#!/bin/sh\ncase "$1" in\n *Username*|*username*) printf \'%s\\n\' "x-access-token";;\n *) printf \'%s\\n\' "$CONTENT_GIT_TOKEN";;\nesac\n', { mode: 0o700 });
      await chmod(askpass, 0o700);
      return await perform({ ...env, CONTENT_GIT_TOKEN: token, GIT_ASKPASS: askpass });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  /** Guard all operations against parent repos, wrong branches and mismatched push URLs. */
  async function verifyTarget(push = false): Promise<string> {
    const { repository, branch } = contentConfig(kind);
    if (await realpath(await git(['rev-parse', '--show-toplevel'])) !== await realpath(root)) {
      throw fail('repository-missing', '目录不是独立 Git 仓库');
    }
    try { await git(['check-ref-format', '--branch', branch]); }
    catch { throw fail('branch-mismatch', ` ${prefix}_GIT_BRANCH 无效`); }
    let actual = '';
    try { actual = await git(['symbolic-ref', '--quiet', '--short', 'HEAD']); } catch { /* Detached HEAD is unsafe. */ }
    if (actual !== branch) throw fail('branch-mismatch', `当前分支与 ${prefix}_GIT_BRANCH 不一致`);
    // Git-enabled instances must name the intended repository, including writes.
    if (!repository) throw fail('origin-mismatch', `缺少 ${prefix}_REPO 配置`);
    const actualOrigin = await git(['remote', 'get-url', 'origin']);
    if (normalizedOrigin(actualOrigin) !== normalizedOrigin(repository)) {
      throw fail('origin-mismatch', ` origin 与 ${prefix}_REPO 不一致`);
    }
    if (push) {
      const pushUrls = (await git(['remote', 'get-url', '--push', '--all', 'origin'])).split('\n');
      if (pushUrls.length !== 1 || normalizedOrigin(pushUrls[0]) !== normalizedOrigin(repository)) {
        throw fail('origin-mismatch', '推送地址与配置不一致');
      }
    }
    return branch;
  }

  async function requireClean(): Promise<void> {
    // A merge in progress can have a clean status after its conflicts are resolved.
    for (const ref of ['MERGE_HEAD', 'CHERRY_PICK_HEAD', 'REVERT_HEAD']) {
      try {
        await git(['rev-parse', '--verify', '--quiet', ref]);
      } catch { continue; }
      throw fail('dirty-worktree', '仓库存在未完成的 Git 操作，请先处理');
    }
    if (await git(['status', '--porcelain', '--untracked-files=all'])) {
      throw fail('dirty-worktree', '目录存在未提交的本地改动，已保留全部文件');
    }
  }

  async function pullBeforeWrite(options: { automatic?: boolean } = {}): Promise<boolean> {
    if (!(await hasRepository())) {
      if (options.automatic || contentConfig(kind).repository) throw fail('repository-missing', ' Git 仓库尚未初始化，请先配置并部署内容仓库');
      return false;
    }
    if (!options.automatic && !contentConfig(kind).token) throw fail('credentials-missing', '缺少 GITHUB_PAT 配置，不能通过页面修改仓库');
    const branch = await verifyTarget(!options.automatic);
    await requireClean();
    const before = await git(['rev-parse', 'HEAD']);
    await git(['fetch', '--no-tags', 'origin', `refs/heads/${branch}`], true);
    const target = await git(['rev-parse', 'FETCH_HEAD']);
    await verifyTarget();
    await requireClean();
    if (await git(['rev-parse', 'HEAD']) !== before) throw fail('not-fast-forward', '检查远端时本地提交已改变，已停止');
    if (target === before) return false;

    try {
      await git(['merge-base', '--is-ancestor', before, target]);
    } catch {
      if (!options.automatic) {
        // In manual/write paths, a previous local commit may still need pushing.
        // Let a strictly-ahead branch stay intact, but never accept divergence.
        try { await git(['merge-base', '--is-ancestor', target, before]); return false; }
        catch { /* divergent */ }
      }
      throw fail('not-fast-forward', '本地分支领先远端、分叉或无法快进；已保留本地提交');
    }
    try { await git(['merge', '--ff-only', target]); }
    catch { throw fail('not-fast-forward', '无法快进到远端版本，已停止'); }
    return before !== await git(['rev-parse', 'HEAD']);
  }

  return {
    pullBeforeWrite,
    async commitAndPush(): Promise<void> {
      if (!(await hasRepository())) {
        if (contentConfig(kind).repository) throw fail('repository-missing', ' Git 仓库尚未初始化');
        return;
      }
      if (!contentConfig(kind).token) throw fail('credentials-missing', '缺少 GITHUB_PAT 配置，不能写回仓库');
      const branch = await verifyTarget(true);
      // The caller holds the resource lock from the clean pull through the write.
      if (await git(['status', '--porcelain', '--untracked-files=all'])) {
        await git(['add', '-A', '--', '.']);
        await git(['-c', `user.name=${kind === 'blog' ? 'Blog' : 'Game'} Sync`, '-c', `user.email=${kind}-sync@localhost`, 'commit', '-m', `${kind} update`]);
      }
      try { await git(['push', 'origin', `HEAD:refs/heads/${branch}`], true); }
      catch { throw fail('git-operation', '已保存到本地，但推送 GitHub 失败；本地提交已保留'); }
    },
    async sync(): Promise<{ message: string }> {
      if (!(await hasRepository())) throw fail('repository-missing', ' Git 仓库尚未初始化，请先配置并部署内容仓库');
      await pullBeforeWrite({ automatic: true });
      return { message: `已获取 GitHub 中的${title}${kind === 'game' ? '代码' : ''}更新` };
    },
  };
}
