import { audit, title, detail, type Lang } from './auditor'
import { costBreakdown, estimate, roundNum, type Rates } from './costs'
import { needsMessage, type Diagnostic, type Workflow } from './workflow'
import { workspaceLinks, type WorkflowCall } from './workspace'

const escape = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
export const diagnosticText = (d: Diagnostic, zh: boolean) => d.missing ? needsMessage(d.missing, zh) : d.message

export function diagnosticHint(d: Diagnostic, zh: boolean): string {
  const m = d.message.toLowerCase()
  if (d.code === 'cycle') return zh ? '检查这些任务的 needs 是否互相依赖，移除其中一条环边即可恢复并行分层。' : 'Break the mutual needs dependency to restore a valid DAG.'
  if (d.code === 'needs') return zh ? '核对任务 ID 拼写（区分大小写），或补上被引用的任务定义。' : 'Check exact job ID spelling (case-sensitive) or define the missing job.'
  if (d.code === 'matrix') return zh ? '动态矩阵（如 fromJSON）无法静态展开，其余任务的分析不受影响。' : 'Dynamic matrices (like fromJSON) cannot be expanded statically; other jobs still work.'
  if (d.code === 'limit') return zh ? 'GitHub Actions 单个矩阵最多允许 256 个组合，建议精简维度或使用 exclude。' : 'GitHub Actions caps a single matrix at 256 jobs. Prune axes or add excludes.'
  if (m.includes('expected jobs mapping')) return zh ? '工作流必须包含非空的 jobs: 字段，且每个任务缩进在 jobs: 下方。' : 'A workflow needs a non-empty top-level jobs: mapping.'
  if (m.includes('tab')) return zh ? 'YAML 缩进只能用空格（建议 2 空格），请把 Tab 替换为空格。' : 'YAML indentation must use spaces, not tabs (use 2 spaces).'
  if (m.includes('indent') || m.includes('nested mapping') || m.includes('unexpected') || m.includes('end of the stream')) {
    return zh ? '常见原因：缩进对齐错误、冒号后少了空格，或包含特殊字符的值未加引号。' : 'Check 2-space indentation, space after colons, or quote values with special characters.'
  }
  if (m.includes('implicit keys') || m.includes('unique') || m.includes('already exists') || m.includes('duplicate')) {
    return zh ? '同一层级出现了重复的键名（例如重复的任务或步骤属性），请合并或改名。' : 'Duplicate key found at the same mapping level. Rename or merge it.'
  }
  if (m.includes('tag')) return zh ? '离线安全解析不支持自定义 YAML 标签（如 !tag），请移除后重试。' : 'Custom YAML tags (e.g. !tag) are blocked for safe offline parsing.'
  if (m.includes('exceeds 512')) return zh ? '单个文件不能超过 512 KiB。' : 'Each file must be 512 KiB or smaller.'
  return zh ? `请检查第 ${d.line} 行附近的 YAML 语法和字段结构。` : `Check YAML syntax and structure near line ${d.line}.`
}

// Workflow names, files and invalid references may contain arbitrary Markdown.
const markdownText = (s: string) => escape(s.replace(/\s+/g, ' ').trim())
  .replace(/[\\`*_{}[\]()|~!#]/g, '\\$&').replaceAll('@', '&#64;')
const jobCode = (id: string) => '`' + id + '`' // job IDs are restricted by parseWorkflow

export function callStatus(c: WorkflowCall, zh: boolean) {
  const labels = {
    resolved: zh ? '已关联' : 'Linked',
    missing: zh ? '未加载' : 'Not loaded',
    ambiguous: zh ? '同名文件' : 'Ambiguous filename',
    invalid: zh ? '目标 YAML 无效' : 'Invalid target YAML',
    missingTrigger: zh ? '缺少 workflow_call' : 'Missing workflow_call',
    external: zh ? '外部引用' : 'External'
  }
  return labels[c.status] + (c.cycle ? (zh ? ' · 循环调用' : ' · Call cycle') : '')
}

export function markdownSummary(w: Workflow, rates: Rates, lang: Lang, calls = workspaceLinks([w]).calls) {
  const zh = lang === 'zh'
  const t = (cn: string, en: string) => zh ? cn : en
  const { jobs, totals } = costBreakdown(w, rates)
  const rows = new Map(jobs.map(j => [j.id, j]))
  const findings = audit(w).filter(f => f.severity !== 'LOW')
  const high = findings.filter(f => f.severity === 'HIGH').length
  const fmt = (n: number) => String(roundNum(n))
  const lines = [`### gha-lens · ${t('PR 审计', 'PR audit')} · ${markdownText(w.name)}`, '']
  if (!w.jobs.length) return lines.concat(t('YAML 无法解析，未完成审计。', 'Invalid YAML. Audit unavailable.')).join('\n')
  lines.push(
    `${markdownText(w.file)} · **HIGH ${high}** · **MED ${findings.length - high}**`, '',
    `| ${t('波次', 'Wave')} | ${t('并行任务', 'Parallel jobs')} | ${t('加权分钟', 'Weighted min')} | ${t('转用 Linux 可省（分钟）', 'Linux savings (min)')} |`,
    '| --- | --- | ---: | ---: |'
  )
  if (w.path.length) {
    w.waves.forEach((wave, i) => {
      const costs = wave.map(id => rows.get(id)!)
      const priced = costs.some(j => j.runners.length)
      const sum = (key: 'weighted' | 'delta') => priced ? fmt(costs.reduce((n, j) => n + j[key], 0)) : '—'
      lines.push(`| ${i + 1} | ${wave.map(jobCode).join(', ')} | ${sum('weighted')} | ${sum('delta')} |`)
    })
  }
  const total = (n: number) => totals.count > totals.unknown ? fmt(n) : '—'
  lines.push(`| **${t('合计', 'Total')}** | ${totals.count}${totals.dynamic ? '+?' : ''} ${t('次运行', 'runs')} | **${total(totals.weighted)}** | **${total(totals.delta)}** |`, '',
    t('每次触发的静态估算，假设所有条件成立且转用 Linux 后耗时不变。', 'Per-trigger estimate assuming all conditions pass and Linux takes the same time.'),
    `${rates.minutes} ${t('分钟/次', 'min/run')} · Linux ${rates.linux}× · Windows ${rates.windows}× · macOS ${rates.mac}×`)
  if (totals.dynamic || totals.unknown) lines.push('', t('部分估算。未知运行器和动态矩阵不计入加权分钟。', 'Partial estimate. Unknown runners and dynamic matrices excluded from weighted minutes.'))
  if (!w.path.length) lines.push('', t('依赖图无效，已省略波次。', 'Invalid DAG. Waves omitted.'))
  if (calls.length) {
    lines.push('', t('**可复用工作流调用**', '**Reusable workflow calls**'), '')
    for (const c of calls) lines.push(`- ${jobCode(c.job)} → ${markdownText(c.uses)} · ${callStatus(c, zh)}`)
  }
  if (w.diagnostics.length) {
    lines.push('')
    for (const d of w.diagnostics) lines.push(`- L${d.line} · ${d.code} · ${markdownText(diagnosticText(d, zh))}`)
  }
  if (findings.length) {
    lines.push('', t('| 级别 | 任务 | 行号 | 发现 |', '| Level | Job | Line | Finding |'), '| --- | --- | ---: | --- |')
    for (const f of findings) lines.push(`| ${f.severity} | ${f.job ? jobCode(f.job) : '—'} | L${f.line} | ${title(f.rule, lang)} |`)
  } else lines.push('', t('未发现 HIGH / MED 问题。', 'No HIGH or MED findings.'))
  return lines.join('\n')
}

export function report(workflows: Workflow[], rates: Rates, lang: Lang, format: 'json' | 'html') {
  const zh = lang === 'zh'
  const note = zh ? '每次触发的静态模拟，非账单。计入所有条件任务，未知运行器不计费，动态矩阵不计入总数。'
    : 'Static simulation per trigger, not an invoice. Conditions assumed true. Unknown runners excluded from cost and dynamic matrices from counts.'
  const links = workspaceLinks(workflows)
  const data = workflows.map((w, index) => ({
    file: w.file, name: w.name, triggers: w.triggers, estimate: estimate(w, rates), waves: w.waves, path: w.path,
    calls: links.calls.filter(c => c.callerIndex === index),
    diagnostics: w.diagnostics, jobs: w.jobs.map(j => ({ id: j.id, needs: j.needs, count: j.runs.length, dynamic: j.dynamic })),
    findings: audit(w).map(f => ({ ...f, title: title(f.rule, lang), detail: detail(f.rule, lang) }))
  }))
  if (format === 'json') return JSON.stringify({ note, rates, workflows: data, cycles: links.cycles }, null, 2)
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>gha-lens</title><style>body{font:15px/1.6 system-ui;color:#202745;background:#f6f7fb;max-width:960px;padding:4%;margin:auto;overflow-wrap:anywhere}section{background:white;border:1px solid #dde1ef;padding:24px;margin-top:20px;border-radius:16px}h1,h3{color:#5045ce}li{margin:10px auto}.HIGH{color:#c12048}.MED{color:#a55500}</style>
<h1>gha-lens · ${zh ? '审计报告' : 'Audit report'}</h1>${note}<p>${rates.minutes} min · Linux ×${rates.linux} · Windows ×${rates.windows} · macOS ×${rates.mac}</p>
${data.map(w => `<section><h2>${escape(w.name)} · ${escape(w.file)}</h2>
${w.diagnostics.map(d => `<p class="HIGH">L${d.line} ${escape(d.code + ' ' + diagnosticText(d, zh))}</p>`).join('')}
<p>${escape(w.triggers.join(', '))} · ${w.estimate.count}${w.estimate.dynamic ? '+?' : ''} ${zh ? '次运行' : 'runs'} · ${roundNum(w.estimate.weighted)} ${zh ? '加权分钟' : 'weighted min'} · ${w.estimate.unknown} ${zh ? '未知运行器' : 'unknown runners'}</p>
${zh ? '关键路径' : 'Critical path'} · ${escape(w.path.join(' → ') || '—')}
<ol>${w.waves.map(row => `<li>${escape(row.join(', '))}</li>`).join('')}</ol>
${w.calls.length ? `<h3>${zh ? '可复用工作流调用' : 'Reusable workflow calls'}</h3><ul>${w.calls.map(c => `<li><code>${escape(c.job)}</code> → ${escape(c.uses)} · ${callStatus(c, zh)}</li>`).join('')}</ul>` : ''}
<h3>${w.findings.length} ${zh ? '条发现' : 'findings'}</h3><ul>${w.findings.map(f => `<li><b class="${f.severity}">${f.severity}</b> · L${f.line} ${escape(f.job || '')} <strong>${f.title}</strong><br>${f.detail}</li>`).join('')}</ul></section>`).join('')}</html>`
}
