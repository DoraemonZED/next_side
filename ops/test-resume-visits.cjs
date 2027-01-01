/* Isolated SQLite and SMTP mock. Never read real .env or send any mail. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');
const Module = require('node:module');
const Database = require('better-sqlite3');
function load(file, aliases = {}) {
  const src = path.resolve(file), compiled = new Module(src, module);
  compiled.filename = src; compiled.paths = module.paths;
  const defaultRequire = compiled.require.bind(compiled);
  compiled.require = name => Object.hasOwn(aliases, name) ? aliases[name] : defaultRequire(name);
  compiled._compile(ts.transpileModule(fs.readFileSync(src,'utf8'),{
    compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
  }).outputText,src);
  return compiled.exports;
}
const visit = load('src/lib/resumeVisit.ts');
const { isResumeVisitRequest, notifyResumeVisit, resumeVisitDay } = visit;
const db = new Database(':memory:');
db.exec(fs.readFileSync('migrations/schema.sql','utf8'));
const id = n => n.toString(16).padStart(32,'0');
const key = 'synthetic-only';
const date = new Date('2027-01-01T15:59:58Z');
const validHeaders = {
  origin:'https://example.invalid', referer:'https://example.invalid/resume/',
  host:'example.invalid', 'sec-fetch-site':'same-origin', 'user-agent':'Mozilla/5.0 Chrome/130.0.0.0 Safari/537.36',
};
const url = 'http://127.0.0.1:3000/api/resume/visit/';
const headers = entries => new Headers({...validHeaders,...entries});
(async()=>{
  assert.equal(resumeVisitDay(date),'2027-01-01');
  assert.equal(resumeVisitDay(new Date(+date+2000)),'2027-01-02');
  assert.ok(isResumeVisitRequest(headers(),url),'reverse proxy Host/Origin works');
  assert.ok(!isResumeVisitRequest(headers({'sec-purpose':'prefetch'}),url));
  assert.ok(!isResumeVisitRequest(headers({'user-agent':'Googlebot'}),url));
  assert.ok(!isResumeVisitRequest(headers({'sec-fetch-site':'cross-site'}),url));
  assert.ok(!isResumeVisitRequest(headers({origin:'https://outside.invalid'}),url));
  assert.ok(!isResumeVisitRequest(headers({referer:'https://example.invalid/blog/'}),url));
  assert.ok(!isResumeVisitRequest(headers({referer:'https://example.invalid/resume/edit/'}),url));
  let sends = 0;
  const mail = async () => { sends++; };
  const run = (n,time=date,sender=mail) => notifyResumeVisit(db,id(n),key,sender,time);
  const simultaneous = await Promise.all([run(1),run(1),run(1)]);
  assert.deepEqual(simultaneous.sort(),['duplicate','duplicate','sent']);assert.equal(sends,1);
  assert.equal(await run(2,date,async()=>{throw Error('fake SMTP failure')}),'failed');
  assert.equal(await run(2),'duplicate');
  assert.equal(await run(3),'sent');
  assert.equal(await run(4),'limited','burst flood limited');
  const rows = db.prepare('SELECT * FROM resume_visit_notifications').all();
  assert.equal(rows.length,3);
  assert.equal(rows.filter(r=>r.status==='failed').length,1);
  assert.ok(rows.every(r=>/^[0-9a-f]{64}$/.test(r.browser_hash)&&r.browser_hash!==id(1)));
  const yesterday=rows.find(r=>r.status==='sent').browser_hash;
  const tomorrow=new Date(+date+3_000);
  assert.equal(await run(1,tomorrow),'sent','same browser next day can alert');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM resume_visit_notifications').get().n,1);
  assert.notEqual(db.prepare('SELECT browser_hash FROM resume_visit_notifications').get().browser_hash,yesterday);
  for(let n=2;n<=25;n++) assert.equal(await run(n,new Date(+tomorrow+n*61_000)),'sent');
  assert.equal(await run(26,new Date(+tomorrow+26*61_000)),'limited','daily flood capped');

  // Mock SMTP end-to-end at its transport boundary: no actual secrets loaded.
  const old = {...process.env};
  try {
    process.env.QQ_EMAIL_USER='mock@example.invalid';
    process.env.QQ_EMAIL_PASS='mock-only';
    process.env.LOGIN_VERIFICATION_EMAIL='owner@example.invalid';
    process.env.JWT_SECRET=key;
    process.env.QQ_SMTP_PORT='465';
    delete process.env.QQ_RESUME_VISIT_ENABLED;
    let outgoing, transport;
    const email=load('src/lib/resumeVisitEmail.ts',{
      './runtimeEnv':{loadRuntimeEnv(){}}, './resumeVisit':visit,
      nodemailer:{createTransport(opts){transport=opts;return {async sendMail(msg){outgoing=msg;}}}}
    });
    assert.ok(email.resumeVisitEmailEnabled());
    await email.sendResumeVisitEmail(tomorrow);
    assert.equal(outgoing.to,'owner@example.invalid');
    assert.ok(transport.secure && transport.port===465);
    assert.ok(outgoing.subject.includes('简历') && outgoing.text.includes('北京时间'));
    assert.ok(!outgoing.text.includes(key) && !outgoing.text.includes(id(1)));
    process.env.QQ_RESUME_VISIT_ENABLED='false';
    assert.equal(email.resumeVisitEmailEnabled(),false);

    // Route: rejects admin, wrong origin, invalid ID, crawlers, and payload
    // floods; on valid visible-browser request passes only ID to mock sender.
    db.exec('DELETE FROM resume_visit_notifications');
    let admin=false, routeSends=0, enabled=true;
    const route=load('src/app/api/resume/visit/route.ts',{
      '@/lib/auth':{getSession:async()=>admin?{user:{id:1,username:'synthetic'}}:null},
      '@/lib/db':db,
      '@/lib/resumeVisit':visit,
      '@/lib/resumeVisitEmail':{resumeVisitEmailEnabled:()=>enabled,sendResumeVisitEmail:async()=>{routeSends++}},
    });
    const request=(body=id(100),extra={})=>new Request(url,{method:'POST',headers:headers(extra),body});
    process.env.QQ_RESUME_VISIT_ENABLED='true';
    admin=true;assert.equal((await route.POST(request())).status,204);assert.equal(routeSends,0);
    admin=false;enabled=false;await route.POST(request());assert.equal(routeSends,0);
    enabled=true;await route.POST(request(id(101),{origin:'https://outside.invalid'}));
    await route.POST(request(id(101),{'user-agent':'Googlebot'}));
    await route.POST(request('bad'));await route.POST(request('a'.repeat(500)));
    assert.equal(routeSends,0);
    await Promise.all([route.POST(request()),route.POST(request()),route.POST(request())]);assert.equal(routeSends,1);
  } finally {
    for(const name of Object.keys(process.env)) if(!Object.hasOwn(old,name))delete process.env[name];
    Object.assign(process.env,old);
  }
  db.close();
  console.log('PASS: same-origin real-view guards, per-day HMAC dedupe, concurrent claims, mail failure, flood cap, rollover, mock SMTP route');
})().catch(error=>{db.close();console.error(error);process.exitCode=1});
