import { useEffect, useMemo, useState } from 'react'
import { CheckCircle2, ChevronRight, Copy, Download, FileDiff, FileCode2, Route, ScanSearch, Sparkles } from 'lucide-react'
import { detail, meaning, title, type Finding, type Lang, type Rule } from './lib/auditor'
import { costBreakdown, type Rates } from './lib/costs'
import { patch } from './lib/patcher'
import { str, type Workflow, type Job } from './lib/workflow'
import type { WorkflowCall } from './lib/workspace'
import { callStatus, markdownSummary } from './lib/report'

export function download(file: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type: type + ';charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = file
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

async function copyText(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}

export function CopySummary({ w, rates, lang, calls }: { w: Workflow; rates: Rates; lang: Lang; calls: WorkflowCall[] }) {
  const zh = lang === 'zh'
  const [status, setStatus] = useState<'ready' | 'copied' | 'fallback'>('ready')
  useEffect(() => {
    if (status !== 'copied') return
    const timer = setTimeout(() => setStatus('ready'), 2500)
    return () => clearTimeout(timer)
  }, [status])
  return <div className="copySummary">
    <button className="outline" onClick={async () => {
      setStatus(await copyText(markdownSummary(w, rates, lang, calls)) ? 'copied' : 'fallback')
    }}>
      {status === 'copied' ? <CheckCircle2 /> : <Copy />}
      <span role="status">{status === 'copied' ? (zh ? '已复制 PR 摘要' : 'PR summary copied') :
        (zh ? '复制 Markdown PR 审计摘要' : 'Copy Markdown PR Audit Summary')}</span>
    </button>
    {status === 'fallback' && <>
      <small role="status">{zh ? '无法访问剪贴板' : 'Clipboard unavailable'}</small>
      <button className="outline" onClick={() => download(w.file + '.md', markdownSummary(w, rates, lang, calls), 'text/markdown')}><Download />.md</button>
    </>}
  </div>
}

export function Source({ w, from = 1, to, line }: { w: Workflow; from?: number; to?: number; line?: number }) {
  return <pre className="source">{w.source.split(/\r?\n/).slice(from - 1, to).map((s, i) => {
    const n = from + i
    const parts = /^(\s*(?:- )?[\w-]+:)(.*)$/.exec(s)
    return <span className={n === line ? 'highlight' : ''} key={i} ref={el => { if (el && n === line) el.scrollIntoView?.({ block: 'center' }) }}>
      <em>{n}</em>{parts ? <><b>{parts[1]}</b>{parts[2]}</> : s}{'\n'}
    </span>
  })}</pre>
}

type Props = { w: Workflow; issues: Finding[]; lang: Lang }
export function Findings({ issues, lang, open }: { issues: Finding[]; lang: Lang; open: (f: Finding) => void }) {
  const zh = lang === 'zh'
  return issues.length ? <div>{issues.map((f, i) =>
    <button className="finding" key={i} onClick={() => open(f)}>
      <strong className={f.severity}>{f.severity}</strong>
      <span className="findingText">
        <span className="findingHead">
          <b>{title(f.rule, lang)}</b>
          {f.fix && <em className="fixTag">{zh ? '可自动修复' : 'Auto-fix'}</em>}
        </span>
        <small className="whyLine">{meaning(f.rule, lang)}</small>
        <small>{zh ? '怎么修：' : 'Fix: '}{detail(f.rule, lang)}</small>
      </span>
      <code>{f.job || 'workflow'}</code><em>L{f.line}</em><ChevronRight />
    </button>)}</div> : <div className="clean"><CheckCircle2 />{zh ? '未命中审计规则' : 'No matching rules'}</div>
}

function PatchPanel({ w, issues, lang }: Props) {
  const zh = lang === 'zh'
  const choices = [...new Set(issues.filter(f => f.fix).map(f => f.rule))]
  const [selected, set] = useState<Rule[]>(choices)
  const [copy, status] = useState('')
  const result = useMemo(() => {
    try { return patch(w, selected) } catch { return null }
  }, [w, selected])
  if (!result) return <p className="pad">{zh ? '无法验证补丁。锚点、别名、合并键或解析异常请手动处理。' : 'Cannot verify patch. Review anchors, aliases, merge keys or diagnostics manually.'}</p>
  if (!choices.length) return <p className="pad">
    {issues.length
      ? (zh ? `检测到 ${issues.length} 条需人工判断的建议（例如矩阵选型、权限或 Action SHA），暂不自动改写。请切回「审计发现」查看每条修法。` : `${issues.length} finding(s) require manual review (such as matrix sizing, permissions, or Action SHAs) and cannot be safely auto-rewritten. See Findings for fix guidance.`)
      : (zh ? '没有可自动修改的项目' : 'No eligible changes')}
  </p>
  return <div className="pad">
    <div className="notice">{zh ? '仅供审阅。确认允许取消运行、30 分钟上限、只读权限及 npm / pip 锁文件与路径。格式和注释可能变化。' : 'Review cancellation, 30-minute timeouts, read-only permissions, npm/pip lockfiles and paths. Formatting and comments may change.'}</div>
    <div className="options">{choices.map(rule => <label key={rule}><input type="checkbox" checked={selected.includes(rule)} onChange={e => {
      status(''); set(e.target.checked ? [...selected, rule] : selected.filter(r => r !== rule))
    }} />{title(rule, lang)}</label>)}</div>
    {result.diff && <>
      <div className="options">
        <button className="primary" onClick={async () => {
          status(await copyText(result.yaml) ? (zh ? '已复制' : 'Copied') : (zh ? '无法复制，请下载 YAML' : 'Clipboard unavailable. Download YAML.'))
        }}><Copy />{zh ? '复制 YAML' : 'Copy YAML'}</button>
        <button className="outline" onClick={() => download(w.file + '.patch', result.diff)}><Download />.patch</button>
        <button className="outline" onClick={() => download(w.file, result.yaml)}><Download />YAML</button>
        <span role="status">{copy}</span>
      </div>
      <pre className="diff">{result.diff.split('\n').map((s, i) => <span key={i} className={s.startsWith('+') ? 'add' : s.startsWith('-') ? 'del' : ''}>{s}{'\n'}</span>)}</pre>
    </>}
  </div>
}

export function Panels(props: Props & { tab: number; setTab: (tab: number) => void; open: (f: Finding) => void }) {
  const { w, issues, lang, open, tab, setTab } = props
  const zh = lang === 'zh'
  const [filter, select] = useState('ALL')
  const fixCount = new Set(issues.filter(f => f.fix).map(f => f.rule)).size
  return <section className="panel">
    <div className="bar tabs" role="tablist" aria-label={zh ? '分析面板' : 'Analysis panels'}>
      <button role="tab" aria-selected={!tab} className={!tab ? 'selected' : ''} onClick={() => setTab(0)}><ScanSearch />{zh ? '审计发现' : 'Findings'} <b>{issues.length}</b></button>
      <button role="tab" aria-selected={tab === 1} className={tab === 1 ? 'selected' : ''} title={fixCount ? (zh ? `${fixCount} 类可自动修复` : `${fixCount} auto-fixable rule(s)`) : undefined} onClick={() => setTab(1)}><FileDiff />{zh ? '修复补丁' : 'Patch diff'}{!!fixCount && <i className="tabDot" aria-hidden="true" />}</button>
      <button role="tab" aria-selected={tab === 2} className={tab === 2 ? 'selected' : ''} onClick={() => setTab(2)}><FileCode2 />{zh ? '源文件' : 'Source'}</button>
      {!tab && <select aria-label={zh ? '严重级别' : 'Severity'} value={filter} onChange={e => select(e.target.value)}>{['ALL', 'HIGH', 'MED', 'LOW'].map(s =>
        <option key={s} value={s}>{s === 'ALL' ? (zh ? '全部级别' : 'All levels') : s} ({issues.filter(f => f.severity === s || s === 'ALL').length})</option>)}</select>}
    </div>
    {!tab ? <Findings lang={lang} open={open} issues={issues.filter(f => filter === 'ALL' || f.severity === filter)} /> :
      tab === 1 ? <PatchPanel {...props} /> : <Source w={w} />}
  </section>
}

type LinkProps = { zh: boolean; jump: (index: number, job?: string) => void }
function Target({ call, zh, jump }: { call: WorkflowCall } & LinkProps) {
  const index = call.targetIndex
  const label = <>→ {call.target} · {callStatus(call, zh)}</>
  return index === undefined ? <span>{label}</span> :
    <button onClick={() => jump(index)} title={call.uses}>{label}</button>
}

export function Relations({ calls, incoming, zh, jump }: LinkProps & { calls: WorkflowCall[]; incoming: WorkflowCall[] }) {
  const [expanded, setExpanded] = useState(false)
  if (!calls.length && !incoming.length) return null
  const links = [...incoming, ...calls]
  return <div className="relations">
    {(expanded ? links : links.slice(0, 3)).map((c, i) => i < incoming.length ?
      <button key={i} onClick={() => jump(c.callerIndex, c.job)}>{zh ? '调用方' : 'Called by'} {c.caller} / {c.job}</button> :
      <span key={i} className="relation">{c.job} <Target call={c} zh={zh} jump={jump} /></span>)}
    {links.length > 3 && <button aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? (zh ? '收起' : 'Less') : '+' + (links.length - 3)}
    </button>}
  </div>
}

export function Inspector({ w, issues, lang, job, focus, call, jump, rates, openPatch }: Props & {
  job?: Job; focus?: Finding; call?: WorkflowCall; jump: LinkProps['jump']; rates: Rates; openPatch?: () => void
}) {
  const [current, choose] = useState(focus)
  const zh = lang === 'zh'
  const matched = issues.filter(f => f.job === job?.id)
  const onPath = job ? w.path.includes(job.id) : false
  const jobCost = job ? costBreakdown(w, rates).jobs.find(j => j.id === job.id) : undefined
  const canPatch = matched.some(f => f.fix) && !w.complex && !w.diagnostics.length
  const fmt = (n: number) => n.toLocaleString(zh ? 'zh-CN' : 'en', { maximumFractionDigits: 4 })
  const platformName = { linux: 'Linux', windows: 'Windows', mac: 'macOS' }
  const inflated = jobCost?.runners.filter(r => r.multiplier > rates.linux) ?? []
  return <>
    {job && <>
      <div className="jobBrief">
        <span className="chip">{zh ? `波次 ${job.wave + 1} / ${w.waves.length || 1}` : `Wave ${job.wave + 1} / ${w.waves.length || 1}`}</span>
        {onPath && <span className="chip pathChip"><Route />{zh ? '最慢关键路径' : 'Critical path'}</span>}
        {jobCost && jobCost.runners.length > 0 && <span className="chip">{zh ? `加权 ${fmt(jobCost.weighted)} 分钟` : `${fmt(jobCost.weighted)} weighted min`}</span>}
        {jobCost && jobCost.delta > 0 && <span className="chip saveChip">{zh ? `转 Linux 可省 ${fmt(jobCost.delta)} 分钟` : `Save ${fmt(jobCost.delta)} min on Linux`}</span>}
      </div>
      <p className="muted">{job.needs.length ? 'needs → ' + job.needs.join(', ') : (zh ? '起始任务（无前置依赖）' : 'Entry job (no dependencies)')} · L{job.line}–{job.end}</p>
      {onPath && <p className="modalCallout">
        {zh
          ? `为什么在关键路径上：该任务位于最长依赖链上，整个工作流至少要等它所在的链路跑完才能结束${job.slots > 1 ? `（受 max-parallel 限制需分 ${job.slots} 批串行）` : ''}。加速此任务能直接缩短总等待时间。`
          : `Why it's on the critical path: this job sits on the longest dependency chain, so the workflow cannot finish faster than this chain${job.slots > 1 ? ` (${job.slots} sequential batches under max-parallel)` : ''}. Speeding it up shortens total wait time.`}
      </p>}
      {inflated.length > 0 && <p className="modalCallout warn">
        {zh
          ? `为什么计费偏高：${inflated.map(r => `${platformName[r.platform]} 按 ${r.multiplier}× 计费（${r.count} 次 × ${rates.minutes} 分钟 = ${fmt(r.weighted)} 分钟）`).join('；')}，高于 Linux ${rates.linux}× 倍率。`
          : `Why minutes multiply: ${inflated.map(r => `${platformName[r.platform]} bills at ${r.multiplier}× (${r.count} × ${rates.minutes} min = ${fmt(r.weighted)} min)`).join('; ')}, above Linux's ${rates.linux}× rate.`}
      </p>}
      {call ? <>
        <h3>{zh ? '可复用工作流' : 'Reusable workflow'}</h3>
        <div className="relations"><Target call={call} zh={zh} jump={jump} /></div>
      </> : <>
        <h3>{zh ? '执行步骤' : 'Steps'}</h3>
        <ol>{job.steps.map((s, i) => <li key={i}><code>{str(s.raw.name) || s.uses || s.run}</code></li>)}</ol>
      </>}
      {job.matrix && <details><summary>{zh ? '矩阵组合' : 'Matrix combinations'} ({job.dynamic ? '?' : job.runs.length})</summary>
        {job.runs.map((r, i) => <p key={i}><code>{r.label} · {JSON.stringify(r.values)}</code></p>)}</details>}
    </>}
    <div className="inspectorHead">
      <h3>{zh ? '关联发现' : 'Matched findings'}</h3>
      {canPatch && openPatch && <button className="outline smallBtn" onClick={openPatch}><Sparkles />{zh ? '查看修复补丁' : 'Open patch diff'}</button>}
    </div>
    <Findings issues={matched} lang={lang} open={choose} />
    <h3>{w.file} · L{current?.line || job?.line || 1}</h3>
    <Source w={w} from={job?.line} to={job?.end} line={current?.line || job?.line || 1} />
  </>
}
