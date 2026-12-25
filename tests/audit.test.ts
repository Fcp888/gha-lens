import {expect,it} from 'vitest'
import {applyPatch} from 'diff'
import {demos} from '../src/demo'
import {audit,meaning,rules} from '../src/lib/auditor'
import {defaults} from '../src/lib/costs'
import {patch} from '../src/lib/patcher'
import {parseWorkflow} from '../src/lib/workflow'
import {diagnosticHint,report} from '../src/lib/report'

const fixture=`on: [pull_request_target, push]
jobs:
  ci:
    runs-on: windows-latest
    strategy:
      matrix:
        suite: [a,b,c,d]
        node: [20,22,24,24]
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.pull_request.head.sha }}
          fetch-depth: 0
      - uses: actions/setup-node@v4
      - uses: actions/setup-python@v5
      - uses: actions/setup-go@v3
      - run: npm install
      - uses: third/party@v4
      - uses: third/party@master
      - uses: third/party@main
      - run: hello
      - run: hello
      - { name: Check, run: lint }
      - { name: Check, run: test }
`
const w=parseWorkflow(fixture,'ci.yml')
const findings=audit(w)
it('has zero findings on optimized Pages',()=>{
  const clean=parseWorkflow(demos[1].source)
  expect(clean.diagnostics).toEqual([])
  expect(audit(clean)).toEqual([])
  expect(patch(clean).diff).toBe('')
})
it.each(Object.keys(rules))('detects %s',rule=>{
  expect(findings.some(f=>f.rule===rule)).toBe(true)
})
it('pins diagnostics to source keys including nested values',()=>{
  const lines=(rule:string)=>findings.filter(f=>f.rule===rule).map(f=>f.line)
  expect(lines('cache')).toEqual([14,15,16])
  expect(lines('depth')).toEqual([13])
  expect(lines('duplicate')).toEqual([6,22])
  expect(lines('pin')).toEqual([18,19,20])
  expect(findings.find(f=>f.rule==='target')).toMatchObject({severity:'HIGH',line:10})
})
it('flags repeated names at their own keys within a job, ignoring blanks and unnamed steps',()=>{
  const source=`jobs:
  ci:
    steps:
      - { name: Check, run: lint }
      - run: test
        name: " Check "
      - { name: Check, uses: actions/checkout@v4 }
      - { name: " ", run: a }
      - { name: "", run: b }
      - { run: c }
      - { run: d }
  release:
    steps: [{ name: Check, run: publish }]`
  const duplicates=audit(parseWorkflow(source)).filter(f=>f.rule==='duplicateName')
  expect(duplicates).toMatchObject([
    {line:6,step:1,job:'ci',severity:'LOW',fix:false},
    {line:7,step:2,job:'ci',severity:'LOW',fix:false}
  ])
})
it('respects explicitly safe checkout refs, SHA pins and automatic Go caching',()=>{
  const safe=fixture.replace('github.event.pull_request.head.sha','github.sha').replace('go@v3','go@v5').replace('party@main','party@'+'b'.repeat(40))
  expect(audit(parseWorkflow(safe)).filter(f=>[10,16,20].includes(f.line))).toEqual([])
})
it('flags write permissions and disabled cancellation without overwriting them',()=>{
  const existing=parseWorkflow('permissions: write-all\nconcurrency: ci\n'+fixture)
  expect(audit(existing).filter(f=>['permissions','concurrency'].includes(f.rule)).map(f=>f.fix)).toEqual([false,false])
  expect(patch(existing).yaml).toContain('permissions: write-all')
})
it.each(['\n','\r\n'])('creates an applicable, re-parseable, idempotent patch with %j',newline=>{
  const original=fixture.replaceAll('\n',newline)
  const result=patch(parseWorkflow(original,'ci.yml'))
  expect(applyPatch(original,result.diff)).toBe(result.yaml)
  expect(result.diff).toContain('+++ b/.github/workflows/ci.yml')
  const parsed=parseWorkflow(result.yaml)
  expect(parsed.diagnostics).toEqual([])
  expect(audit(parsed).filter(f=>f.fix)).toEqual([])
  expect(result.yaml).toContain('cache: npm')
  expect(result.yaml).toContain('cache: pip')
  expect(result.yaml).toContain('contents: read')
  expect(result.yaml).toContain('timeout-minutes: 30')
  expect(patch(parsed).diff).toBe('')
})
it('never rewrites shell arguments or unselected fixes',()=>{
  const result=patch(parseWorkflow(fixture.replace('npm install','npm install package')),['npm'])
  expect(result.diff).toBe('')
})
it('refuses aliased or invalid documents',()=>{
  expect(()=>patch(parseWorkflow('jobs: {a: &job {runs-on: ubuntu-latest}, b: *job}'))).toThrow()
  expect(()=>patch(parseWorkflow('jobs: []'))).toThrow()
})
it('escapes HTML, exports JSON and excludes shell source',()=>{
  const example=parseWorkflow('name: <script>alert(1)</script>\n'+fixture)
  const html=report([example],defaults,'zh','html')
  expect(html).not.toContain('<script>')
  expect(html).toContain('&lt;script&gt;')
  const json=report([example],defaults,'en','json')
  expect(JSON.parse(json).workflows[0].findings.length).toBe(findings.length)
  expect(json).not.toContain('run: hello')
})
it('does not auto-fix cache when with is null or an array',()=>{
  const w=parseWorkflow(`on: push
jobs:
  ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v4
        with: null
      - uses: actions/setup-python@v5
        with: []`)
  const cacheFindings=audit(w).filter(f=>f.rule==='cache')
  expect(cacheFindings.map(f=>f.fix)).toEqual([false,false])
  expect(patch(w,['cache']).diff).toBe('')
})
it('provides plain-language rule meanings and friendly diagnostic hints',()=>{
  expect(Object.keys(rules).every(r=>meaning(r as keyof typeof rules,'zh') && meaning(r as keyof typeof rules,'en'))).toBe(true)
  expect(diagnosticHint(parseWorkflow('name: CI').diagnostics[0],true)).toContain('jobs:')
  expect(diagnosticHint(parseWorkflow('jobs:\n\ta: {}').diagnostics[0],true)).toContain('Tab')
  expect(diagnosticHint(parseWorkflow('jobs: {a: {needs: b}, b: {needs: a}}').diagnostics[0],false)).toContain('DAG')
})

