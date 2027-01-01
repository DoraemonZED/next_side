const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const project = path.resolve(__dirname, '..');
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'content-paths-'));
const cache = new Map();
const db = new (require('better-sqlite3'))(':memory:');
db.exec(`CREATE TABLE post_metrics (
  category_id TEXT, post_id TEXT, views INTEGER DEFAULT 0, likes INTEGER DEFAULT 0,
  shares INTEGER DEFAULT 0, updated_at TEXT, PRIMARY KEY(category_id, post_id)
);
CREATE TABLE post_index (
  category_id TEXT, metric_category_id TEXT, post_id TEXT, title TEXT,
  published_at TEXT, updated_at TEXT, author TEXT, summary TEXT, tags TEXT,
  PRIMARY KEY(category_id, post_id)
);`);
const cookieJar = new Map();
const cookieStore = { set: (name, value, options) => cookieJar.set(name, { value, options }), get: name => cookieJar.get(name) };
process.env.JWT_SECRET = 'fixture-only-secret-not-used-by-app';
process.env.JWT_EXPIRES_HOURS = '2';

function load(filename) {
  const absolute = path.join(project, filename);
  if (cache.has(absolute)) return cache.get(absolute).exports;
  const m = new Module(absolute, module);
  m.filename = absolute; m.paths = module.paths;
  cache.set(absolute, m);
  const original = m.require.bind(m);
  m.require = (name) => {
    // Use only isolated fixtures. Never access the app's database or runtime secrets.
    if (name === '@/lib/db') return db;
    if (name === './runtimeEnv') return { loadRuntimeEnv: () => {} };
    if (name === 'next/headers') return { cookies: async () => cookieStore };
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

    put('blog/categories.json', JSON.stringify({ version: 2, categories: [{ name: 'Demo', slug: 'legacy', directoryId: 'demo', order: 0 }, { name: 'Other', slug: 'other', directoryId: 'other', order: 1 }] }));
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
    const zip = new (require('adm-zip'))();
    zip.addFile('index.html', Buffer.from('<html>NEW</html>'));
    fs.unlinkSync(path.join(root, 'game/games.json'));
    assert.deepEqual(await gameService.getGames(), []);
    assert.equal(fs.existsSync(path.join(root, 'game/games.json')), false);
    await gameService.uploadGame({ name: 'new', title: 'New', description: '', filename: 'new.zip', content: zip.toBuffer() });
    assert.equal((await gameService.getGames())[0].name, 'new');

    const addPost = db.prepare('INSERT INTO post_index VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
    addPost.run('demo','legacy','alpha','Alpha','2026-01-01','','Admin','','blue');
    addPost.run('demo','legacy','beta','Beta','2026-01-02','','Admin','','red');
    addPost.run('other','other','gamma','Gamma','2026-01-03','','Admin','','blue');
    assert.equal(await blogService.incrementViews('demo','alpha'),1);
    assert.equal(await blogService.incrementViews('legacy','alpha'),2);
    assert.equal(await blogService.incrementLikes('demo','alpha'),1);
    assert.equal(await blogService.incrementShares('demo','alpha'),1);
    assert.equal(await blogService.incrementViews('unknown','alpha'),0);
    const result=await blogService.getAllPosts(0,2,' BLUE ','views','desc');
    assert.deepEqual(result.posts.map(p=>p.id),['alpha','gamma']);
    assert.deepEqual([result.page,result.total,result.totalPages],[1,2,1]);
    assert.deepEqual([result.posts[0].views,result.posts[0].likes,result.posts[0].shares],[2,1,1]);
    assert.deepEqual((await blogService.getPostsByCategory('legacy',1,10,'blue')).posts.map(p=>p.id),['alpha']);
    assert.deepEqual((await blogService.getPostsByCategory('demo',2,1,'','date','desc')).posts.map(p=>p.id),['alpha']);
    assert.equal((await blogService.getPostsByCategory('unknown')).total,0);

    const { withContentLock } = load('src/lib/contentLock.ts');
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const events=[];
    const first=withContentLock('blog',async()=>{events.push('first'); await gate; throw new Error('fixture failure');});
    const failed=assert.rejects(first,/fixture failure/);
    const second=withContentLock('blog',async()=>events.push('second'));
    await withContentLock('game',async()=>events.push('independent'));
    assert.deepEqual(events,['first','independent']);
    release(); await failed; await second;
    assert.deepEqual(events,['first','independent','second']);

    const { setSessionCookie, getSession, getLoginChallenge, createLoginChallengeToken } = load('src/lib/auth.ts');
    const user={ id: 123, username: 'fixture' };
    const expires = await setSessionCookie(user);
    const session = cookieJar.get('session');
    assert.deepEqual(session.options,{ expires,httpOnly:true,path:'/',sameSite:'lax',secure:false });
    process.env.SITE_HTTPS_ENABLED='true';
    await setSessionCookie(user);
    assert.equal(cookieJar.get('session').options.secure,true);
    delete process.env.SITE_HTTPS_ENABLED;
    assert.ok(Math.abs(expires-Date.now()-7200000)<5000);
    assert.deepEqual((await getSession()).user,user);
    const challenge = await createLoginChallengeToken(user);
    cookieJar.set('login_challenge',{ value:challenge });
    assert.deepEqual((await getLoginChallenge()).user,user);
    cookieJar.set('session',{ value:challenge });
    assert.equal(await getSession(),null);
    console.log('Game manifest initialization, blog query/sorting/metrics, lock isolation/error release, session/challenge cookies PASS');
    console.log('Public game HTML/assets, blog SVG/markdown, hidden/traversal/symlinks, manifest-only deletion PASS');
  } finally {
    db.close();
    process.chdir(initial);
    fs.rmSync(root, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
