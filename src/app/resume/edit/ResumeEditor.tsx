'use client'
import { useState } from 'react'
import Link from 'next/link'
import { compactResumeContent, emptyEntry, groupSkills, isHeroMetric, splitSkillResult, entryFields,
  type ResumeDocument, type ResumeContent, type ResumeEntry, type ResumeEntryField, type ResumeProfile } from '@/lib/resumeSchema'

// The editor reflects the actual website blocks rather than the shared SQL
// row's seven optional columns. Existing nonempty historical fields remain
// editable and are never silently discarded.
const profileLabels = {name:'姓名',englishName:'英文姓名',title:'职业标题 / 求职方向',email:'邮箱',phone:'电话',location:'所在地',experience:'工作年限',availability:'职业状态',summary:'个人简介'} as const
type Block = 'metrics'|'engineering'|'projects'|'skills'|'tools'|'work'|'education'
type Draft = {profile:ResumeProfile} & Record<Block,ResumeEntry[]>
type FieldSpec = {key:ResumeEntryField; label:string; multiline?:boolean; maxLength?:number}
const field = (key:ResumeEntryField,label:string,multiline=false,maxLength?:number):FieldSpec=>({key,label,multiline,maxLength})
const templates:Record<Block,{title:string;hint:string;fields:FieldSpec[]}> = {
  metrics:{title:'首屏职业指标',hint:'对应首屏底部的四项指标，每项显示数值、名称和简短补充。',fields:[
    field('result','展示数值',false,12),field('title','指标名称',false,32),field('description','补充说明',false,28)]},
  engineering:{title:'工程能力',hint:'对应工程能力卡片。第一项为重点能力，其余按顺序展示。',fields:[
    field('title','能力名称'),field('subtitle','方向 / 卡片编号'),field('description','能力说明',true),field('tags','相关技术（每行一项）',true)]},
  projects:{title:'代表项目',hint:'对应 3D 项目轮播与项目详情。',fields:[
    field('title','项目名称'),field('result','项目成果 / 指标'),field('description','轮播卡片简介',true),field('subtitle','项目职责 / 角色',true),field('details','实现与技术要点（每行一项）',true),field('tags','技术栈（每行一项）',true)]},
  skills:{title:'专业技能矩阵',hint:'分类决定所属技能卡片；同名分类会合并。熟练度可不填。',fields:[
    field('title','技能名称'),field('subtitle','所属分类'),field('description','技能说明',true)]},
  tools:{title:'其他技术与工具',hint:'对应技能矩阵下方的紧凑技术标签，仅需名称和分类。',fields:[field('title','技术 / 工具名称'),field('subtitle','所属分类')]},
  work:{title:'工作经历',hint:'对应工作时间线，建议按最近到最早排序。',fields:[
    field('title','公司 / 机构'),field('subtitle','职位'),field('period','起止时间'),field('description','工作说明',true),field('details','职责及项目（每行一项）',true),field('tags','技术栈（每行一项）',true)]},
  education:{title:'教育经历',hint:'对应教育经历卡片。',fields:[
    field('title','学校 / 学历'),field('subtitle','专业 / 学位'),field('period','起止时间'),field('description','教育说明',true),field('details','经历 / 课程（每行一项）',true),field('tags','技能（每行一项）',true),field('result','证书 / 成果')]},
}
const legacyLabels:Record<ResumeEntryField,string>={title:'名称',subtitle:'副标题',period:'时间',description:'说明',details:'详细内容',tags:'技术标签',result:'成果 / 指标'}
const order:Block[]=['metrics','engineering','projects','skills','tools','work','education']

function toDraft(content:ResumeContent):Draft {
  const metrics=content.engineering.filter(isHeroMetric).slice(0,4)
  const groups=groupSkills(content.skills)
  return {profile:content.profile,metrics,engineering:content.engineering.filter(e=>!metrics.includes(e)),projects:content.projects,
    skills:groups.filter(g=>!g.toolbelt).flatMap(g=>g.items),tools:groups.filter(g=>g.toolbelt).flatMap(g=>g.items),work:content.work,education:content.education}
}
function fromDraft(draft:Draft):ResumeContent {
  return {profile:draft.profile,engineering:[...draft.metrics,...draft.engineering],projects:draft.projects,
    skills:[...draft.skills,...draft.tools],work:draft.work,education:draft.education}
}
function Field({label,value,onChange,multiline=false,maxLength,inputMode}: {label:string;value:string;onChange:(v:string)=>void;multiline?:boolean;maxLength?:number;inputMode?:'numeric'}) {
  return <label className={'cv-field'+(multiline?' cv-field-wide':'')}><span>{label}</span>
    {multiline ? <textarea rows={3} value={value} maxLength={maxLength} onChange={e=>onChange(e.target.value)}/> :
      <input value={value} maxLength={maxLength} inputMode={inputMode} onChange={e=>onChange(e.target.value)}/>}</label>
}
function PrivacyToggle({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}) {
  return <label className="cv-privacy-toggle"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/>{label}</label>
}

export default function ResumeEditor({initial}:{initial:ResumeDocument}) {
  const [draft,setDraft]=useState<Draft>(()=>toDraft(initial.content))
  const [revision,setRevision]=useState(initial.revision)
  const [saving,setSaving]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState(false)
  const [dirty,setDirty]=useState(false)
  const profile=<K extends keyof ResumeProfile>(key:K,value:ResumeProfile[K])=>{
    setDraft(old=>({...old,profile:{...old.profile,[key]:value}}));setDirty(true)
  }
  function change(block:Block,index:number,key:ResumeEntryField,value:string) {
    setDraft(old=>({...old,[block]:old[block].map((item,i)=>i===index?{...item,[key]:value}:item)}));setDirty(true)
  }
  function rows(block:Block,update:(entries:ResumeEntry[])=>ResumeEntry[]) {
    setDraft(old=>({...old,[block]:update(old[block])}));setDirty(true)
  }
  const move=(block:Block,index:number,delta:number)=>rows(block,old=>{const next=[...old];[next[index],next[index+delta]]=[next[index+delta],next[index]];return next})
  async function save() {
    if(saving)return
    setMessage('');setError(false)
    // A metric with incomplete name/value would otherwise become a regular
    // capability. Prevent that ambiguity before any write.
    if(draft.metrics.some(entry=>!isHeroMetric({...entry,title:entry.title.trim(),result:entry.result.trim(),description:entry.description.trim()}))){
      setError(true);setMessage('请填写首屏指标的名称和展示数值，补充说明不超过28字。');return
    }
    setSaving(true)
    try {
      const res=await fetch('/api/resume/content/',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:compactResumeContent(fromDraft(draft)),revision})})
      const data=await res.json()
      if(!res.ok)throw new Error(data.message||'保存失败')
      setDraft(toDraft(data.document.content));setRevision(data.document.revision);setDirty(false)
      setError(!data.snapshotSynced)
      setMessage(data.snapshotSynced?'简历已保存。':'已保存至数据库，但快照同步失败；请检查服务器权限。')
    }catch(e){setError(true);setMessage(e instanceof Error?e.message:'保存失败')}
    finally{setSaving(false)}
  }
  function profileField(key:keyof typeof profileLabels,multiline=false){
    return <Field key={key} label={profileLabels[key]} value={draft.profile[key]} onChange={v=>profile(key,v)} multiline={multiline}/>
  }
  return <main className="cv-shell"><div className="cv-paper cv-editor">
    <header className="cv-toolbar cv-editor-head"><Link href="/resume">返回简历</Link><span>{dirty?'有未保存的修改':'按简历页面编辑'}</span>
      <button type="button" className="cv-primary" disabled={saving||!dirty} onClick={save}>{saving?'保存中…':'保存修改'}</button></header>
    {message&&<p className={error?'cv-message cv-error':'cv-message'} role="status">{message}</p>}
    <nav className="cv-editor-index" aria-label="简历编辑分区"><a href="#profile-edit">个人信息</a>{order.map(block=><a key={block} href={'#edit-'+block}>{templates[block].title}</a>)}</nav>
    <fieldset disabled={saving}>
      <section id="profile-edit" className="cv-section">
        <h2>个人信息与简介</h2>
        <div className="cv-form-grid">{profileField('title')}{profileField('experience')}{profileField('summary',true)}{profileField('availability',true)}</div>
        <div className="cv-privacy"><h3>个人信息与公开范围</h3><p>姓名、联系方式及所在地仅在对应开关打开时显示。其他简历内容均供访客查看。</p>
          <div className="cv-form-grid">{profileField('name')}{profileField('englishName')}<div className="cv-field-wide"><PrivacyToggle label="公开姓名与英文姓名" checked={draft.profile.showName} onChange={v=>profile('showName',v)}/></div>
          <div>{profileField('email')}<PrivacyToggle label="公开邮箱" checked={draft.profile.showEmail} onChange={v=>profile('showEmail',v)}/></div>
          <div>{profileField('phone')}<PrivacyToggle label="公开电话" checked={draft.profile.showPhone} onChange={v=>profile('showPhone',v)}/></div>
          <div>{profileField('location')}<PrivacyToggle label="公开所在地" checked={draft.profile.showLocation} onChange={v=>profile('showLocation',v)}/></div></div>
        </div>
      </section>
      {order.map(block=>{
        const template=templates[block], entries=draft[block]
        return <section key={block} id={'edit-'+block} className="cv-section">
          <header className="cv-row-head"><div><h2>{template.title}</h2><span className="cv-entry-count">{entries.length}{block==='metrics'?'/4':''} 项</span></div><button type="button" disabled={block==='metrics'&&entries.length>=4} onClick={()=>rows(block,old=>[...old,{...emptyEntry(),...(block==='tools'?{subtitle:'其他技能'}:{})}])}>＋ 新增</button></header>
          <p className="cv-template-hint">{template.hint}</p>
          {entries.length===0&&<p className="cv-empty">暂无记录。</p>}
          <div className={block==='metrics'||block==='tools'?'cv-entry-grid':'cv-entry-list'}>
            {entries.map((entry,index)=>{
              const used=new Set<ResumeEntryField>(template.fields.map(f=>f.key))
              if(block==='skills')used.add('result')
              const extras=entryFields.filter(key=>!used.has(key)&&entry[key]!== '')
              const result=splitSkillResult(entry.result)
              return <article className={'cv-edit-entry '+(block==='tools'?'cv-edit-mini':'')} key={index}>
                <header className="cv-row-head"><strong>{entry.title || '新记录 '+(index+1)}</strong><div>
                  <button aria-label={'记录 '+(index+1)+'上移'} type="button" disabled={index===0} onClick={()=>move(block,index,-1)}>↑</button>
                  <button aria-label={'记录 '+(index+1)+'下移'} type="button" disabled={index===entries.length-1} onClick={()=>move(block,index,1)}>↓</button>
                  <button type="button" onClick={()=>rows(block,old=>old.filter((_,i)=>i!==index))}>删除</button></div></header>
                <div className="cv-form-grid">{template.fields.map(f=><Field key={f.key} label={f.label} value={entry[f.key]} onChange={v=>change(block,index,f.key,v)} multiline={f.multiline} maxLength={f.maxLength}/>)}
                  {block==='skills'&&<>
                    <Field label="能力标签（可选）" value={result.label} onChange={v=>change(block,index,'result',[v,result.score].filter(Boolean).join('\n'))}/>
                    <Field label="熟练度 0–100（可选）" inputMode="numeric" maxLength={3} value={result.score} onChange={v=>{if(v===''||/^\d{1,3}$/.test(v)&&Number(v)<=100)change(block,index,'result',[result.label,v].filter(Boolean).join('\n'))}}/>
                  </>}
                </div>
                {extras.length>0&&<details className="cv-legacy-fields"><summary>已有额外内容（保留原数据）</summary><div className="cv-form-grid">{extras.map(key=><Field key={key} label={legacyLabels[key]} value={entry[key]} onChange={v=>change(block,index,key,v)} multiline={key==='details'||key==='tags'||key==='description'}/>)}</div></details>}
              </article>
            })}
          </div>
        </section>
      })}
    </fieldset>
  </div></main>
}
