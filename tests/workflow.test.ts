import {expect,it} from 'vitest'
import {demos} from '../src/demo'
import { estimate } from '../src/lib/costs'
import { expandMatrix, parseWorkflow } from '../src/lib/workflow'

it('reads source locations, triggers, permissions and conditions',()=>{
  const w=parseWorkflow(demos[0].source)
  expect(w.diagnostics).toEqual([])
  expect(w.triggers).toEqual(['push','pull_request'])
  expect(w.root.permissions).toBe('write-all')
  expect(w.jobs[4].raw.if).toBe('always()')
  expect(w.jobs[0].line).toBe(6)
  expect(w.line('jobs','prepare','steps',0,'with','fetch-depth')).toBe(11)
  expect(w.jobs[1].raw['timeout-minutes']).toBe(10)
  expect(w.source.split('\n')[w.jobs[0].end-1]).toContain('validate')
})
it('lays out fan-out and fan-in, scalar and sequence needs',()=>{
  const w=parseWorkflow(demos[0].source)
  expect(w.waves).toEqual([['prepare'],['lint','test','build'],['report']])
  expect(w.path).toEqual(['prepare','lint','report'])
  expect(estimate(w)).toEqual({count:13,dynamic:false,weighted:475,delta:410,duration:15,unknown:0})
  expect(estimate(w,{minutes:2,linux:1,windows:1,mac:1}).weighted).toBe(26)
})
it('weights critical path by max-parallel and handles out-of-order jobs',()=>{
  const w=parseWorkflow(`on: push
jobs:
  last: {needs: [a, b]}
  a: {needs: start}
  b:
    strategy:
      max-parallel: 2
      matrix: {id: [1,2,3,4,5]}
  start: {}`)
  expect(w.path).toEqual(['b','last'])
  expect(estimate(w).duration).toBe(20)
})
it('reports the actual cycle without mislabeling descendants',()=>{
  const w=parseWorkflow('jobs: {c: {needs: b}, a: {needs: b}, b: {needs: a}}')
  expect(w.diagnostics[0]).toMatchObject({code:'cycle',message:'b ← a ← b'})
  expect(w.path).toEqual([])
})
it('reports missing dependencies',()=>{
  const d=parseWorkflow('jobs: {a: {needs: missing}}').diagnostics[0]
  expect(d.code).toBe('needs')
  expect(d.message).toContain('missing')
  expect(d.message).not.toContain('Did you mean')
})
it.each(['buld','builde','builx','biuld'])('suggests the nearest other job for needs: %s',typo=>{
  const w=parseWorkflow(`jobs:
  deploy:
    needs: ${typo}
  publish: {}
  build: {}`)
  expect(w.diagnostics).toMatchObject([{code:'needs',line:3,missing:{job:'deploy',id:typo,suggestion:'build'}}])
  expect(w.diagnostics[0].message).toContain('Did you mean "build"?')
  expect(w.jobs[0].needs).toEqual([typo])
  expect(w.path).toEqual([])
})
it('pins distinct missing list items and resolves ties in declaration order without suggesting self',()=>{
  const w=parseWorkflow(`jobs:
  deploy:
    needs:
      - cat
      - bat
      - bat
      - deployx
  cat: {}
  hat: {}
  deploy-ci: {}`)
  expect(w.diagnostics.map(d=>[d.line,d.missing?.suggestion])).toEqual([[5,'cat'],[7,'deploy-ci']])
})
it('still diagnoses long invalid IDs without an unbounded distance calculation',()=>{
  const id='a'.repeat(3000)
  const w=parseWorkflow(`jobs: {x: {needs: ${id}x}, ${id}: {}}`)
  expect(w.diagnostics[0]).toMatchObject({code:'needs',line:1})
  expect(w.diagnostics[0].missing?.suggestion).toBeUndefined()
})
it.each(['', 'jobs: [broken','jobs: {}','jobs: {a: {}, a: {}}','jobs: {a: {steps: 123}}','a: !tag value'])('rejects bad input %s',s=>{
  expect(parseWorkflow(s).diagnostics[0].code).toBe('yaml')
})
it('expands partial excludes and puts new combinations back',()=>{
  const rows=expandMatrix({os:['linux','mac'],node:[20,22],exclude:[{os:'mac'}],include:[{os:'mac',node:22}]})
  expect(rows).toEqual([{os:'linux',node:20},{os:'linux',node:22},{os:'mac',node:22}])
})
it('matches GitHub original combinations semantics for sequential includes',()=>{
  const rows=expandMatrix({fruit:['apple','pear'],animal:['cat','dog'],include:[
    {color:'green'},{color:'pink',animal:'cat'},{fruit:'apple',shape:'circle'},{fruit:'banana'},{fruit:'banana',animal:'cat'}
  ]})
  expect(rows).toHaveLength(6)
  expect(rows[0]).toEqual({fruit:'apple',animal:'cat',color:'pink',shape:'circle'})
  expect(rows[3]).toEqual({fruit:'pear',animal:'dog',color:'green'})
  expect(rows.slice(-2)).toEqual([{fruit:'banana'},{fruit:'banana',animal:'cat'}])
})
it('keeps include-only rows separate',()=>{
  expect(expandMatrix({include:[{x:1},{y:2}]})).toEqual([{x:1},{y:2}])
})
it('resolves matrix labels but never prices reusable or self-hosted work',()=>{
  const w=parseWorkflow(demos[2].source)
  expect(w.jobs[1].runs.map(r=>r.platform)).toEqual(['linux','linux','windows','mac'])
  expect(estimate(w).unknown).toBe(2)
  expect(estimate(parseWorkflow('jobs: {a: {runs-on: [self-hosted, linux]}}')).unknown).toBe(1)
})
it('recognizes ubuntu-slim and large macOS hosted runner labels',()=>{
  const w=parseWorkflow(`jobs:
  a: {runs-on: ubuntu-slim}
  b: {runs-on: macos-14-large}
  c: {runs-on: macos-15-xlarge}
  d: {runs-on: macos-latest-large}`)
  expect(w.jobs.map(j=>j.runs[0].platform)).toEqual(['linux','mac','mac','mac'])
})
it('marks dynamic matrices as unknown and bounds huge products',()=>{
  const w=parseWorkflow('jobs:\n  ci:\n    strategy:\n      matrix: ${{ fromJSON(inputs.matrix) }}')
  expect(estimate(w)).toMatchObject({count:0,dynamic:true})
  expect(w.diagnostics[0].code).toBe('matrix')
  const big=Array.from({length:100},(_,i)=>i)
  expect(()=>expandMatrix({x:big,y:big})).toThrow(/budget/)
  expect(parseWorkflow('jobs: {a: {strategy: {matrix: {x: ['+big+'], y: [1,2,3]}}}}').diagnostics[0].code).toBe('limit')
})
