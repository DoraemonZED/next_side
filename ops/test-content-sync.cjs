const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const Module = require('node:module');

// Compile just the dependency-free shared service in memory, without touching
// the production application, its actual content repositories or credentials.
const source = path.resolve(__dirname, '../src/lib/contentGitService.ts');
const testModule = new Module(source, module);
testModule.filename = source;
testModule.paths = module.paths;
testModule._compile(ts.transpileModule(fs.readFileSync(source, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, source);
const { createContentGitService, contentGitFailureReason } = testModule.exports;
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
}).trim();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'content-repos-'));

async function rejectReason(fn, reason) {
  await assert.rejects(fn, error => contentGitFailureReason(error) === reason);
}

async function scenario(kind) {
  const prefix = kind.toUpperCase();
  const remote = path.join(dir, kind + '.git');
  const upstream = path.join(dir, kind + '-upstream');
  const checkout = path.join(dir, kind + '-checkout');
  git(dir, 'init', '--bare', '--initial-branch=content', remote);
  git(dir, 'clone', remote, upstream);
  const name = kind === 'blog' ? 'categories.json' : 'games.json';
  const write = (root, content) => fs.writeFileSync(path.join(root, name), content);
  const commit = (root, content) => {
    write(root, content);
    git(root, 'add', name);
    git(root, 'commit', '-m', content);
  };
  commit(upstream, 'initial');
  git(upstream, 'push', 'origin', 'content');
  git(dir, 'clone', '--branch', 'content', remote, checkout);

  process.env[prefix + '_REPO'] = remote;
  process.env[prefix + '_GIT_BRANCH'] = 'content';
  process.env.GITHUB_PAT = 'fake-token-for-local-repo-only';

  const service = createContentGitService(kind, checkout);
  assert.equal(await service.pullBeforeWrite({ automatic: true }), false);
  delete process.env.GITHUB_PAT;
  await rejectReason(() => service.pullBeforeWrite(), 'credentials-missing');
  await rejectReason(() => service.commitAndPush(), 'credentials-missing');
  commit(upstream, 'second');
  git(upstream, 'push', 'origin', 'content');
  assert.equal(await service.pullBeforeWrite({ automatic: true }), true);
  assert.equal(fs.readFileSync(path.join(checkout, name), 'utf8'), 'second');
  assert.equal(await service.pullBeforeWrite({ automatic: true }), false);
  assert.deepEqual(await service.sync(), { message: kind === 'blog' ? '已获取 GitHub 中的博客更新' : '已获取 GitHub 中的游戏代码更新' });
  process.env.GITHUB_PAT = 'fake-token-for-local-repo-only';

  write(checkout, 'local edit');
  await rejectReason(() => service.pullBeforeWrite({ automatic: true }), 'dirty-worktree');
  assert.equal(fs.readFileSync(path.join(checkout, name), 'utf8'), 'local edit');
  write(checkout, 'second');
  const extra = path.join(checkout, 'untracked.txt');
  fs.writeFileSync(extra, 'do not delete');
  await rejectReason(() => service.sync(), 'dirty-worktree');
  assert.equal(fs.readFileSync(extra, 'utf8'), 'do not delete');
  fs.unlinkSync(extra);

  // Normal UI mutation: clean pull, write, commit+push.
  await service.pullBeforeWrite();
  write(checkout, 'web edit');
  await service.commitAndPush();
  assert.equal(git(remote, 'show', 'content:' + name), 'web edit');
  git(upstream, 'pull', '--ff-only');

  // Preserve local ahead and divergent work.
  commit(checkout, 'local commit');
  const local = git(checkout, 'rev-parse', 'HEAD');
  await rejectReason(() => service.pullBeforeWrite({ automatic: true }), 'not-fast-forward');
  assert.equal(await service.pullBeforeWrite(), false);
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), local);
  commit(upstream, 'remote commit');
  git(upstream, 'push', 'origin', 'content');
  await rejectReason(() => service.pullBeforeWrite(), 'not-fast-forward');
  assert.equal(git(checkout, 'rev-parse', 'HEAD'), local);

  process.env[prefix + '_REPO'] = path.join(dir, 'unrelated');
  await rejectReason(() => service.pullBeforeWrite({ automatic: true }), 'origin-mismatch');
  process.env[prefix + '_REPO'] = remote;
  process.env[prefix + '_GIT_BRANCH'] = 'wrong';
  await rejectReason(() => service.pullBeforeWrite({ automatic: true }), 'branch-mismatch');
  process.env[prefix + '_GIT_BRANCH'] = 'content';
  git(checkout, 'remote', 'set-url', '--push', 'origin', path.join(dir, 'unrelated'));
  await rejectReason(() => service.commitAndPush(), 'origin-mismatch');
  await rejectReason(() => createContentGitService(kind, path.join(dir, kind + '-missing')).pullBeforeWrite(), 'repository-missing');
  delete process.env[prefix + '_REPO'];
  assert.equal(await createContentGitService(kind, path.join(dir, kind + '-missing')).pullBeforeWrite(), false);
  console.log(kind + ': fast-forward, no-op, writeback, local edits, ahead/divergence, origin/branch/push guard, missing repo PASS');
}

(async () => {
  try {
    await scenario('blog');
    await scenario('game');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
