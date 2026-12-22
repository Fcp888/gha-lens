import {audit, title, detail, type Lang} from './auditor'
import {estimate, type Workflow, type Rates} from './workflow'

const escape = (s: string) => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export function report(workflows:Workflow[],rates:Rates,lang:Lang,format:'json'|'html') {
  const zh = lang==='zh'
  const note = zh ? '每次触发的静态模拟，非账单。计入所有条件任务，未知运行器不计费，动态矩阵不计入总数。'
    : 'Static simulation per trigger, not an invoice. Conditions assumed true. Unknown runners excluded from cost and dynamic matrices from counts.'
  const data = workflows.map(w=>({
    file:w.file,name:w.name,triggers:w.triggers,estimate:estimate(w,rates),waves:w.waves,path:w.path,
    diagnostics:w.diagnostics,jobs:w.jobs.map(j=>({id:j.id,needs:j.needs,count:j.runs.length,dynamic:j.dynamic})),
    findings:audit(w).map(f=>({...f,title:title(f.rule,lang),detail:detail(f.rule,lang)}))
  }))
  if (format==='json') return JSON.stringify({note,rates,workflows:data},null,2)
  return `<!doctype html><html lang="${lang}"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>gha-lens</title><style>body{font:15px/1.6 system-ui;color:#202745;background:#f6f7fb;max-width:960px;padding:4%;margin:auto;overflow-wrap:anywhere}section{background:white;border:1px solid #dde1ef;padding:24px;margin-top:20px;border-radius:16px}h1,h3{color:#5045ce}li{margin:10px auto}.HIGH{color:#c12048}.MED{color:#a55500}</style>
<h1>gha-lens · ${zh?'审计报告':'Audit report'}</h1>${note}<p>${rates.minutes} min · Linux ×${rates.linux} · Windows ×${rates.windows} · macOS ×${rates.mac}</p>
${data.map(w=>`<section><h2>${escape(w.name)} · ${escape(w.file)}</h2>
${w.diagnostics.map(d=>`<p class="HIGH">L${d.line} ${escape(d.code+' '+d.message)}</p>`).join('')}
<p>${escape(w.triggers.join(', '))} · ${w.estimate.count}${w.estimate.dynamic?'+?':''} ${zh?'次运行':'runs'} · ${w.estimate.weighted} ${zh?'加权分钟':'weighted min'} · ${w.estimate.unknown} ${zh?'未知运行器':'unknown runners'}</p>
${zh?'关键路径':'Critical path'} · ${escape(w.path.join(' → ') || '—')}
<ol>${w.waves.map(row=>`<li>${escape(row.join(', '))}</li>`).join('')}</ol>
<h3>${w.findings.length} ${zh?'条发现':'findings'}</h3><ul>${w.findings.map(f=>`<li><b class="${f.severity}">${f.severity}</b> · L${f.line} ${escape(f.job||'')} <strong>${f.title}</strong><br>${f.detail}</li>`).join('')}</ul></section>`).join('')}</html>`
}
