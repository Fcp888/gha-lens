import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Activity, ArrowDownRight, Boxes, ChartBar, CheckCircle2, CircleAlert, ClipboardPaste, CloudOff, Download, FileCode2, FileJson, FileText, FolderOpen, GitBranch, Layers3, Play, ShieldCheck, SlidersHorizontal, Timer, Trash2, UploadCloud, X } from 'lucide-react'
import { Graph } from './Graph'
import { CostChart, Overview } from './CostChart'
import { CopySummary, Inspector, Panels, Relations, Source, download } from './Panels'
import { audit, type Finding, type Lang } from './lib/auditor'
import { costBreakdown, defaults } from './lib/costs'
import { parseWorkflow, type Job } from './lib/workflow'
import { workspaceLinks, workspaceOverview } from './lib/workspace'
import { dropped, importEntry, yamlFile, type Input, type ImportEntry } from './lib/input'
import { diagnosticHint, diagnosticText, report } from './lib/report'
import { demoMeta, demos, starterWorkflow } from './demo'

function Modal({ title, close, closeLabel = 'Close', children, wide = false }: { title: string; close: () => void; closeLabel?: string; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  return <dialog ref={ref} className={wide ? 'wide' : ''} onCancel={close} onClick={e => { if (e.target === ref.current) close() }}>
    <div><div className="bar"><h2>{title}</h2><button aria-label={closeLabel} onClick={close}><X /></button></div>
      <div className="pad">{children}</div></div>
  </dialog>
}

type Dialog = 'paste' | 'rates' | 'export' | 'job' | 'estimate' | 'path' | 'runs' | 'overview'

export function App() {
  const [lang, language] = useState<Lang>('zh')
  const zh = lang === 'zh'
  const t = (cn: string, en: string) => zh ? cn : en
  const [inputs, load] = useState<Input[]>(demos)
  const [index, select] = useState(0)
  const [panelTab, setPanelTab] = useState(0)
  const [dialog, show] = useState<Dialog>()
  const [inspect, setInspect] = useState<{ job?: Job; focus?: Finding }>({})
  const [rates, setRates] = useState(defaults)
  const [draft, write] = useState('')
  const [error, fail] = useState('')
  const [over, drag] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const folder = useRef<HTMLInputElement>(null)
  const data = useMemo(() => inputs.map(x => {
    const w = parseWorkflow(x.source, x.file)
    return { w, issues: audit(w) }
  }), [inputs])
  const empty = data.length === 0
  const current = data[index]
  const links = useMemo(() => workspaceLinks(data.map(item => item.w)), [data])
  const calls = current ? links.calls.filter(c => c.callerIndex === index) : []
  const incoming = current ? links.calls.filter(c => c.targetIndex === index) : []
  const overviewTitle = t('工作流总览', 'All workflows')
  const costs = useMemo(() => current ? costBreakdown(current.w, rates) : null, [current, rates])
  const stats = costs?.totals
  const draftCheck = useMemo(() => draft.trim() ? parseWorkflow(draft, 'preview.yml') : null, [draft])
  const close = () => show(undefined)
  const open = (job?: Job, focus?: Finding) => { setInspect({ job, focus }); show('job') }
  function switchFile(i: number) { select(i); setPanelTab(0) }
  function jump(i: number, job?: string) {
    switchFile(i)
    if (job) open(data[i].w.jobs.find(j => j.id === job))
    else close()
  }
  const fmt = (v: number) => v.toLocaleString(zh ? 'zh-CN' : 'en', { maximumFractionDigits: 4 })
  const min = t('分钟', 'min')
  const demo = inputs === demos
  useEffect(() => { document.documentElement.lang = zh ? 'zh-CN' : 'en' }, [zh])
  function replace(items: Input[], start = 0) {
    select(start); setPanelTab(0); load(items); close(); fail(''); write('')
  }
  function add(items: Input[]) {
    const next = demo ? [] : [...inputs]
    const start = next.length
    if (start + items.length > 50 || [...next, ...items].reduce((n, item) => n + item.source.length, 0) > 2_097_152)
      throw Error('Limit')
    replace([...next, ...items], start)
  }
  const limit = t('请选择 YAML 文件，单个 ≤ 512 KiB，合计 ≤ 2 MiB，最多 50 个。', 'Select YAML files up to 512 KiB each, 2 MiB total and 50 files.')
  async function read(files: Promise<ImportEntry[]> | File[]) {
    try {
      const entries = Array.isArray(files) ? files.map(f => importEntry(f)) : await files
      const items = entries.filter(f => yamlFile(f.file))
      if (!items.length || items.length > 50 || items.some(f => f.blob.size > 524288) || items.reduce((n, f) => n + f.blob.size, 0) > 2097152) throw Error()
      add(await Promise.all(items.map(async ({ file, blob }) => ({ file, source: await blob.text() }))))
    } catch { fail(limit) }
  }
  const submitPaste = () => {
    if (!draft.trim()) return
    try { add([{ source: draft, file: `pasted-${demo || empty ? 1 : data.length + 1}.yml` }]) } catch { fail(limit); close() }
  }
  const assumptions = t('每次触发的静态估算，假设所有条件成立。不含排队、重试及被调用工作流内部任务。', 'Per trigger assuming all conditions pass. Excludes queues, retries and called workflow internals.')
  const note = t('权重仅用于比较，非实际账单。公共仓库的标准托管运行器通常免费，计费规则可能变化。', 'Illustrative weights only. Standard hosted runners are generally free in public repositories. Billing can change.')
  const w = current?.w
  const issues = current?.issues ?? []
  const invalid = !!w && w.diagnostics.some(d => d.code === 'yaml')
  const partial = !!stats && (!!stats.unknown || stats.dynamic)
  const meta = demo && w ? demoMeta[w.file] : undefined
  const modalProps = { close, closeLabel: t('关闭', 'Close') }
  return <div className="app"
    onDragOver={e => { e.preventDefault(); if (e.dataTransfer.types.includes('Files')) drag(true) }}
    onDragLeave={e => { if (!e.relatedTarget) drag(false) }}
    onDrop={e => { e.preventDefault(); drag(false); void read(dropped(e.dataTransfer)) }}>
    {over && <div className="dropmask"><UploadCloud />{t('松开以导入工作流', 'Drop workflows here')}</div>}
    <header>
      <div className="brand"><img src="./mark.svg" alt="" />gha-lens</div>
      <div className="headerRight">
        <span className="offline"><i />{t('本地离线分析', 'Local analysis')}</span>
        <div className="lang" role="group" aria-label={t('语言切换', 'Language')}><button className={zh ? 'on' : ''} aria-pressed={zh} onClick={() => language('zh')}>中文</button><button className={!zh ? 'on' : ''} aria-pressed={!zh} onClick={() => language('en')}>EN</button></div>
        <button className="outline" title={t('估算设置', 'Estimates')} onClick={() => show('rates')}><SlidersHorizontal />{t('估算设置', 'Estimates')}</button>
        <button className="primary" title={t('导出报告', 'Export')} disabled={empty} onClick={() => show('export')}><Download />{t('导出报告', 'Export')}</button>
      </div>
    </header>
    {error && <button role="alert" className="notice alertTop" onClick={() => fail('')}>{error}<X /></button>}
    <div className="workspace">
      <aside>
        <div className="sidehead"><h2><FolderOpen />{t('工作流', 'Workflows')}</h2><b>{data.length}</b></div>
        {!empty && <button className="outline overviewButton" aria-haspopup="dialog" onClick={() => show('overview')}><ChartBar />{overviewTitle}</button>}
        <div className="files">{data.map(({ w: item, issues: flags }, i) =>
          <div key={i} className={'file ' + (i === index ? 'current' : '')}>
            <button onClick={() => switchFile(i)} title={demo && demoMeta[item.file] ? `${item.file} — ${zh ? demoMeta[item.file].zh : demoMeta[item.file].en}` : item.file}><FileCode2 /><span>{item.file}</span>
              {item.diagnostics.length ? <CircleAlert className="red" /> : flags.length ? <b>{flags.length}</b> : <CheckCircle2 className="green" />}
            </button>
            {!demo && <button aria-label={t('移除 ' + item.file, 'Remove ' + item.file)} onClick={() => {
              const rest = inputs.filter((_, n) => n !== i)
              if (!rest.length) replace([])
              else { load(rest); setPanelTab(0); select(Math.max(0, index - (i <= index ? 1 : 0))) }
            }}><X /></button>}
          </div>)}</div>
        <div className="imports">
          <input hidden ref={picker} type="file" accept=".yml,.yaml" multiple onChange={e => { void read([...e.target.files!]); e.target.value = '' }} />
          <input hidden ref={folder} type="file" {...{ webkitdirectory: '' }} multiple onChange={e => { void read([...e.target.files!]); e.target.value = '' }} />
          <button className="drop" onClick={() => picker.current?.click()}><UploadCloud /><b>{t('点击或拖入工作流', 'Click or drop workflows')}</b><small>.yml / .yaml</small></button>
          <button className="link" onClick={() => folder.current?.click()}><FolderOpen />{t('导入文件夹', 'Import folder')}</button>
          <button className="link" onClick={() => show('paste')}><ClipboardPaste />{t('粘贴 YAML', 'Paste YAML')}</button>
          <button className="link demo" onClick={() => replace(demos)}><Play />{t('试用示例工作流', 'Try Demo Workflows')}</button>
          {!empty && <button className="link subtleLink" onClick={() => replace([])}><Trash2 />{t('清空工作区', 'Clear workspace')}</button>}
        </div>
        <div className="privacy"><ShieldCheck /><b>{t('隐私保护', 'Private by design')}</b>
          <p>{t('文件仅在浏览器内存中处理，不上传，不保存。', 'Files stay in browser memory. No uploads or storage.')}</p>
        </div>
      </aside>
      {empty ? <main className="emptyState">
        <h1>{t('看懂 GitHub Actions 的耗时与浪费', 'Understand GitHub Actions cost and speed')}</h1>
        <p className="emptyLead">{t('拖入 .yml 工作流或直接粘贴代码，离线生成并行依赖图、最慢关键路径、计费倍率分析和可审阅修复补丁。', 'Drop a .yml workflow or paste YAML to get a parallel DAG, slowest critical path, billing multipliers, and reviewable patches — 100% offline.')}</p>
        <div className="emptyDrop">
          <button className="primary" onClick={() => picker.current?.click()}><UploadCloud />{t('选择 .yml 文件', 'Choose .yml file')}</button>
          <button className="outline" onClick={() => show('paste')}><ClipboardPaste />{t('粘贴 YAML', 'Paste YAML')}</button>
          <button className="outline" onClick={() => folder.current?.click()}><FolderOpen />{t('导入文件夹', 'Import folder')}</button>
        </div>
        <h2>{t('或者先点开一份示例体验', 'Or explore a sample workflow')}</h2>
        <div className="sampleCards">
          {demos.map((d, i) => {
            const info = demoMeta[d.file]
            return <button key={d.file} className="sampleCard" onClick={() => replace(demos, i)}>
              <div className="sampleCardHead"><code>{d.file}</code><span>{zh ? info.tagZh : info.tagEn}</span></div>
              <p>{zh ? info.zh : info.en}</p>
            </button>
          })}
        </div>
      </main> : <main key={index + '-' + w!.file + '-' + inputs.length}>
        <div className="heading"><h1>{w!.name}</h1>{demo && <span className="sample">{t('示例', 'Demo')}</span>}
          {!invalid && <CopySummary key={lang + JSON.stringify(rates)} w={w!} rates={rates} lang={lang} calls={calls} />}
        </div>
        <div className="metadata"><FileCode2 />{w!.file.includes('/') ? w!.file : '.github/workflows/' + w!.file}<span className="divider" /><GitBranch />{w!.triggers.join('  ·  ') || '—'}</div>
        {meta && <p className="introHint">{t(`示例说明：${meta.zh}`, `Sample note: ${meta.en}`)}</p>}
        <Relations calls={calls} incoming={incoming} zh={zh} jump={jump} />
        {w!.diagnostics.map((d, i) => <div key={i} className="notice">
          <p>L{d.line} · {d.code} · {diagnosticText(d, zh)}</p>
          <small className="hintLine">{diagnosticHint(d, zh)}</small>
        </div>)}
        {w!.complex && <p className="notice">{t('包含锚点、别名或合并键。引用位置和继承字段可能不完整，补丁已停用。', 'Anchors, aliases or merge keys found. Source locations and inherited fields may be incomplete. Patching disabled.')}</p>}
        {partial && <p className="notice">{t('部分估算。未知运行器不计成本，动态矩阵不计次数。', 'Partial estimates. Unknown runners excluded from cost, dynamic matrices from counts.')}</p>}
        {!invalid && costs && stats && <>
          <div className="metrics">
            <button onClick={() => show('runs')}><span><Boxes />{t('展开后任务', 'Expanded jobs')}</span><strong>{stats.count}{stats.dynamic ? '+?' : ''}</strong><small>{w!.jobs.length} {t('个任务定义', 'definitions')}</small></button>
            <button onClick={() => show('path')}><span><Timer />{t('关键路径', 'Critical path')}</span><strong>{w!.path.length ? fmt(stats.duration) : '—'} <em>{min}</em></strong><small>{w!.waves.length} {t('个波次', 'waves')}</small></button>
            <button onClick={() => show('estimate')}><span><Activity />{t('加权用量', 'Weighted usage')}</span><strong>{fmt(stats.weighted)} <em>{min}</em></strong><small>{t('每次触发 · 模拟', 'per trigger · model')}</small></button>
            <button onClick={() => show('estimate')}><span><ArrowDownRight />{t('转用 Linux 可省', 'Linux scenario')}</span><strong>{fmt(stats.delta)} <em>{min}</em></strong><small>{t('假设耗时相同', 'same duration')}</small></button>
          </div>
          <Graph w={w!} zh={zh} rates={rates} issues={issues} open={open} calls={calls} jump={jump} />
          <CostChart costs={costs} rates={rates} zh={zh} fmt={fmt} />
          <Panels w={w!} issues={issues} lang={lang} tab={panelTab} setTab={setPanelTab} open={f => open(w!.jobs.find(j => j.id === f.job), f)} />
          <footer><CloudOff />{assumptions} {note}</footer>
        </>}
        {invalid && <>
          <div className="invalidActions">
            <button className="primary" onClick={() => { write(w!.source); show('paste') }}><ClipboardPaste />{t('在粘贴框中修改', 'Edit in paste box')}</button>
            <button className="outline" onClick={() => picker.current?.click()}><UploadCloud />{t('重新选择文件', 'Choose another file')}</button>
          </div>
          <Source w={w!} line={w!.diagnostics.at(-1)?.line} />
        </>}
      </main>}
    </div>
    {dialog === 'overview' && !empty && <Modal {...modalProps} wide title={overviewTitle}>
      <Overview rows={workspaceOverview(data, rates, links)} selected={index} jump={jump} zh={zh} fmt={fmt} />
    </Modal>}
    {dialog === 'job' && w && <Modal {...modalProps} wide title={inspect.job?.id || w.file}>
      <Inspector key={`${index}-${inspect.job?.id ?? w.file}-${inspect.focus?.line ?? ''}`} {...inspect} w={w} lang={lang} issues={issues} rates={rates}
        call={calls.find(c => c.job === inspect.job?.id)} jump={jump}
        openPatch={() => { close(); setPanelTab(1) }} />
    </Modal>}
    {dialog === 'paste' && <Modal {...modalProps} wide title={t('粘贴 YAML', 'Paste YAML')}>
      <p className="muted pasteTip">{t('支持直接粘贴完整 .yml 内容，实时检查语法与行号；按 Ctrl/Cmd + Enter 可立即分析。', 'Paste workflow YAML for live syntax & line checks. Press Ctrl/Cmd + Enter to analyze.')}</p>
      <textarea autoFocus value={draft} spellCheck={false} placeholder="name: CI"
        onKeyDown={e => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); submitPaste() } }}
        onChange={e => write(e.target.value)} />
      {draftCheck && <div className={draftCheck.diagnostics.some(d => d.code === 'yaml') ? 'yamlHint bad' : 'yamlHint ok'} role="status">
        {draftCheck.diagnostics.some(d => d.code === 'yaml')
          ? <><b>{t(`第 ${draftCheck.diagnostics[0].line} 行有误：`, `Issue on line ${draftCheck.diagnostics[0].line}: `)}</b>{diagnosticHint(draftCheck.diagnostics[0], zh)}</>
          : <><CheckCircle2 />{t(`语法正常 · 识别到 ${draftCheck.jobs.length} 个任务、${draftCheck.triggers.length} 个触发器`, `Valid YAML · ${draftCheck.jobs.length} job(s), ${draftCheck.triggers.length} trigger(s)`)}</>}
      </div>}
      <div className="options">
        <button className="primary" disabled={!draft.trim()} onClick={submitPaste}>{t('分析工作流', 'Analyze workflow')}</button>
        <button type="button" className="outline" onClick={() => write(starterWorkflow)}>{t('填入最简模板', 'Insert starter template')}</button>
        {draft && <button type="button" className="outline" onClick={() => write('')}>{t('清空', 'Clear')}</button>}
      </div>
    </Modal>}
    {dialog === 'rates' && <Modal {...modalProps} title={t('估算设置', 'Estimates')}>
      <p>{assumptions}</p><p>{note}</p>
      <form onSubmit={e => {
        e.preventDefault()
        const values = new FormData(e.currentTarget)
        setRates({ ...rates, ...Object.fromEntries([...values].map(([k, v]) => [k, Number(v)])) }); close()
      }}>
        {(['minutes', 'linux', 'windows', 'mac'] as const).map((k, i) => <label key={k}>{[t('单次任务耗时 (分钟)', 'Minutes per job'), 'Linux ×', 'Windows ×', 'macOS ×'][i]}
          <input required name={k} type="number" min="0.01" step=".01" max="10000" defaultValue={rates[k]} /></label>)}
        <div className="options"><button className="primary">{t('应用', 'Apply')}</button>
          <button type="button" className="outline" onClick={() => { setRates(defaults); close() }}>{t('恢复默认', 'Reset')}</button></div>
      </form>
    </Modal>}
    {dialog === 'export' && !empty && <Modal {...modalProps} title={t('导出报告', 'Export report')}>
      <p>{t('HTML 为独立离线网页，适合发给团队审阅；JSON 为结构化数据，方便脚本汇总。导出前请检查敏感信息。', 'HTML is a standalone offline report for sharing; JSON is structured data for scripts. Review before sharing.')}</p>
      <div className="options">{(['html', 'json'] as const).map(format => <button key={format} className="outline" onClick={() => {
        download('gha-lens.' + format, report(data.map(d => d.w), rates, lang, format), format === 'html' ? 'text/html' : 'application/json')
      }}>{format === 'html' ? <FileText /> : <FileJson />}{format.toUpperCase()}</button>)}</div>
    </Modal>}
    {(dialog === 'path' || dialog === 'estimate' || dialog === 'runs') && w && costs && stats && <Modal {...modalProps} title={
      dialog === 'path' ? t('最慢关键路径说明', 'Critical path explained')
        : dialog === 'runs' ? t('矩阵展开与运行次数', 'Matrix fan-out explained')
          : `${w.name} · ${t('计费估算', 'Cost estimate')}`
    }>
      {dialog === 'path' && <p className="modalCallout">{t('关键路径是从开始到结束最长的依赖链。哪怕其他并行任务早早跑完，整个工作流也必须等这条链全部完成。', 'The critical path is the longest dependency chain from start to finish. Even if parallel jobs finish earlier, the workflow waits on this chain.')}</p>}
      {dialog === 'estimate' && <p className="modalCallout warn">{t(`GitHub 托管运行器按系统乘倍率计费：Linux ${rates.linux}×、Windows ${rates.windows}×、macOS ${rates.mac}×。同一任务跑在 macOS 上消耗的额度是 Linux 的 ${fmt(rates.mac / rates.linux)} 倍。`, `Hosted runners multiply billable time by OS: Linux ${rates.linux}×, Windows ${rates.windows}×, macOS ${rates.mac}×. A macOS run costs ${fmt(rates.mac / rates.linux)}× as much as Linux.`)}</p>}
      {dialog === 'runs' && <p className="modalCallout">{t('每个 strategy.matrix 组合都会启动一次独立运行器。注意 max-parallel 只限制同时运行数，不会减少总运行次数和计费。', 'Each strategy.matrix row spawns its own runner execution. max-parallel only caps concurrency — it does not reduce total runs or cost.')}</p>}
      <p>{assumptions}</p>
      <h3><Layers3 /> {t('并行波次', 'Parallel waves')}</h3>
      <ol>{w.waves.map((wave, i) => <li key={i}>{wave.join(' · ')}</li>)}</ol>
      <p>{t('关键路径', 'Critical path')} · {w.path.join(' → ') || '—'}</p>
      <h3>{t('加权分钟', 'Weighted minutes')} · {fmt(stats.weighted)}</h3>
      {costs.jobs.map(j => <p key={j.id}>{j.id} · {j.dynamic ? '?' : j.count} × {rates.minutes} min → {j.runners.length ? fmt(j.weighted) + (j.unknown ? ' + ?' : '') : '?'}</p>)}
      <p>{t('若较高权重任务均能等时转到 Linux，最多可减少', 'If all higher-weight jobs can run on Linux in the same time, potential reduction')} {fmt(stats.delta)} {min}.</p>
      <p>{note}</p>
    </Modal>}
  </div>
}
