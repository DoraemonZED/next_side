// Test only synthetic credentials and a private temporary SQLite database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
const Database = require('better-sqlite3');
const AdmZip = require('adm-zip');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moke-recovery-test-'));
(async () => {
  let db, restored;
  try {
    const root = path.resolve(__dirname,'..');
    fs.symlinkSync(path.join(root,'node_modules'),path.join(tmp,'node_modules'),'dir');
    for(const name of ['resumeStorage','resumeSchema','resumeSnapshot','recoveryBackup']){
      const source=fs.readFileSync(path.join(root,'src/lib',name+'.ts'),'utf8');
      fs.writeFileSync(path.join(tmp,name+'.js'),ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText);
    }
    const {createRecoveryBackup}=require(path.join(tmp,'recoveryBackup.js'));
    const {initializeResume,readResume,updateResume}=require(path.join(tmp,'resumeStorage.js'));
    const {loadResumeSnapshot}=require(path.join(tmp,'resumeSnapshot.js'));
    const dir=path.join(tmp,'live');fs.mkdirSync(dir,{mode:0o700});
    const dbFile=path.join(dir,'db.sqlite3');
    const envFile=path.join(dir,'.env');
    fs.writeFileSync(envFile,'QQ_EMAIL_USER=owner@example.test\nQQ_EMAIL_PASS=synthetic-not-a-secret\nJWT_SECRET=synthetic-token\n',{mode:0o600});
    db=new Database(dbFile);db.exec(fs.readFileSync(path.join(root,'migrations/schema.sql'),'utf8'));db.pragma('journal_mode = WAL');
    initializeResume(db,dbFile);
    const first=readResume(db);first.content.profile.summary='synthetic public resume';first.content.profile.email='hidden@example.test';
    const result=updateResume(db,dbFile,first.content,first.revision);
    db.exec("CREATE TABLE sample (value text); INSERT INTO sample VALUES ('committed wal');");
    fs.mkdirSync(path.join(dir,'deploy-backups'));fs.writeFileSync(path.join(dir,'deploy-backups','old.env'),'old synthetic credential');
    // Simulate .env's recovery copy temporarily lagging the SQLite revision.
    fs.writeFileSync(envFile,fs.readFileSync(envFile,'utf8').replace(/^RESUME_DATA_B64=.*$/m,'RESUME_DATA_B64=stale'),{mode:0o600});
    const backup=await createRecoveryBackup(db,dir,new Date('2027-01-02T00:00:00Z'));
    assert.ok(backup.filename.endsWith('.zip'));
    const zip=new AdmZip(backup.buffer);
    assert.deepEqual(zip.getEntries().map(e=>e.entryName).sort(),['db/','db/.env','db/db.sqlite3']);
    assert.equal((zip.getEntry('db/.env').attr>>>16)&0o777,0o600);
    assert.equal((zip.getEntry('db/db.sqlite3').attr>>>16)&0o777,0o600);
    const target=path.join(tmp,'restore');fs.mkdirSync(target);zip.extractAllTo(target,true);
    const restoredDb=path.join(target,'db','db.sqlite3');
    restored=new Database(restoredDb,{readonly:true});
    assert.equal(restored.prepare('SELECT value FROM sample').get().value,'committed wal');
    assert.deepEqual(readResume(restored),result.document);
    assert.deepEqual(loadResumeSnapshot(restoredDb),result.document);
    const env=fs.readFileSync(path.join(target,'db','.env'),'utf8');
    assert.match(env,/^QQ_EMAIL_USER=owner@example.test$/m);
    assert.match(env,/^QQ_EMAIL_PASS=synthetic-not-a-secret$/m);
    assert.match(env,/^JWT_SECRET=synthetic-token$/m);
    assert.match(fs.readFileSync(envFile,'utf8'),/^RESUME_DATA_B64=stale$/m,'never change the live .env');
    // Exercise the actual service and route with a fake SMTP transport.
    // No real email or credentials are used.
    const compile=(name,mocks)=>{
      const source=fs.readFileSync(path.join(root,name),'utf8');
      const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
      const module={exports:{}};
      new Function('require','module','exports',code)(id=>Object.hasOwn(mocks,id)?mocks[id]:require(id),module,module.exports);
      return module.exports;
    };
    const original=Object.fromEntries(['QQ_EMAIL_USER','QQ_EMAIL_PASS','QQ_SMTP_PORT','LOGIN_VERIFICATION_EMAIL'].map(key=>[key,process.env[key]]));
    try{
      process.env.QQ_EMAIL_USER='sender@example.test';process.env.QQ_EMAIL_PASS='synthetic-password';process.env.QQ_SMTP_PORT='587';process.env.LOGIN_VERIFICATION_EMAIL='owner@example.test';
      const mails=[];let transportOptions,auth=false;
      const service=compile('src/lib/backupService.ts',{
        nodemailer:{createTransport(options){transportOptions=options;return{async sendMail(mail){mails.push(mail)}}}},
        '@/lib/db':db,'./runtimePaths':{runtimeDataDirectory:()=>dir},'./recoveryBackup':{createRecoveryBackup:async()=>backup}
      });
      const route=compile('src/app/api/backup/route.ts',{
        'next/server':{NextResponse:{json:(data,opts)=>Response.json(data,opts)}},
        '@/lib/auth':{getSession:async()=>auth?{user:{id:1}}:null},'@/lib/backupService':service
      });
      const req=(origin='https://example.test',body)=>new Request('https://example.test/api/backup/',{method:'POST',headers:{host:'example.test',origin,'sec-fetch-site':'same-origin',...(body?{'content-type':'application/json'}:{})},body});
      assert.equal((await route.POST(req())).status,401);
      auth=true;assert.equal((await route.POST(req('https://evil.example'))).status,403);
      assert.equal((await route.POST(req('https://example.test',JSON.stringify({recipientEmail:'other@example.test'})))).status,400);
      assert.equal(mails.length,0);
      assert.equal((await route.POST(req())).status,200);
      assert.equal(mails.length,1);assert.equal(mails[0].to,'owner@example.test');
      assert.equal(mails[0].attachments[0].filename,backup.filename);
      assert.deepEqual(mails[0].attachments[0].content,backup.buffer);
      assert.equal(transportOptions.requireTLS,true);
      console.log('PASS: authenticated only, no custom recipients, same-origin POST, configured administrator email, TLS (mock only)');
    }finally{for(const[key,value]of Object.entries(original)){if(value===undefined)delete process.env[key];else process.env[key]=value;}}
    console.log('PASS: plain ZIP, restricted permissions, committed WAL, consistent resume snapshot, full configuration, excluded rollback history');
  } finally {
    restored?.close();db?.close();fs.rmSync(tmp,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1});
