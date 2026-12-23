import {expect,it} from 'vitest'
import {demos} from '../src/demo'
import { costBreakdown, defaults, estimate } from '../src/lib/costs'
import { parseWorkflow } from '../src/lib/workflow'

it('ranks jobs by weighted usage without reordering the DAG or discounting parallel work',()=>{
  const w=parseWorkflow(demos[0].source)
  const {jobs,totals}=costBreakdown(w)
  expect(jobs.map(j=>[j.id,j.weighted,j.delta])).toEqual([
    ['test',450,405],['build',10,5],['prepare',5,0],['lint',5,0],['report',5,0]
  ])
  expect(jobs[0].runners).toEqual([{platform:'mac',count:9,multiplier:10,weighted:450}])
  expect(totals).toEqual(estimate(w))
  expect(w.jobs.map(j=>j.id)).toEqual(['prepare','lint','test','build','report'])
})

it('prices each matrix platform after include/exclude and only saves on more expensive runs',()=>{
  const w=parseWorkflow(demos[2].source)
  const {jobs,totals}=costBreakdown(w,{minutes:2.5,linux:2,windows:1,mac:3.5})
  expect(jobs[0]).toEqual({id:'package',count:4,dynamic:false,unknown:0,weighted:21.25,delta:3.75,runners:[
    {platform:'linux',count:2,multiplier:2,weighted:10},
    {platform:'windows',count:1,multiplier:1,weighted:2.5},
    {platform:'mac',count:1,multiplier:3.5,weighted:8.75}
  ]})
  expect(totals).toMatchObject({count:7,weighted:26.25,delta:3.75,unknown:2})
  expect(jobs.filter(j=>!j.runners.length).map(j=>j.id)).toEqual(['verify','publish'])
})

it('keeps unknown and dynamic entries separate from the priced portion of a matrix',()=>{
  const w=parseWorkflow(`jobs:
  mixed:
    runs-on: \${{ matrix.os }}
    strategy: {matrix: {os: [windows-latest, custom]}}
  dynamic:
    strategy:
      matrix: \${{ fromJSON(inputs.matrix) }}`)
  const {jobs,totals}=costBreakdown(w)
  expect(jobs[0]).toMatchObject({count:2,unknown:1,weighted:10,delta:5})
  expect(jobs[1]).toMatchObject({dynamic:true,count:0,runners:[]})
  expect(totals).toMatchObject({unknown:1,dynamic:true,weighted:10,count:2})
})

it('reorders on rate changes and keeps zero-priced workflows finite',()=>{
  const w=parseWorkflow(demos[0].source)
  expect(costBreakdown(w,{...defaults,windows:100}).jobs[0].id).toBe('build')
  expect(costBreakdown(parseWorkflow('jobs: {private: {runs-on: self-hosted}}')).totals)
    .toMatchObject({count:1,weighted:0,unknown:1,delta:0})
})
