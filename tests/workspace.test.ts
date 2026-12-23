import {expect,it} from 'vitest'
import {demos} from '../src/demo'
import {audit} from '../src/lib/auditor'
import { defaults } from '../src/lib/costs'
import { importEntry } from '../src/lib/input'
import { markdownSummary, report } from '../src/lib/report'
import { parseWorkflow, type Workflow } from '../src/lib/workflow'
import { workspaceLinks, workspaceOverview } from '../src/lib/workspace'

function caller(file:string,...targets:string[]) {
  const jobs=Object.fromEntries(targets.map((target,i)=>['call'+i,{uses:'./.github/workflows/'+target}]))
  return parseWorkflow(JSON.stringify({on:'workflow_call',jobs}),file)
}
const item=(w:Workflow)=>({w,issues:audit(w)})
const child=parseWorkflow('on: [push, workflow_call]\njobs: {test: {runs-on: ubuntu-latest}}','shared.yaml')

it('links job-level local calls and records external refs without resolving them by filename',()=>{
  const w=parseWorkflow(`jobs:
  local: {uses: ./.github/workflows/shared.yaml}
  remote: {uses: org/repo/.github/workflows/shared.yaml@feature/test}
  action: {uses: actions/checkout@v4}
  step:
    steps: [{uses: ./.github/workflows/shared.yaml}]
  invalid: {uses: [bad]}`,'ci.yml')
  const links=workspaceLinks([child,w])
  expect(links.calls).toMatchObject([
    {caller:'ci.yml',job:'local',kind:'local',target:'shared.yaml',targetIndex:0,status:'resolved'},
    {job:'remote',kind:'external',uses:'org/repo/.github/workflows/shared.yaml@feature/test',status:'external'}
  ])
  expect(links.calls[1].targetIndex).toBeUndefined()
  expect(links.missingLocal).toEqual([])
  expect(links.missingTrigger).toEqual([])
})

it('normalizes separators and dot segments without confusing nested or duplicate files',()=>{
  const w=caller('ci.yml','./shared.yaml')
  const full={...child,file:'repo\\.github\\workflows\\shared.yaml'}
  expect(workspaceLinks([w,full]).calls[0].targetIndex).toBe(1)
  expect(workspaceLinks([w,full,child]).calls[0]).toMatchObject({status:'ambiguous'})
  const nested=importEntry({name:'shared.yaml'} as File,'workflows/nested/shared.yaml')
  expect(()=>importEntry(nested.blob,'../shared.yaml')).toThrow('Invalid file path')
  expect(importEntry(nested.blob,'project/.github/workflows/shared.yaml').file).toBe('shared.yaml')
  expect(workspaceLinks([w,{...child,file:nested.file}]).missingLocal).toHaveLength(1)
  expect(workspaceLinks([w,{...child,file:'../shared.yaml'}]).calls[0].targetIndex).toBeUndefined()
})

it.each(['../shared.yaml','sub/../shared.yaml','..\\shared.yaml','%2e%2e/shared.yaml',
  'sub/shared.yaml','shared.yaml@ref','shared.yaml.txt','${{ inputs.name }}.yml'])('rejects unsafe or non-workflow targets %s',target=>{
  expect(workspaceLinks([caller('ci.yml',target),child]).calls).toEqual([])
})

it('separates missing targets, parse failures and missing workflow_call without adding audit issues',()=>{
  const w=caller('ci.yml','gone.yml','broken.yml','push.yml','ok.yml')
  const before=audit(w)
  const links=workspaceLinks([w,parseWorkflow('jobs: [','broken.yml'),
    parseWorkflow('on: push\njobs: {a: {}}','push.yml'),
    parseWorkflow('on: {workflow_call: {}}\njobs: {a: {}}','ok.yml')])
  expect(links.calls.map(c=>c.status)).toEqual(['missing','invalid','missingTrigger','resolved'])
  expect(links.missingLocal.map(c=>c.job)).toEqual(['call0'])
  expect(links.missingTrigger.map(c=>c.job)).toEqual(['call2'])
  expect(audit(w)).toEqual(before)
  expect(w.diagnostics).toEqual([])
})

it('marks overlapping cycles, self calls and duplicate edges without marking unrelated callers',()=>{
  const links=workspaceLinks([
    caller('root.yml','a.yml'),caller('a.yml','b.yml','b.yml','c.yml'),
    caller('b.yml','c.yml'),caller('c.yml','a.yml','c.yml','shared.yaml'),child
  ])
  expect(links.cycles).toHaveLength(3)
  expect(links.cycles).toContainEqual(['a.yml','b.yml','c.yml','a.yml'])
  expect(links.cycles).toContainEqual(['a.yml','c.yml','a.yml'])
  expect(links.cycles).toContainEqual(['c.yml','c.yml'])
  expect(links.calls.filter(c=>!c.cycle).map(c=>c.job)).toEqual(['call0','call2'])
  expect(links.missingTrigger).toEqual([])
})

it('ranks all demos on per-trigger costs with original indices and independent audit counts',()=>{
  const items=demos.map(d=>item(parseWorkflow(d.source,d.file)))
  const rows=workspaceOverview(items,defaults)
  expect(items.map(i=>i.issues.length)).toEqual([12,0,1])
  expect(rows).toMatchObject([
    {file:'ci.yml',index:0,weighted:475,delta:410,high:1,med:6,calls:0},
    {file:'release.yml',index:2,weighted:75,delta:50,high:0,med:0,calls:2,warnings:2,reusable:true},
    {file:'pages.yml',index:1,weighted:10,delta:0,high:0,med:0}
  ])
  expect(items.map(i=>i.w.file)).toEqual(['ci.yml','pages.yml','release.yml'])
})

it('reranks with custom weights, keeps ties stable and never double counts a callee',()=>{
  const win=parseWorkflow('jobs: {a: {runs-on: windows-latest}}','win.yml')
  const items=[caller('ci.yml','shared.yaml'),child,win,parseWorkflow('jobs: [','invalid.yml')].map(item)
  expect(workspaceOverview(items,defaults)[0].file).toBe('win.yml')
  expect(workspaceOverview(items,{...defaults,minutes:3,linux:4})).toMatchObject([
    {index:1,weighted:12,calledBy:1,reusable:true},{index:2,weighted:6,delta:0},
    {index:0,weighted:0,unknown:1,calls:1},{index:3,invalid:true}
  ])
  expect(workspaceOverview([],defaults)).toEqual([])
})

it('exports localized escaped call summaries only for callers, with structured JSON cycle details',()=>{
  const w=parseWorkflow(`on: workflow_call
jobs:
  local: {uses: ./.github/workflows/ci.yml}
  remote: {uses: "org/repo/.github/workflows/<badge>.yml@main"}
  missing: {uses: ./.github/workflows/no.yml, with: {key: private-value}}`,'ci.yml')
  const md=markdownSummary(w,defaults,'en')
  expect(md).toContain('Reusable workflow calls')
  expect(md).toContain('Linked · Call cycle')
  expect(md).toContain('&lt;badge&gt;.yml&#64;main · External')
  expect(md).toContain('no.yml · Not loaded')
  expect(markdownSummary(child,defaults,'en')).not.toContain('Reusable workflow')
  const html=report([w,child],defaults,'zh','html')
  expect(html.match(/可复用工作流调用/g)).toHaveLength(1)
  expect(html).toContain('循环调用')
  expect(html).toContain('&lt;badge&gt;.yml@main · 外部引用')
  expect(html).toContain("connect-src 'none'")
  const json=report([w,child],defaults,'en','json')
  expect(JSON.parse(json)).toMatchObject({cycles:[['ci.yml','ci.yml']],workflows:[
    {calls:[{cycle:true},{kind:'external'},{status:'missing'}]},{calls:[]}
  ]})
  for (const value of [md,html,json]) expect(value).not.toContain('private-value')
})
