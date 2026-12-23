import {ChartBar} from 'lucide-react'
import type {costBreakdown} from './lib/workflow'

const platforms={linux:'Linux',windows:'Windows',mac:'macOS'}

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
