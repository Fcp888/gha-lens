import {expect,it} from 'vitest'
import {demos} from '../src/demo'
import { defaults } from '../src/lib/costs'
import { markdownSummary } from '../src/lib/report'
import { parseWorkflow } from '../src/lib/workflow'

it('summarizes DAG waves, weighted savings, and every HIGH/MED finding once',()=>{
  const md=markdownSummary(parseWorkflow(demos[0].source,'ci.yml'),defaults,'en')
  expect(md).toContain('ci.yml · **HIGH 1** · **MED 6**')
  expect(md.match(/^\| HIGH \|/gm)).toHaveLength(1)
  expect(md.match(/^\| MED \|/gm)).toHaveLength(6)
  expect(md).toContain('| HIGH | `test` | L32 | Expensive runner matrix |')
  expect(md).not.toMatch(/LOW|npm install|Full history checkout|acme-labs/)
  expect(md).toContain('| 1 | `prepare` | 5 | 0 |')
  expect(md).toContain('| 2 | `lint`, `test`, `build` | 465 | 410 |')
  expect(md).toContain('| 3 | `report` | 5 | 0 |')
  expect(md).toContain('| **Total** | 13 runs | **475** | **410** |')
})

it('keeps names, filenames and invalid references from changing markup or injecting rows',()=>{
  const w=parseWorkflow(`name: |-
  <img src=x> A&B ` + '`**alert**`' + `
  | HIGH | @team |
jobs:
  build_test:
    needs: "[link](url) | <b>"
    steps: [{run: secret-value}]`,'bad\\file|name\n# title.yml')
  const md=markdownSummary(w,defaults,'en')
  expect(md).toContain('&lt;img src=x&gt; A&amp;B \\`\\*\\*alert\\*\\*\\`')
  expect(md).toContain('\\| HIGH \\| &#64;team \\|')
  expect(md).toContain('bad\\\\file\\|name \\# title.yml')
  expect(md).toContain('\\[link\\]\\(url\\) \\| &lt;b&gt;')
  expect(md).not.toMatch(/<img|secret-value|\n# title|^\| HIGH/m)
  expect(md).toContain('Invalid DAG. Waves omitted.')
  expect(md).not.toContain('| 1 |')
})

it('uses active rates, localizes clean results, and omits empty findings tables',()=>{
  const md=markdownSummary(parseWorkflow(demos[1].source),{...defaults,minutes:1.25},'zh')
  expect(md).toContain('**HIGH 0** · **MED 0**')
  expect(md).toContain('| **合计** | 2 次运行 | **2.5** | **0** |')
  expect(md).toContain('未发现 HIGH / MED 问题')
  expect(md).not.toContain('| 级别 |')
})

it('labels partial estimates and avoids publishing bogus waves for cycles',()=>{
  const md=markdownSummary(parseWorkflow(demos[2].source),defaults,'en')
  expect(md).toContain('Partial estimate')
  expect(md).toContain('| 1 | `verify` | — | — |')
  expect(md).toContain('| **Total** | 7 runs | **75** | **50** |')
  const cycle=markdownSummary(parseWorkflow('jobs: {a: {needs: b}, b: {needs: a}}'),defaults,'en')
  expect(cycle).toContain('Invalid DAG')
  expect(cycle).toContain('a ← b ← a')
  expect(cycle).not.toContain('| 1 |')
})

it('includes localized typo hints without counting DAG diagnostics as audit findings',()=>{
  const w=parseWorkflow('permissions: {}\njobs: {build: {uses: ./build}, ship: {needs: bui.ld, uses: ./ship}}')
  const md=markdownSummary(w,defaults,'zh')
  expect(md).toContain('**HIGH 0** · **MED 0**')
  expect(md).toContain('L2 · needs · ship 引用了不存在的任务「bui.ld」。是否指「build」？')
  expect(md).toContain('| **合计** | 2 次运行 | **—** | **—** |')
})

it('does not call an unparseable workflow clean',()=>{
  const md=markdownSummary(parseWorkflow('jobs: ['),defaults,'en')
  expect(md).toContain('Audit unavailable')
  expect(md).not.toContain('HIGH 0')
})
