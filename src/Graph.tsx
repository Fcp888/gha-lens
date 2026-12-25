import { useRef, useState } from 'react'
import { Box, CheckCheck, FileBarChart, FlaskConical, Maximize, Minus, PackageOpen, Plus, Workflow as Flow, Route, CircleDollarSign, Terminal, Grid2X2 } from 'lucide-react'
import type { Workflow, Job } from './lib/workflow'
import type { Rates } from './lib/costs'
import type { WorkflowCall } from './lib/workspace'
import { callStatus } from './lib/report'
import type { Finding } from './lib/auditor'

type Props = { w: Workflow; rates: Rates; issues: Finding[]; zh: boolean; open: (j: Job) => void; calls: WorkflowCall[]; jump: (index: number) => void }
const icons = { prepare: PackageOpen, lint: CheckCheck, test: FlaskConical, build: Box, report: FileBarChart }
const width = 214, height = 88
export function Graph({ w, rates, issues, zh, open, calls, jump }: Props) {
  const [critical, setCritical] = useState(false)
  const [risk, setRisk] = useState(true)
  const [expand, setExpand] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [offset, pan] = useState({ x: 0, y: 0 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const canExpand = w.jobs.some(j => j.runs.length > 1) && w.jobs.reduce((n, j) => n + j.runs.length, 0) <= 64
  const nodes = w.jobs.flatMap(job => expand && job.runs.length > 1
    ? job.runs.map((run, i) => ({ job, key: job.id + '#' + (i + 1), runs: [run] }))
    : [{ job, key: job.id, runs: job.runs }])
  const cols = Math.max(...w.jobs.map(j => j.wave)) + 1
  const layers = Array.from({ length: cols }, (_, i) => nodes.filter(n => n.job.wave === i))
  const rows = Math.max(...layers.map(layer => layer.length))
  const H = Math.max(256, rows * 112 + 28), W = Math.max(900, cols * 304)
  const fit = Math.min(1, 900 / W, 390 / H)
  const scale = fit * zoom
  const vh = Math.min(H, 440)
  const positions = new Map<string, { x: number; y: number }>()
  layers.forEach((layer, i) => layer.forEach((j, k) => positions.set(j.key, {
    x: W / 2 + (i - (cols - 1) / 2) * 310 - width / 2, y: H / 2 + (k - (layer.length - 1) / 2) * 112 - height / 2
  })))
  function change(factor: number) {
    const next = Math.min(6 / fit, Math.max(.25, zoom * factor))
    pan({ x: offset.x * next / zoom, y: offset.y * next / zoom })
    setZoom(next)
  }
  return <section className="panel graph">
    <div className="bar"><h2><Flow />{zh ? '任务依赖图' : 'Job graph'}</h2>
      <span className="muted wave">{w.waves.length} {zh ? '个并行波次' : 'waves'}</span>
      <div className="switches">
        {canExpand && <button className={expand ? 'active' : ''} aria-pressed={expand} onClick={() => { setExpand(!expand); pan({ x: 0, y: 0 }); setZoom(1) }}><Grid2X2 />{zh ? '展开矩阵' : 'Expand matrix'}</button>}
        <button className={critical ? 'active' : ''} aria-pressed={critical} onClick={() => setCritical(!critical)}><Route />{zh ? '关键路径' : 'Critical path'}</button>
        <button className={risk ? 'risk' : ''} aria-pressed={risk} onClick={() => setRisk(!risk)}><CircleDollarSign />{zh ? '成本风险' : 'Cost risks'}</button>
      </div>
    </div>
    <div className="legend">
      <span><b className="dot orange" />{zh ? '橙框：高成本/大矩阵' : 'Amber: high-cost or large matrix'}</span>
      <span><b className="dot purple" />{zh ? '紫线：最慢关键路径' : 'Purple: slowest critical path'}</span>
      <span>{zh ? '×N 为矩阵次数，N× 为计费倍率 · 点击节点查看原因与修法' : '×N matrix runs, N× billing rate · Click a job for details & fixes'}</span>
    </div>
    <div className="canvas">
      <svg className={'network ' + (rows < 3 ? 'short' : rows > 3 ? 'tall' : '')} viewBox={`0 0 900 ${vh}`} aria-label={zh ? '任务依赖图' : 'DAG'}
        onPointerDown={e => {
          if ((e.target as Element).closest('button')) return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerMove={e => {
          if (!drag.current) return
          const factor = 1 / (e.currentTarget.getScreenCTM()?.a || 1)
          pan({ x: offset.x + (e.clientX - drag.current.x) * factor, y: offset.y + (e.clientY - drag.current.y) * factor })
          drag.current = { x: e.clientX, y: e.clientY }
        }}
        onLostPointerCapture={() => drag.current = null}
        onPointerUp={() => drag.current = null}
        onWheel={e => { if (e.shiftKey) change(e.deltaY > 0 ? .9 : 1.1) }}>
        <defs>{['#a0acc2', '#574de0'].map((color, i) => <marker key={color} id={'tip' + i} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0L10 5L0 10Z" fill={color} /></marker>)}</defs>
        <g transform={`translate(${450 + offset.x},${vh / 2 + offset.y}) scale(${scale}) translate(${-W / 2},${-H / 2})`}>
          {nodes.flatMap(({ job: j, key }) => nodes.filter(n => j.needs.includes(n.job.id)).map(source => {
            const dep = source.job.id
            const start = positions.get(source.key), end = positions.get(key)!
            if (!start) return null
            const x = start.x + width, y = start.y + height / 2, v = end.y + height / 2
            const dx = (end.x - x) / 2
            const strong = critical && w.path.indexOf(dep) >= 0 && w.path.indexOf(dep) + 1 === w.path.indexOf(j.id)
            const path = dx < 0 ? `M${x},${y} c48,0 48,${v - y - 55} 0,${v - y - 55} H${end.x} q-44,25 0,55`
              : dx > 120 ? `M${x},${y} q30,0 42,-56 H${end.x - 42} Q${end.x - 30},${v} ${end.x - 3},${v}`
                : `M${x},${y} C${x + dx},${y} ${end.x - dx},${v} ${end.x - 3},${v}`
            return <path key={key + '/' + source.key} d={path} stroke={strong ? '#574de0' : '#b0bbce'} strokeWidth={strong ? 2.6 : 1.8} fill="none" markerEnd={`url(#tip${strong ? 1 : 0})`} />
          }))}
          {nodes.map(({ job: j, key, runs }) => {
            const pos = positions.get(key)!
            const flags = issues.filter(f => f.job === j.id)
            const Icon = Object.hasOwn(icons, j.id) ? icons[j.id as keyof typeof icons] : Terminal
            const labels = [...new Set(runs.map(r => r.label))]
            const factors = [...new Set(runs.map(r => r.platform ? rates[r.platform] : '?'))]
            const single = key !== j.id
            const hot = risk && flags.some(f => ['expensive', 'explosion'].includes(f.rule))
            const chosen = critical && w.path.includes(j.id)
            const call = calls.find(c => c.job === j.id)
            const target = call?.targetIndex
            return <foreignObject key={key} x={pos.x - 5} y={pos.y - 5} width={width + 10} height={height + 10}>
              <div className="nodeWrap">
                <button onClick={() => open(j)} className={`node ${hot ? 'hot' : ''} ${chosen ? 'chosen' : ''}`} title={single ? key + ' ' + JSON.stringify(runs[0].values) : j.id}>
                  <span className="nodehead"><span className="nodeicon"><Icon /></span>
                    <b>{single ? j.id + ' ' + Object.values(runs[0].values).map(v => typeof v === 'object' ? JSON.stringify(v) : String(v)).join(' / ') : j.id}</b>
                    {!single && j.matrix && <strong>×{j.dynamic ? '?' : j.runs.length}</strong>}
                    {!!flags.length && <i className={flags[0].severity} />}
                  </span>
                  {call ? <span className="nodedata">{target === undefined &&
                    <span title={call.uses}>{callStatus(call, zh)} · {call.target}</span>}</span> :
                    <span className="nodedata"><span>{j.raw.uses ? 'reusable' : labels.length > 1 ? 'mixed' : labels[0] || '—'}</span>
                      <em>{factors.length === 1 ? factors[0] : '?'}×</em>
                      <small>{j.steps.length} {zh ? '步' : 'steps'}</small></span>}
                </button>
                {call && target !== undefined && <button className="callBadge" onClick={() => jump(target)}
                  title={call.uses + ' · ' + callStatus(call, zh)}>
                  <span>{call.cycle || call.status !== 'resolved' ? '⚠ ' : ''}→ {call.target}</span>
                </button>}
              </div>
            </foreignObject>
          })}
        </g>
      </svg>
      <div className="zoom">
        <button aria-label={zh ? '缩小' : 'Zoom out'} onClick={() => change(.8)}><Minus /></button>
        <small>{Math.round(scale * 100)}%</small>
        <button aria-label={zh ? '放大' : 'Zoom in'} onClick={() => change(1.25)}><Plus /></button>
        <button aria-label={zh ? '重置视图' : 'Reset view'} onClick={() => { setZoom(1); pan({ x: 0, y: 0 }) }}><Maximize /></button>
      </div>
    </div>
  </section>
}
