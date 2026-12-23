import { isMap, LineCounter, parseDocument, visit } from 'yaml'
import {loadedName,safePath} from './input'

export type Obj = Record<string, unknown>
export const object = (x: unknown): x is Obj => !!x && typeof x === 'object' && !Array.isArray(x)
export const map = (x: unknown): Obj => object(x) ? x : {}
export const list = (x: unknown): unknown[] => x == null ? [] : Array.isArray(x) ? x : [x]
export const str = (x: unknown) => typeof x === 'string' ? x : ''
export type Platform = 'linux' | 'windows' | 'mac'
export type Run = { values: Obj; label: string; platform?: Platform }
export type Step = { raw: Obj; line: number; uses: string; run: string }
export type Job = {
  id: string; line: number; end: number; raw: Obj; needs: string[]; steps: Step[]
  runs: Run[]; dynamic: boolean; matrix: boolean; wave: number; slots: number
}
type MissingNeed = { job:string; id:string; suggestion?:string }
export type Diagnostic = { code: string; line: number; message: string; missing?:MissingNeed }
export type Workflow = {
  file: string; source: string; name: string; root: Obj; triggers: string[]
  jobs: Job[]; diagnostics: Diagnostic[]; path: string[]; waves: string[][]
  line: (...keys: (string | number)[]) => number; complex: boolean
}

const signature = (v: unknown): string => JSON.stringify(v, (_, value) =>
  object(value) ? Object.fromEntries(Object.keys(value).sort().map(k=>[k,value[k]])) : value)
const equal = (a: unknown,b: unknown) => signature(a) === signature(b)
export const fingerprint = signature

// Limit intermediate work independently of GitHub's 256-job final limit.
export function expandMatrix(input: unknown): Obj[] {
  if (input === undefined) return [{}]
  if (!object(input)) throw Error('Dynamic or invalid matrix')
  const axes = Object.keys(input).filter(k => !['include','exclude'].includes(k))
  const extras = (key: string): Obj[] => {
    const entries = input[key] === undefined ? [] : input[key]
    if (!Array.isArray(entries) || !entries.every(object)) throw Error('Dynamic or invalid '+key)
    return entries
  }
  const includes = extras('include'), excludes = extras('exclude')
  let rows: Obj[] = axes.length ? [{}] : []
  const limit = () => { throw Error('Matrix exceeds local analysis budget') }
  if (axes.length > 64 || includes.length > 1024) limit()
  for (const key of axes) {
    const values = input[key]
    if (!Array.isArray(values) || !values.length) throw Error('Dynamic or invalid axis: '+key)
    if (rows.length * values.length > 4096) limit()
    rows = rows.flatMap(row => values.map(v => ({ ...row, [key]: v })))
  }
  if (rows.length * JSON.stringify(input).length > 4_000_000) limit()
  rows = rows.filter(row => !excludes.some(rule =>
    Object.keys(rule).every(k => Object.hasOwn(row,k) && equal(row[k], rule[k]))))
  // Only original axis keys constrain merges. Standalone additions never become merge targets.
  const extra: Obj[] = []
  for (const item of includes) {
    let matched = false
    rows = rows.map(row => {
      if (axes.some(k => Object.hasOwn(item,k) && !equal(row[k],item[k]))) return row
      matched = true
      return { ...row, ...item }
    })
    if (!matched) extra.push(item)
  }
  if (!rows.length && !extra.length) throw Error('No matrix combinations')
  return rows.concat(extra)
}

function runner(raw: unknown, values: Obj): Run {
  const labels = list(object(raw) ? raw.labels : raw).map(x =>
    str(x).replace(/\$\{\{\s*matrix\.([\w.-]+)\s*\}\}/g, (expr, key:string) => {
      const v = key.split('.').reduce<unknown>((a,k) => Object.hasOwn(map(a),k) ? map(a)[k] : undefined,values)
      return ['string','number'].includes(typeof v) ? String(v) : expr
    }))
  const label = labels.join(', ')
  const platform = labels.length !== 1 || object(raw) || label.includes('${{') ? undefined
    : /^ubuntu-(?:latest|\d+\.\d+)(?:-arm)?$/i.test(label) ? 'linux'
    : /^windows-(?:latest|\d+(?:-arm)?)$/i.test(label) ? 'windows'
    : /^macos-(latest|\d+)(-intel)?$/i.test(label) ? 'mac' : undefined
  return { values,label,platform }
}

// One row of the Levenshtein matrix, reused for each character of the candidate.
function editDistance(id:string, candidate:string) {
  const row=Array.from({length:id.length+1},(_,i)=>i)
  for (let i=1;i<=candidate.length;i++) {
    let diagonal=row[0]
    row[0]=i
    for (let k=1;k<=id.length;k++) {
      const above=row[k]
      row[k]=Math.min(above+1,row[k-1]+1,diagonal+Number(id[k-1]!==candidate[i-1]))
      diagonal=above
    }
  }
  return row[id.length]
}

export function needsMessage({job,id,suggestion}:MissingNeed,zh:boolean) {
  if (!id) return zh ? `${job} 的 needs 需要非空任务 ID。` : `${job} needs a non-empty job ID.`
  return zh ? `${job} 引用了不存在的任务「${id}」。`+(suggestion?`是否指「${suggestion}」？`:'')
    : `${job} references unknown job "${id}".`+(suggestion?` Did you mean "${suggestion}"?`:'')
}

function validateNeeds(w:Workflow,byId:Map<string,Job>) {
  // Keep diagnostics even if adversarial input exhausts the suggestion budget.
  let budget=4_000_000
  function closest(id:string,job:string) {
    if (!id) return
    let best=Infinity, suggestion:string|undefined
    for (const candidate of byId.keys()) {
      if (candidate===job || Math.abs(id.length-candidate.length)>=best) continue
      budget-=id.length*candidate.length
      if (budget<0) return
      const distance=editDistance(id,candidate)
      if (distance<best) { best=distance; suggestion=candidate }
      if (best===1) break
    }
    return suggestion
  }
  for (const j of w.jobs) {
    const refs=list(j.raw.needs).map(str)
    for (const id of j.needs) {
      if (byId.has(id)) continue
      const missing={job:j.id,id,suggestion:closest(id,j.id)}
      const line=Array.isArray(j.raw.needs) ? w.line('jobs',j.id,'needs',refs.indexOf(id)) : w.line('jobs',j.id,'needs')
      w.diagnostics.push({code:'needs',line,missing,message:needsMessage(missing,false)})
    }
  }
}

function layout(w: Workflow) {
  const byId = new Map(w.jobs.map(j=>[j.id,j]))
  const remaining = new Set(w.jobs)
  const distance = new Map<string,number>()
  const paths = new Map<string,string[]>()
  let longest = 0
  validateNeeds(w,byId)
  while (remaining.size) {
    const ready = [...remaining].filter(j=>j.needs.every(d=>!remaining.has(byId.get(d)!)))
    if (!ready.length) {
      // A blocked descendant isn't necessarily a cycle member. Trace to an actual loop.
      let node = [...remaining][0]
      const trace: string[] = []
      while (!trace.includes(node.id)) {
        trace.push(node.id)
        node = node.needs.map(d=>byId.get(d)!).find(j=>remaining.has(j))!
      }
      w.diagnostics.push({code:'cycle',line:node.line,message:trace.slice(trace.indexOf(node.id)).concat(node.id).join(' ← ')})
      for (const j of remaining) j.wave = w.waves.length
      w.path = []
      return
    }
    for (const j of ready) {
      remaining.delete(j)
      j.wave = w.waves.length
      let best = 0, prefix: string[] = []
      for (const dep of j.needs) {
        const d = distance.get(dep) ?? 0
        if (d > best) { best = d; prefix = paths.get(dep)! }
      }
      const time = best + j.slots
      distance.set(j.id,time)
      paths.set(j.id,[...prefix,j.id])
      if (time > longest) { longest = time; w.path = paths.get(j.id)! }
    }
    w.waves.push(ready.map(j=>j.id))
  }
  if (w.diagnostics.some(d=>d.code==='needs')) w.path = []
}

export function parseWorkflow(source:string, file='workflow.yml'): Workflow {
  const w: Workflow = { source,file,name:file,root:{},jobs:[],triggers:[],diagnostics:[],
    waves:[],path:[],complex:false,line:()=>1 }
  let at = 1
  try {
    if (source.length > 524288) throw Error('File exceeds 512 KiB')
    const counter = new LineCounter()
    const doc = parseDocument(source,{lineCounter:counter,prettyErrors:false})
    const pos = (n:number) => counter.linePos(n).line
    const issue = [...doc.errors,...doc.warnings][0]
    if (issue) { at = pos(issue.pos[0]); throw issue }
    visit(doc, {
      Alias(){ w.complex = true },
      Node(_,n,path) {
        if (path.length > 100) throw Error('YAML too deep')
        if ('anchor' in n && n.anchor) w.complex = true
      },
      Pair(_,p){ if (String(p.key) === '<<') w.complex = true }
    })
    const root: unknown = doc.toJS({maxAliasCount:50})
    if (w.complex) {
      // Reject recursive aliases before inspecting a step, runner or matrix value.
      let remaining = 100_000
      JSON.stringify(root, (_,value)=>{
        if (--remaining < 0) throw Error('Alias expansion too large')
        return value
      })
    }
    if (!object(root) || !object(root.jobs) || !Object.keys(root.jobs).length) throw Error('Expected jobs mapping')
    w.root = root
    w.name = str(root.name) || file
    w.triggers = object(root.on) ? Object.keys(root.on) : list(root.on).map(str)
    w.line = (...path) => {
      const key = path.pop()
      const parent = doc.getIn(path,true)
      if (isMap(parent)) {
        const pair = parent.items.find(p=>String(p.key)===String(key))
        if (pair?.key && typeof pair.key==='object' && 'range' in pair.key)
          return pos((pair.key as {range:number[]}).range[0])
      }
      const node = doc.getIn([...path,key],true) as {range?:number[]}
      return node?.range ? pos(node.range[0]) : 1
    }
    if (Object.keys(root.jobs).length > 256) throw Error('Too many job definitions')
    let budget = 8192, edges = 0
    for (const [id,raw] of Object.entries(root.jobs)) {
      at = w.line('jobs',id)
      if (!object(raw) || !/^[a-zA-Z_][\w-]*$/.test(id)) throw Error('Invalid job: '+id)
      if (raw.steps !== undefined && !Array.isArray(raw.steps)) throw Error('Invalid steps: '+id)
      const steps = list(raw.steps).map((s,i)=>{
        if (!object(s)) throw Error('Invalid step: '+id)
        return {raw:s,line:w.line('jobs',id,'steps',i),uses:str(s.uses),run:str(s.run)}
      })
      const strategy = map(raw.strategy)
      let rows: Obj[] = []
      try { rows = expandMatrix(strategy.matrix) }
      catch(e) { w.diagnostics.push({code:'matrix',line:w.line('jobs',id,'strategy'),message:(e as Error).message}) }
      if (rows.length>256) w.diagnostics.push({code:'limit',line:at,message:`${rows.length} > 256`})
      const needs = [...new Set(list(raw.needs).map(str))]
      edges += needs.length
      budget -= steps.length+rows.length
      if (budget<0 || edges>2048 || rows.length*JSON.stringify(raw['runs-on']??'').length>2_000_000)
        throw Error('Workflow exceeds local analysis budget')
      const runs = rows.map(v=>runner(raw['runs-on'],v))
      const cap = Number(strategy['max-parallel'])
      const node = doc.getIn(['jobs',id],true) as {range:number[]}
      w.jobs.push({id,raw,steps,needs,runs,line:at,end:pos(Math.max(0,node.range[1]-1)),
        matrix:strategy.matrix!==undefined,dynamic:!rows.length,wave:0,
        slots:Number.isInteger(cap) && cap>0 ? Math.max(1,Math.ceil(rows.length/cap)) : 1})
    }
    layout(w)
  } catch(e) {
    w.jobs = []
    w.diagnostics.push({code:'yaml',line:at,message:(e as Error).message})
  }
  return w
}

export const defaults = { minutes:5, linux:1, windows:2, mac:10 }
export type Rates = typeof defaults
export function costBreakdown(w:Workflow, rates:Rates=defaults) {
  const jobs=w.jobs.map(({id,runs,dynamic})=>{
    const counts={linux:0,windows:0,mac:0}
    let unknown=0, weighted=0, delta=0
    for (const run of runs) {
      if (run.platform) counts[run.platform]++
      else unknown++
    }
    const runners=(['linux','windows','mac'] as const).filter(p=>counts[p]).map(platform=>{
      const count=counts[platform], multiplier=rates[platform]
      const minutes=count*rates.minutes
      weighted+=minutes*multiplier
      delta+=minutes*Math.max(0,multiplier-rates.linux)
      return {platform,count,multiplier,weighted:minutes*multiplier}
    })
    return {id,count:runs.length,dynamic,unknown,weighted,delta,runners}
  }).sort((a,b)=>b.weighted-a.weighted)
  const duration = w.jobs.filter(j=>w.path.includes(j.id)).reduce((s,j)=>s+j.slots*rates.minutes,0)
  const totals={count:0,dynamic:false,weighted:0,delta:0,unknown:0,duration}
  for (const j of jobs) {
    totals.count+=j.count
    totals.dynamic ||= j.dynamic
    totals.weighted+=j.weighted
    totals.delta+=j.delta
    totals.unknown+=j.unknown
  }
  return {jobs,totals}
}

export const estimate = (w:Workflow,rates:Rates=defaults) => costBreakdown(w,rates).totals

export type WorkflowCall = {
  caller:string; callerIndex:number; job:string; uses:string; kind:'local'|'external'
  target:string; targetIndex?:number; cycle:boolean
  status:'resolved'|'missing'|'ambiguous'|'invalid'|'missingTrigger'|'external'
}

function reusableRef(uses:string) {
  if (!uses) return
  const path=safePath(uses)
  if (/^\.[\\/]/.test(uses)) {
    const target=/^\.github\/workflows\/([^/@]+\.ya?ml)$/.exec(path)?.[1]
    if (target) return {kind:'local' as const,target}
  } else if (/^[\w-]+\/[\w.-]+\/\.github\/workflows\/[^/@]+\.ya?ml@[^\s@]+$/.test(path)) {
    return {kind:'external' as const,target:uses}
  }
}

// One shortest return path per cyclic edge. Enumerating every simple cycle can be exponential.
function callCycles(calls:WorkflowCall[],workflows:Workflow[]) {
  const incoming=workflows.map(()=>new Set<number>())
  for (const c of calls) if (c.targetIndex!==undefined) incoming[c.targetIndex].add(c.callerIndex)
  const cycles=new Map<string,string[]>()
  workflows.forEach((_,start)=>{
    const next=new Map([[start,start]])
    const queue=[start]
    for (const node of queue) for (const parent of incoming[node]) {
      if (next.has(parent)) continue
      next.set(parent,node)
      queue.push(parent)
    }
    for (const c of calls) {
      if (c.callerIndex!==start || c.targetIndex===undefined || !next.has(c.targetIndex)) continue
      c.cycle=true
      const path=[start]
      for (let i=c.targetIndex;i!==start;i=next.get(i)!) path.push(i)
      const first=path.indexOf(Math.min(...path))
      const loop=path.slice(first).concat(path.slice(0,first),path[first])
      cycles.set(loop.join(','),loop.map(i=>workflows[i].file))
    }
  })
  return [...cycles.values()]
}

export function workspaceLinks(workflows:Workflow[]) {
  const files=new Map<string,number|null>()
  workflows.forEach(({file},i)=>{
    const name=loadedName(file)
    if (name) files.set(name,files.has(name)?null:i)
  })
  const calls:WorkflowCall[]=[]
  workflows.forEach((w,callerIndex)=>{
    for (const job of w.jobs) {
      const uses=str(job.raw.uses).trim()
      const ref=reusableRef(uses)
      if (!ref) continue
      const call:WorkflowCall={caller:w.file,callerIndex,job:job.id,uses,...ref,status:'external',cycle:false}
      if (ref.kind==='local') {
        const index=files.get(ref.target)
        if (index===undefined) call.status='missing'
        else if (index===null) call.status='ambiguous'
        else {
          call.targetIndex=index
          const target=workflows[index]
          call.status=!target.jobs.length?'invalid':target.triggers.includes('workflow_call')?'resolved':'missingTrigger'
        }
      }
      calls.push(call)
    }
  })
  const cycles=callCycles(calls,workflows)
  const missingLocal=calls.filter(c=>c.kind==='local' && c.targetIndex===undefined)
  const missingTrigger=calls.filter(c=>c.status==='missingTrigger')
  return {calls,missingLocal,missingTrigger,cycles}
}

type WorkspaceItem={w:Workflow;issues:readonly {severity:string}[]}
export function workspaceOverview(items:WorkspaceItem[],rates:Rates=defaults,links=workspaceLinks(items.map(item=>item.w))) {
  return items.map(({w,issues},index)=>{
    const totals=estimate(w,rates)
    const calls=links.calls.filter(c=>c.callerIndex===index)
    return {index,file:w.file,name:w.name,...totals,
      high:issues.filter(f=>f.severity==='HIGH').length,med:issues.filter(f=>f.severity==='MED').length,
      calls:calls.length,calledBy:links.calls.filter(c=>c.targetIndex===index).length,
      reusable:w.triggers.includes('workflow_call'),invalid:!w.jobs.length,
      warnings:calls.filter(c=>c.cycle || (c.kind==='local' && c.status!=='resolved')).length}
  }).sort((a,b)=>b.weighted-a.weighted || a.index-b.index)
}
