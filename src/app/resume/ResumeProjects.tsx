"use client"

import { useRef, useState } from 'react'
import { ArrowUpRight, ChevronRight, X, Code2, Layers3, Network, Workflow, MonitorSmartphone } from 'lucide-react'
import { Carousel } from '@/components/ui/carousel'
import type { ResumeEntry } from '@/lib/resumeSchema'

const tones = ['mint','blue','violet','amber','mint']
const symbols = [Network, Workflow, Layers3, MonitorSmartphone, Code2]
const lines = (value: string) => value.split(/\n+/).map(s => s.trim()).filter(Boolean)
const pad = (n:number) => String(n).padStart(2,'0')

export default function ResumeProjects({ entries }: {entries: ResumeEntry[]}) {
  const [selected, setSelected] = useState<number|null>(null)
  const modal = useRef<HTMLDialogElement>(null)
  const trigger = useRef<HTMLButtonElement|null>(null)
  const item = selected === null ? null : entries[selected]
  function open(index:number, button:HTMLButtonElement) {
    trigger.current = button
    setSelected(index)
    // React mounts the selected content before the modal's next paint.
    requestAnimationFrame(() => modal.current?.showModal())
  }
  return <div className="resume-project-gallery" data-reveal>
    <Carousel autoPlay autoPlayInterval={6500} paused={selected!==null}>
      {entries.map((entry,index) => {
        const Symbol = symbols[index % symbols.length]
        return <article className="resume-project" key={index} data-tone={tones[index%tones.length]}>
          <div className="resume-project-art" aria-hidden="true"><Symbol/><i/><i/><i/></div>
          <header className="resume-project-top"><span><i/> SELECTED WORK / {pad(index+1)}</span><span>{entry.period || 'CASE STUDY'}</span></header>
          <div className="resume-project-copy">
            <p className="resume-project-kicker">PROJECT {pad(index+1)}</p>
            <h3>{entry.title || entry.subtitle}</h3>
            {entry.description && <p className="resume-project-intro">{entry.description}</p>}
            {entry.tags && <div className="resume-project-tags">{lines(entry.tags).slice(0,5).map((tag,i)=><span key={i}>{tag}</span>)}</div>}
          </div>
          <footer className="resume-project-foot">
            {entry.result && <div><small>OUTCOME / 成果</small><strong>{entry.result}</strong></div>}
            <button type="button" className="resume-project-open" onClick={e=>open(index,e.currentTarget)}>项目详情 <ArrowUpRight size={15}/></button>
          </footer>
        </article>
      })}
    </Carousel>
    <p className="resume-carousel-hint">滑动 · 点击两侧项目 · 使用方向键切换</p>
    <dialog ref={modal} className="resume-project-dialog" aria-labelledby="resume-dialog-title" onClose={()=>{setSelected(null);trigger.current?.focus()}} onClick={e=>{if(e.target===modal.current) modal.current?.close()}}>
      {item && <div data-tone={tones[(selected??0)%tones.length]}>
        <header className="resume-dialog-head">
          <p>CASE STUDY / {pad((selected??0)+1)} {item.period && <span>{item.period}</span>}</p>
          <h2 id="resume-dialog-title">{item.title || item.subtitle}</h2>
          {item.description && <p>{item.description}</p>}
          <button type="button" className="resume-dialog-close" aria-label="关闭项目详情" onClick={()=>modal.current?.close()}><X size={18}/></button>
        </header>
        <div className="resume-dialog-body">
          <div>
            {item.title && item.subtitle && <><h3>项目职责</h3><p className="resume-dialog-role">{item.subtitle}</p></>}
            {item.details && <><h3>实现与技术细节</h3><ol className="resume-dialog-points">{lines(item.details).map((point,i)=><li key={i}><span>{pad(i+1)}</span>{point}</li>)}</ol></>}
          </div>
          <aside>
            {item.result && <div className="resume-dialog-result"><small>OUTCOME / 成果</small><strong>{item.result}</strong></div>}
            {item.tags && <><h3>技术栈</h3><div className="resume-project-tags">{lines(item.tags).map((tag,i)=><span key={i}>{tag}</span>)}</div></>}
          </aside>
        </div>
        <footer><button type="button" onClick={()=>modal.current?.close()}>返回项目轮播 <ChevronRight size={15}/></button></footer>
      </div>}
    </dialog>
  </div>
}
