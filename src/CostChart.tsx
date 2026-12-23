import { ChartBar } from 'lucide-react'
import type { costBreakdown, Rates } from './lib/costs'
import type { workspaceOverview } from './lib/workspace'

const platforms = { linux: 'Linux', windows: 'Windows', mac: 'macOS' }

type OverviewProps = {
  rows: ReturnType<typeof workspaceOverview>; selected: number; jump: (index: number) => void
  zh: boolean; fmt: (n: number) => string
}
export function Overview({ rows, selected, jump, zh, fmt }: OverviewProps) {
  const max = rows[0]?.weighted
  return <div className="overview">
    <p className="muted">{zh ? '按每次触发的已知加权分钟排序，不含被调用工作流的内部用量。点击任意一行切换查看。' : 'Ranked by known weighted minutes per trigger. Called workflows are priced separately. Click any row to open it.'}</p>
    <div className="rankRow rankHead" aria-hidden="true">
      <span>{zh ? '工作流' : 'Workflow'}</span><span>{zh ? '加权分钟' : 'Weighted min'}</span>
      <span>{zh ? '转 Linux 可省' : 'Linux savings'}</span><span>{zh ? '审计发现' : 'Findings'}</span>
    </div>
    {rows.map(row => {
      const priced = row.count > row.unknown
      const partial = row.unknown || row.dynamic
      const value = (n: number) => priced ? fmt(n) + (partial ? ' + ?' : '') : '—'
      return <button key={row.index} className="rankRow" aria-current={row.index === selected} onClick={() => jump(row.index)}>
        <span className="rankFile">
          <code title={row.name}>{row.file}</code>
          {row.reusable && <em>workflow_call</em>}
          {!!row.calls && <em>{zh ? '调用' : 'Calls'} {row.calls}</em>}
          {!!row.calledBy && <em>{zh ? '被调用' : 'Called by'} {row.calledBy}</em>}
          {!!row.warnings && <em className="red" title={zh ? '调用问题' : 'Call issues'}>⚠ {row.warnings}</em>}
        </span>
        <span><small>{zh ? '加权分钟' : 'Weighted min'}</small>{value(row.weighted)}
          <svg className="costBar" aria-hidden="true"><rect width={(max ? 100 * row.weighted / max : 0) + '%'} height="100%" rx="4" /></svg>
        </span>
        <span className="green"><small>{zh ? '转 Linux 可省' : 'Linux savings'}</small>{value(row.delta)}</span>
        <span>{row.invalid ? (zh ? 'YAML 无效' : 'Invalid YAML') :
          <><strong className="HIGH">HIGH {row.high}</strong> <strong className="MED">MED {row.med}</strong></>}</span>
      </button>
    })}
  </div>
}

type Props = { costs: ReturnType<typeof costBreakdown>; rates: Rates; zh: boolean; fmt: (n: number) => string }
export function CostChart({ costs: { jobs, totals }, rates, zh, fmt }: Props) {
  const partial = totals.dynamic || totals.unknown > 0
  const unit = zh ? '加权分钟' : 'weighted min'
  const savePct = totals.weighted ? Number((100 * totals.delta / totals.weighted).toFixed(1)) : 0
  return <section className="panel costs" aria-labelledby="cost-title">
    <div className="bar">
      <h2 id="cost-title"><ChartBar />{zh ? '运行器成本明细' : 'Runner Cost Breakdown'}</h2>
      <small>{partial && (zh ? '仅已知部分 · ' : 'Known only · ')}{fmt(totals.weighted)} {unit}</small>
    </div>
    {totals.delta > 0 && <p className="costNote">
      {zh
        ? `计费按系统乘倍率（Linux ${rates.linux}× / Windows ${rates.windows}× / macOS ${rates.mac}×）：若高倍率任务能在 Linux 等时运行，每次触发可省 ${fmt(totals.delta)} 分钟（${savePct}%）。`
        : `Billing scales by OS (Linux ${rates.linux}× / Windows ${rates.windows}× / macOS ${rates.mac}×): running higher-multiplier jobs on Linux in equal time saves ${fmt(totals.delta)} min/trigger (${savePct}%).`}
    </p>}
    <div className="costRows">
      {jobs.map(j => {
        const percent = totals.weighted ? 100 * j.weighted / totals.weighted : 0
        const labels = j.runners.map(r => platforms[r.platform] + ' ' + r.multiplier + '×' +
          (r.count > 1 ? ' (' + r.count + (zh ? ' 次)' : ' runs)') : ''))
        if (j.unknown) labels.push(j.unknown + (zh ? ' 个未知运行器' : ' unknown'))
        if (j.dynamic) labels.push(zh ? '动态矩阵' : 'Dynamic matrix')
        const known = j.runners.length > 0
        return <div className="costRow" key={j.id}>
          <code title={j.id}>{j.id}</code>
          <small>{labels.join(' · ')}</small>
          <svg className="costBar" aria-hidden="true">
            <rect width={percent + '%'} height="100%" rx="5" />
          </svg>
          <b>{known ? fmt(j.weighted) + (j.unknown ? ' + ?' : '') + (zh ? ' 分钟' : ' min') : '—'}</b>
          <span>{known && totals.weighted ? (percent > 0 && percent < 0.1 ? '<0.1' : Number(percent.toFixed(1))) + '%' : '—'}</span>
        </div>
      })}
    </div>
  </section>
}
