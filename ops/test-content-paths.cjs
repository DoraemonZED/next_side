const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const project = path.resolve(__dirname, '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'content-paths-'));
const cache = new Map();

function load(filename) {
  const absolute = path.join(project, filename);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const m = new Module(absolute, module);
  m.filename = absolute; m.paths = module.paths;
  cache.set(absolute, m);
  const original = m.require.bind(m);
  m.require = (name) => {
    // The public read path uses the database only at blogService initialization;
    // stub it to avoid touching any real database during these fixture tests.
    if (name === '@/lib/db') return { prepare: () => ({ get: () => undefined }) };
    if (name.startsWith('@/')) return load('src/' + name.slice(2) + '.ts');
    if (name.startsWith('.')) return load(path.relative(project, path.resolve(path.dirname(absolute), name + '.ts')));
    return original(name);
  };
  m._compile(ts.transpileModule(fs.readFileSync(absolute, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText, absolute);
  return m.exports;
}

const put = (rel, body) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
};
const link = (rel, target) => fs.symlinkSync(path.resolve(root, target), path.join(root, rel));
const initial = process.cwd();

(async () => {
  try {
    process.chdir(root);
    put('private/secret.txt', 'PRIVATE');
    put('private/index.html', 'PRIVATE HTML');
    put('game/games.json', JSON.stringify({ version: 1, games: [{ name: 'demo', title: 'Demo', description: 'demo' }, { name: 'removed', title: 'Remove', description: '' }] }));
    put('game/demo/index.html', '<html>GAME</html>');
    put('game/demo/assets/main.js', 'console.log("game")');
    put('game/.git/config', 'GIT SECRET');
    put('game/orphan/index.html', 'UNLISTED');
    put('game/removed/index.html', 'LISTED');
    put('game/removed.zip', 'ZIP');
    put('game/demo/.hidden.txt', 'HIDDEN');
    link('game/demo/file.txt', 'private/secret.txt');
    link('game/demo/folder', 'private');
    link('game/demo/alias.txt', 'game/demo/.hidden.txt');
    link('game/foreign', 'private');

    put('blog/categories.json', JSON.stringify({ version: 2, categories: [{ name: 'Demo', slug: 'demo', directoryId: 'demo', order: 0 }] }));
    put('blog/demo/post/index.md', '# Post');
    put('blog/demo/post/image.svg', '<svg/>');
    put('blog/demo/post/.hidden.txt', 'HIDDEN');
    link('blog/demo/post/file.txt', 'private/secret.txt');
    link('blog/demo/post/alias.txt', 'blog/demo/post/.hidden.txt');
    link('blog/demo/foreign', 'private');

    const game = load('src/app/api/game/[gameName]/route.ts').GET;
    const asset = load('src/app/api/game/[gameName]/[...filePath]/route.ts').GET;
    const blog = load('src/app/blog/[category]/[id]/[filename]/route.ts').GET;
    const { gameService } = load('src/lib/gameService.ts');
    const { blogService } = load('src/lib/blogService.ts');
    const call = (fn, params) => fn(null, { params: Promise.resolve(params) });
    const gameRes = await call(game, { gameName: 'demo' });
    assert.equal(gameRes.status, 200); assert.match(await gameRes.text(), /GAME/);
    assert.equal((await call(asset, { gameName: 'demo', filePath: ['assets', 'main.js'] })).status, 200);
    for (const spec of [
      { gameName: '.git', filePath: ['config'] },
      { gameName: 'demo', filePath: ['..', '..', 'private', 'secret.txt'] },
      { gameName: 'demo', filePath: ['folder', 'secret.txt'] },
      { gameName: 'demo', filePath: ['file.txt'] },
      { gameName: 'demo', filePath: ['alias.txt'] },
      { gameName: 'demo', filePath: ['.hidden.txt'] },
    ]) assert.equal((await call(asset, spec)).status, 404, JSON.stringify(spec));
    assert.equal((await call(game, { gameName: 'foreign' })).status, 404);
    const blogRes = await call(blog, { category: 'demo', id: 'post', filename: 'image.svg' });
    assert.equal(blogRes.status, 200); assert.equal(await blogRes.text(), '<svg/>');
    for (const spec of [
      { category: 'demo', id: 'post', filename: '.hidden.txt' },
      { category: 'demo', id: 'post', filename: 'file.txt' },
      { category: 'demo', id: 'post', filename: 'alias.txt' },
      { category: 'demo', id: 'foreign', filename: 'secret.txt' },
      { category: 'demo', id: 'post', filename: '../../private/secret.txt' },
    ]) assert.equal((await call(blog, spec)).status, 404, JSON.stringify(spec));
    assert.equal((await blogService.getPostDetail('demo','post')).content, '# Post');
    await assert.rejects(() => gameService.deleteGame('.git'));
    await assert.rejects(() => gameService.deleteGame('orphan'));
    assert.equal(fs.readFileSync(path.join(root, 'game/.git/config'), 'utf8'), 'GIT SECRET');
    assert.equal(fs.readFileSync(path.join(root, 'game/orphan/index.html'), 'utf8'), 'UNLISTED');
    await gameService.deleteGame('removed');
    assert.equal(fs.existsSync(path.join(root, 'game/removed')), false);
    assert.equal(fs.existsSync(path.join(root, 'game/removed.zip')), false);
    assert.deepEqual((await gameService.getGames()).map(x => x.name), ['demo']);
    assert.equal(fs.readFileSync(path.join(root, 'private/secret.txt'), 'utf8'), 'PRIVATE');
    console.log('Public game HTML/assets, blog SVG/markdown, hidden/traversal/symlinks, manifest-only deletion PASS');
  } finally {
    process.chdir(initial);
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
