import {ChartBar} from 'lucide-react'
import type {costBreakdown,workspaceOverview} from './lib/workflow'

const platforms={linux:'Linux',windows:'Windows',mac:'macOS'}

type OverviewProps = {
  rows:ReturnType<typeof workspaceOverview>; selected:number; jump:(index:number)=>void
  zh:boolean; fmt:(n:number)=>string
}
export function Overview({rows,selected,jump,zh,fmt}:OverviewProps) {
  const max=rows[0]?.weighted
  return <div className="overview">
    <p className="muted">{zh?'按每次触发的已知加权分钟排序，不含被调用工作流的内部用量。':'Ranked by known weighted minutes per trigger. Called workflows are priced separately.'}</p>
    <div className="rankRow rankHead" aria-hidden="true">
      <span>{zh?'工作流':'Workflow'}</span><span>{zh?'加权分钟':'Weighted min'}</span>
      <span>{zh?'转 Linux 可省':'Linux savings'}</span><span>{zh?'审计发现':'Findings'}</span>
    </div>
    {rows.map(row=>{
      const priced=row.count>row.unknown
      const partial=row.unknown || row.dynamic
      const value=(n:number)=>priced?fmt(n)+(partial?' + ?':''):'—'
      return <button key={row.index} className="rankRow" aria-current={row.index===selected} onClick={()=>jump(row.index)}>
        <span className="rankFile">
          <code title={row.name}>{row.file}</code>
          {row.reusable && <em>workflow_call</em>}
          {!!row.calls && <em>{zh?'调用':'Calls'} {row.calls}</em>}
          {!!row.calledBy && <em>{zh?'被调用':'Called by'} {row.calledBy}</em>}
          {!!row.warnings && <em className="red" title={zh?'调用问题':'Call issues'}>⚠ {row.warnings}</em>}
        </span>
        <span><small>{zh?'加权分钟':'Weighted min'}</small>{value(row.weighted)}
          <svg className="costBar" aria-hidden="true"><rect width={(max?100*row.weighted/max:0)+'%'} height="100%" rx="4"/></svg>
        </span>
        <span className="green"><small>{zh?'转 Linux 可省':'Linux savings'}</small>{value(row.delta)}</span>
        <span>{row.invalid ? (zh?'YAML 无效':'Invalid YAML') :
          <><strong className="HIGH">HIGH {row.high}</strong> <strong className="MED">MED {row.med}</strong></>}</span>
      </button>
    })}
  </div>
}

type Props = {costs:ReturnType<typeof costBreakdown>; zh:boolean; fmt:(n:number)=>string}
export function CostChart({costs:{jobs,totals},zh,fmt}:Props) {
  const partial=totals.dynamic || totals.unknown>0
  const unit=zh?'加权分钟':'weighted min'
  return <section className="panel costs" aria-labelledby="cost-title">
    <div className="bar">
      <h2 id="cost-title"><ChartBar/>{zh?'运行器成本明细':'Runner Cost Breakdown'}</h2>
      <small>{partial && (zh?'仅已知部分 · ':'Known only · ')}{fmt(totals.weighted)} {unit}</small>
    </div>
    <div className="costRows">
      {jobs.map(j=>{
        const percent=totals.weighted ? 100*j.weighted/totals.weighted : 0
        const labels=j.runners.map(r=>platforms[r.platform]+' '+r.multiplier+'×'+
          (r.count>1 ? ' ('+r.count+(zh?' 次)':' runs)') : ''))
        if (j.unknown) labels.push(j.unknown+(zh?' 个未知运行器':' unknown'))
        if (j.dynamic) labels.push(zh?'动态矩阵':'Dynamic matrix')
        const known=j.runners.length>0
        return <div className="costRow" key={j.id}>
          <code title={j.id}>{j.id}</code>
          <small>{labels.join(' · ')}</small>
          <svg className="costBar" aria-hidden="true">
            <rect width={percent+'%'} height="100%" rx="5"/>
          </svg>
          <b>{known ? fmt(j.weighted)+(j.unknown?' + ?':'')+(zh?' 分钟':' min') : '—'}</b>
          <span>{known && totals.weighted ? (percent>0 && percent<0.1?'<0.1':Number(percent.toFixed(1)))+'%' : '—'}</span>
        </div>
      })}
    </div>
  </section>
}
