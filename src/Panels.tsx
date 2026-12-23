import {useEffect, useMemo, useState} from 'react'
import {CheckCircle2, ChevronRight, Copy, Download, FileDiff, FileCode2, ScanSearch} from 'lucide-react'
import {detail,title,type Finding,type Lang,type Rule} from './lib/auditor'
import {patch} from './lib/patcher'
import {str,type Workflow,type WorkflowCall,type Job,type Rates} from './lib/workflow'
import {callStatus,markdownSummary} from './lib/report'

export function download(file:string,content:string,type='text/plain') {
  const url=URL.createObjectURL(new Blob([content],{type:type+';charset=utf-8'}))
  const a=document.createElement('a')
  a.href=url
  a.download=file
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(()=>URL.revokeObjectURL(url),30000)
}

export function CopySummary({w,rates,lang,calls}:{w:Workflow;rates:Rates;lang:Lang;calls:WorkflowCall[]}) {
  const zh=lang==='zh'
  const [status,setStatus]=useState<'ready'|'copied'|'fallback'>('ready')
  useEffect(()=>{
    if (status!=='copied') return
    const timer=setTimeout(()=>setStatus('ready'),2500)
    return ()=>clearTimeout(timer)
  },[status])
  return <div className="copySummary">
    <button className="outline" onClick={async()=>{
      const summary=markdownSummary(w,rates,lang,calls)
      try {
        await navigator.clipboard.writeText(summary)
        setStatus('copied')
      } catch { setStatus('fallback') }
    }}>
      {status==='copied'?<CheckCircle2/>:<Copy/>}
      <span role="status">{status==='copied' ? (zh?'已复制 PR 摘要':'PR summary copied') :
        (zh?'复制 Markdown PR 审计摘要':'Copy Markdown PR Audit Summary')}</span>
    </button>
    {status==='fallback' && <>
      <small role="status">{zh?'无法访问剪贴板':'Clipboard unavailable'}</small>
      <button className="outline" onClick={()=>download(w.file+'.md',markdownSummary(w,rates,lang,calls),'text/markdown')}><Download/>.md</button>
    </>}
  </div>
}

export function Source({w,from=1,to,line}:{w:Workflow;from?:number;to?:number;line?:number}) {
  return <pre className="source">{w.source.split(/\r?\n/).slice(from-1,to).map((s,i)=>{
    const n=from+i
    const parts=/^(\s*(?:- )?[\w-]+:)(.*)$/.exec(s)
    return <span className={n===line?'highlight':''} key={i} ref={el=>{if (el && n===line) el.scrollIntoView?.({block:'center'})}}>
      <em>{n}</em>{parts?<><b>{parts[1]}</b>{parts[2]}</>:s}{'\n'}
    </span>
  })}</pre>
}
type Props = {w:Workflow;issues:Finding[];lang:Lang}
export function Findings({issues,lang,open}:{issues:Finding[];lang:Lang;open:(f:Finding)=>void}) {
  return issues.length?<div>{issues.map((f,i)=>
    <button className="finding" key={i} onClick={()=>open(f)}>
      <strong className={f.severity}>{f.severity}</strong>
      <span><b>{title(f.rule,lang)}</b><small>{detail(f.rule,lang)}</small></span>
      <code>{f.job||'workflow'}</code><em>L{f.line}</em><ChevronRight/>
    </button>)}</div>:<div className="clean"><CheckCircle2/>{lang==='zh'?'未命中审计规则':'No matching rules'}</div>
}

function PatchPanel({w,issues,lang}:Props) {
  const zh=lang==='zh'
  const choices = [...new Set(issues.filter(f=>f.fix).map(f=>f.rule))]
  const [selected,set] = useState<Rule[]>(choices)
  const [copy,status] = useState('')
  const result=useMemo(()=>{
    try {return patch(w,selected)} catch {return null}
  },[w,selected])
  if(!result) return <p className="pad">{zh?'无法验证补丁。锚点、别名、合并键或解析异常请手动处理。':'Cannot verify patch. Review anchors, aliases, merge keys or diagnostics manually.'}</p>
  if(!choices.length) return <p className="pad">{zh?'没有可自动修改的项目':'No eligible changes'}</p>
  return <div className="pad">
    <div className="notice">{zh?'仅供审阅。确认允许取消运行、30 分钟上限、只读权限及 npm / pip 锁文件与路径。格式和注释可能变化。':'Review cancellation, 30-minute timeouts, read-only permissions, npm/pip lockfiles and paths. Formatting and comments may change.'}</div>
    <div className="options">{choices.map(rule=><label key={rule}><input type="checkbox" checked={selected.includes(rule)} onChange={e=>{
      status('');set(e.target.checked?[...selected,rule]:selected.filter(r=>r!==rule))
    }}/>{title(rule,lang)}</label>)}</div>
    {result.diff && <>
      <div className="options">
        <button className="primary" onClick={async()=>{
          try{await navigator.clipboard.writeText(result.yaml);status(zh?'已复制':'Copied')}
          catch{status(zh?'无法复制，请下载 YAML':'Clipboard unavailable. Download YAML.')}
        }}><Copy/>{zh?'复制 YAML':'Copy YAML'}</button>
        <button className="outline" onClick={()=>download(w.file+'.patch',result.diff)}><Download/>.patch</button>
        <button className="outline" onClick={()=>download(w.file,result.yaml)}><Download/>YAML</button>
        <span role="status">{copy}</span>
      </div>
      <pre className="diff">{result.diff.split('\n').map((s,i)=><span key={i} className={s.startsWith('+')?'add':s.startsWith('-')?'del':''}>{s}{'\n'}</span>)}</pre>
    </>}
  </div>
}
export function Panels(props:Props & {open:(f:Finding)=>void}) {
  const {w,issues,lang,open}=props
  const zh=lang==='zh'
  const [tab,set]=useState(0)
  const [filter,select]=useState('ALL')
  return <section className="panel">
    <div className="bar tabs">
      <button className={!tab?'selected':''} onClick={()=>set(0)}><ScanSearch/>{zh?'审计发现':'Findings'} <b>{issues.length}</b></button>
      <button className={tab===1?'selected':''} onClick={()=>set(1)}><FileDiff/>{zh?'修复补丁':'Patch diff'}</button>
      <button className={tab===2?'selected':''} onClick={()=>set(2)}><FileCode2/>{zh?'源文件':'Source'}</button>
      {!tab && <select aria-label="Severity" value={filter} onChange={e=>select(e.target.value)}>{['ALL','HIGH','MED','LOW'].map(s=>
        <option key={s} value={s}>{s==='ALL'?(zh?'全部级别':'All levels'):s} ({issues.filter(f=>f.severity===s||s==='ALL').length})</option>)}</select>}
    </div>
    {!tab ? <Findings lang={lang} open={open} issues={issues.filter(f=>filter==='ALL'||f.severity===filter)}/>:
      tab===1?<PatchPanel {...props}/>:<Source w={w}/>}
  </section>
}

type LinkProps={zh:boolean;jump:(index:number,job?:string)=>void}
function Target({call,zh,jump}:{call:WorkflowCall}&LinkProps) {
  const index=call.targetIndex
  const label=<>→ {call.target} · {callStatus(call,zh)}</>
  return index===undefined ? <span>{label}</span> :
    <button onClick={()=>jump(index)} title={call.uses}>{label}</button>
}

export function Relations({calls,incoming,zh,jump}:LinkProps & {calls:WorkflowCall[];incoming:WorkflowCall[]}) {
  const [expanded,setExpanded]=useState(false)
  if (!calls.length && !incoming.length) return null
  const links=[...incoming,...calls]
  return <div className="relations">
    {(expanded?links:links.slice(0,3)).map((c,i)=>i<incoming.length ?
      <button key={i} onClick={()=>jump(c.callerIndex,c.job)}>{zh?'调用方':'Called by'} {c.caller} / {c.job}</button> :
      <span key={i} className="relation">{c.job} <Target call={c} zh={zh} jump={jump}/></span>)}
    {links.length>3 && <button aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>
      {expanded?(zh?'收起':'Less'):'+'+(links.length-3)}
    </button>}
  </div>
}

export function Inspector({w,issues,lang,job,focus,call,jump}:Props & {job?:Job;focus?:Finding;call?:WorkflowCall;jump:LinkProps['jump']}) {
  const [current,choose]=useState(focus)
  const zh=lang==='zh'
  return <>
    {job && <>
      <p className="muted">{job.needs.length?'needs → '+job.needs.join(', ') : (zh?'起始任务':'Entry job')} · L{job.line}–{job.end}</p>
      {call ? <>
        <h3>{zh?'可复用工作流':'Reusable workflow'}</h3>
        <div className="relations"><Target call={call} zh={zh} jump={jump}/></div>
      </> : <>
        <h3>{zh?'执行步骤':'Steps'}</h3>
        <ol>{job.steps.map((s,i)=><li key={i}><code>{str(s.raw.name)||s.uses||s.run}</code></li>)}</ol>
      </>}
      {job.matrix && <details><summary>{zh?'矩阵组合':'Matrix combinations'} ({job.dynamic?'?':job.runs.length})</summary>
        {job.runs.map((r,i)=><p key={i}><code>{r.label} · {JSON.stringify(r.values)}</code></p>)}</details>}
    </>}
    <h3>{zh?'关联发现':'Matched findings'}</h3>
    <Findings issues={issues.filter(f=>f.job===job?.id)} lang={lang} open={choose}/>
    <h3>{w.file} · L{current?.line||job?.line||1}</h3>
    <Source w={w} from={job?.line} to={job?.end} line={current?.line||job?.line||1}/>
  </>
}
