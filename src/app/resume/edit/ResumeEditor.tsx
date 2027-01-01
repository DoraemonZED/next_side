'use client'
import { useState } from 'react'
import Link from 'next/link'
import { emptyEntry, resumeCategories, type ResumeCategory, type ResumeDocument,
  type ResumeContent, type ResumeEntry, type ResumeProfile } from '@/lib/resumeSchema'

const categoryLabels: Record<ResumeCategory, string> = { education:'教育经历', work:'工作经历', skills:'专业技能', projects:'项目经历', engineering:'工程能力' }
const profileLabels = { name:'姓名', englishName:'英文姓名', title:'职业 / 求职方向', email:'邮箱', phone:'电话', location:'所在地', experience:'工作年限', availability:'职业状态', summary:'简介' } as const
const visibilityLabels = { showName:'公开姓名与英文姓名', showEmail:'公开邮箱', showPhone:'公开电话', showLocation:'公开所在地' } as const
const labels: Record<ResumeCategory, Record<keyof ResumeEntry,string>> = {
  education:{title:'学校 / 学历',subtitle:'专业 / 学位',period:'就读时间',description:'教育说明',details:'经历 / 课程（每行一项）',tags:'技能（每行一项）',result:'证书 / 成果'},
  work:{title:'公司 / 机构',subtitle:'职位',period:'起止时间',description:'工作内容',details:'职责 / 项目（每行一项）',tags:'技术栈（每行一项）',result:'工作成果'},
  skills:{title:'技能名称',subtitle:'分类',period:'学习 / 使用阶段',description:'说明',details:'应用（每行一项）',tags:'关键词（每行一项）',result:'熟练度 / 其他信息'},
  projects:{title:'项目名称',subtitle:'职责 / 角色',period:'起止时间',description:'项目简介',details:'实施要点 / 架构（每行一项）',tags:'技术栈（每行一项）',result:'成果 / 指标'},
  engineering:{title:'能力名称',subtitle:'方向',period:'实践时间',description:'能力说明',details:'实践要点（每行一项）',tags:'工具 / 技术（每行一项）',result:'量化成果'},
}
function Field({label, value, onChange, multiline=false}: {label:string;value:string;onChange:(v:string)=>void;multiline?:boolean}) {
  return <label className={'cv-field'+(multiline?' cv-field-wide':'')}><span>{label}</span>
    {multiline ? <textarea rows={3} value={value} onChange={e=>onChange(e.target.value)}/> :
      <input value={value} onChange={e=>onChange(e.target.value)}/>}</label>
}

export default function ResumeEditor({initial}: {initial:ResumeDocument}) {
  const [content,setContent]=useState<ResumeContent>(initial.content)
  const [revision,setRevision]=useState(initial.revision)
  const [saving,setSaving]=useState(false)
  const [message,setMessage]=useState('')
  const [error,setError]=useState(false)
  const [dirty,setDirty]=useState(false)
  const profile=<K extends keyof ResumeProfile>(key:K,value:ResumeProfile[K])=>{
    setContent(old=>({...old,profile:{...old.profile,[key]:value}}));setDirty(true)
  }
  function change(category:ResumeCategory,index:number,key:keyof ResumeEntry,value:string) {
    setContent(old=>({...old,[category]:old[category].map((item,i)=>i===index?{...item,[key]:value}:item)}));setDirty(true)
  }
  function rows(category:ResumeCategory, update:(entries:ResumeEntry[])=>ResumeEntry[]) {
    setContent(old=>({...old,[category]:update(old[category])}));setDirty(true)
  }
  async function save() {
    if(saving)return
    setSaving(true);setMessage('');setError(false)
    try {
      const res=await fetch('/api/resume/content',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({content,revision})})
      const data=await res.json()
      if(!res.ok)throw new Error(data.message||'保存失败')
      setContent(data.document.content);setRevision(data.document.revision);setDirty(false)
      setError(!data.snapshotSynced)
      setMessage(data.snapshotSynced?'简历已保存。':'已保存至数据库，但快照同步失败；请检查服务器权限。')
    }catch(e){setError(true);setMessage(e instanceof Error?e.message:'保存失败')}
    finally{setSaving(false)}
  }
  return <main className="cv-shell"><div className="cv-paper cv-editor">
    <header className="cv-toolbar cv-editor-head"><Link href="/resume">返回简历</Link><span>{dirty?'有未保存的修改':'结构化简历'}</span>
      <button type="button" className="cv-primary" disabled={saving||!dirty} onClick={save}>{saving?'保存中…':'保存修改'}</button></header>
    {message&&<p className={error?'cv-message cv-error':'cv-message'} role="status">{message}</p>}
    <fieldset disabled={saving}>
      <section className="cv-section"><h2>个人信息与简介</h2>
        <div className="cv-form-grid">{(Object.keys(profileLabels) as Array<keyof typeof profileLabels>).map(key=><Field key={key} label={profileLabels[key]} value={content.profile[key]} onChange={v=>profile(key,v)} multiline={key==='summary'||key==='availability'}/>)}</div>
        <div className="cv-privacy"><h3>公开范围</h3><p>关闭的字段不会出现在访客页面。简介、职业方向、经历、技能与项目属于公开内容，请不要在这些字段中填写不希望公开的身份或联系方式。</p>
          {(Object.keys(visibilityLabels) as Array<keyof typeof visibilityLabels>).map(key=><label key={key}><input type="checkbox" checked={content.profile[key]} onChange={e=>profile(key,e.target.checked)}/>{visibilityLabels[key]}</label>)}
        </div>
      </section>
      {resumeCategories.map(category=><section key={category} className="cv-section">
        <header className="cv-row-head"><h2>{categoryLabels[category]}</h2><button type="button" onClick={()=>rows(category,old=>[...old,emptyEntry()])}>＋ 新增</button></header>
        {content[category].length===0&&<p className="cv-empty">暂无记录。</p>}
        {content[category].map((entry,index)=><article className="cv-entry cv-edit-entry" key={index}>
          <header className="cv-row-head"><strong>记录 {index+1}</strong><div>
            <button aria-label={'记录 '+(index+1)+'上移'} type="button" disabled={index===0} onClick={()=>rows(category,old=>{const next=[...old];[next[index-1],next[index]]=[next[index],next[index-1]];return next})}>↑</button>
            <button aria-label={'记录 '+(index+1)+'下移'} type="button" disabled={index===content[category].length-1} onClick={()=>rows(category,old=>{const next=[...old];[next[index],next[index+1]]=[next[index+1],next[index]];return next})}>↓</button>
            <button type="button" onClick={()=>rows(category,old=>old.filter((_,i)=>i!==index))}>删除</button></div></header>
          <div className="cv-form-grid">{(Object.keys(labels[category]) as Array<keyof ResumeEntry>).map(key=><Field key={key} label={labels[category][key]} value={entry[key]} onChange={v=>change(category,index,key,v)} multiline={key==='description'||key==='details'||key==='tags'||key==='result'}/>)}</div>
        </article>)}
      </section>)}
    </fieldset>
  </div></main>
}
