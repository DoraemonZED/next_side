// Local synthetic regression; never opens the application's db directory.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const ts = require('typescript')
const Database = require('better-sqlite3')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'moke-resume-test-'))
try {
  for (const name of ['resumeStorage', 'resumeSchema', 'resumeSnapshot']) {
    const source = fs.readFileSync(path.join(__dirname, '../src/lib', name + '.ts'), 'utf8')
    fs.writeFileSync(path.join(tmp, name + '.js'), ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true }
    }).outputText)
  }
  const {initializeResume,readResume,updateResume,ResumeConflictError} = require(path.join(tmp, 'resumeStorage.js'))
  const {compactResumeContent,normalizedResume,validateResume,emptyEntry,isHeroMetric,groupSkills}=require(path.join(tmp,'resumeSchema.js'))
  const file = path.join(tmp, 'db.sqlite3')
  const config = path.join(tmp, '.env')
  const schema = fs.readFileSync(path.join(__dirname, '../migrations/schema.sql'), 'utf8')
  fs.writeFileSync(config, 'JWT_SECRET=test-only-configuration\n', {mode:0o600})
  let db = new Database(file)
  db.exec(schema)
  initializeResume(db,file)
  const first = readResume(db)
  first.content.profile.name='private synthetic'
  first.content.profile.email='hidden@example.test'
  first.content.profile.summary='revised summary'
  first.content.education.push({title:'Synthetic school',subtitle:'',period:'',description:'',details:'',tags:'',result:''})
  assert.equal(first.content.profile.showEmail,false)
  first.content.engineering.push({...emptyEntry(),title:'Metric',result:'05+',description:'Years'})
  first.content.skills.push({...emptyEntry(),title:'Python',subtitle:'Backend',description:'Development',result:'CORE\n90'})
  first.content.skills.push({...emptyEntry(),title:'Git',subtitle:'Other tools'})
  first.content.projects.push({...emptyEntry(),title:'Existing project',period:'Historical period',details:'Existing legacy data'})
  const compact=compactResumeContent(first.content)
  assert.deepEqual(compact.education[0],{title:'Synthetic school'})
  assert.deepEqual(compact.projects[0],{title:'Existing project',period:'Historical period',details:'Existing legacy data'})
  assert.ok(validateResume(compact));assert.deepEqual(normalizedResume(compact),first.content)
  assert.ok(isHeroMetric(first.content.engineering[0]))
  assert.deepEqual(groupSkills(first.content.skills).map(g=>g.toolbelt),[false,true])
  const result=updateResume(db,file,compact,first.revision)
  assert.equal(result.snapshotSynced,true)
  assert.throws(()=>updateResume(db,file,first.content,first.revision),ResumeConflictError)
  assert.match(fs.readFileSync(config,'utf8'),/^JWT_SECRET=test-only-configuration/m)
  const encoded=fs.readFileSync(config,'utf8').match(/^RESUME_DATA_B64=(.+)$/m)[1]
  const snapshot=JSON.parse(Buffer.from(encoded,'base64').toString('utf8'))
  assert.deepEqual(snapshot.content.education[0],{title:'Synthetic school'})
  assert.deepEqual(snapshot.content.projects[0],compact.projects[0])
  assert.equal(fs.statSync(config).mode&0o777,0o600)
  db.close()
  fs.renameSync(file,path.join(tmp,'old-db.sqlite3'))
  db=new Database(file)
  db.exec(schema)
  initializeResume(db,file)
  assert.deepEqual(readResume(db),result.document)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='resume_content'").get().n,0)
  db.close()
  console.log('PASS: initialization, hidden fields, revision conflict, private snapshot and empty-db recovery')
} finally { fs.rmSync(tmp,{recursive:true,force:true}) }
