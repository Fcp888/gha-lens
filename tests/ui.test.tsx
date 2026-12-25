// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { beforeEach, afterEach, expect, it, vi } from 'vitest'
import {App} from '../src/App'

let root:Root
const el=(s:string)=>document.querySelector<HTMLElement>(s)!
const click=(s:string)=>act(()=>el(s).click())
const button=(name:string)=>act(()=>[...document.querySelectorAll('button')].find(b=>b.textContent===name)!.click())
beforeEach(()=>{
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT',true)
  HTMLDialogElement.prototype.showModal=function(){this.open=true}
  document.body.innerHTML='<div id="root"></div>'
  root=createRoot(el('#root'))
  act(()=>root.render(<App/>))
})
afterEach(()=>{
  act(()=>root.unmount())
  vi.unstubAllGlobals()
})
it('shows Chinese by default, highlights a critical path, expands a job and switches languages',()=>{
  expect(el('h1').textContent).toBe('Continuous Integration')
  expect(el('.hot strong').textContent).toBe('×9')
  expect(document.querySelectorAll('.node')).toHaveLength(5)
  expect(document.querySelectorAll('.network g>path')).toHaveLength(6)
  button('展开矩阵')
  expect(document.querySelectorAll('.node')).toHaveLength(13)
  expect(document.querySelectorAll('.network g>path')).toHaveLength(22)
  button('展开矩阵')
  button('关键路径')
  expect(document.querySelectorAll('.chosen')).toHaveLength(3)
  click('.hot')
  expect(el('dialog details').textContent).toContain('integration')
  expect(el('.highlight').textContent).toContain('test:')
  click('[aria-label=关闭]')
  button('EN')
  button('Patch diff')
  expect(el('.diff').textContent).toContain('npm ci')
  click('.file:nth-child(2) button')
  expect(el('.clean').textContent).toBe('No matching rules')
  click('.file:nth-child(3) button')
  expect(el('.notice').textContent).toContain('Partial estimates')
  button('Try Demo Workflows')
  expect(el('h1').textContent).toBe('Continuous Integration')
})
it('updates estimates and opens the report picker',()=>{
  button('估算设置')
  const input=document.querySelector<HTMLInputElement>('input[name=minutes]')!
  input.value='10'
  button('应用')
  expect(el('.metrics').textContent).toContain('950')
  expect(el('.costRow b').textContent).toBe('900 分钟')
  button('导出报告')
  expect(el('dialog').textContent).toContain('JSON')
})
it('shows cost shares, platform multipliers and unpriced jobs in the selected workflow',()=>{
  expect(el('.costRow code').textContent).toBe('test')
  expect(el('.costRow small').textContent).toContain('macOS 10×')
  expect(el('.costRow span').textContent).toBe('94.7%')
  expect(parseFloat(el('.costBar rect').getAttribute('width')!)).toBeCloseTo(450/475*100)
  click('.file:nth-child(3) button')
  expect(el('.costRow small').textContent).toMatch(/Linux 1×.*Windows 2×.*macOS 10×/)
  expect(el('.costRow:last-child b').textContent).toBe('—')
})
it('copies only the selected workflow with current settings, independently of severity filters',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator',{clipboard:{writeText}})
  button('EN')
  button('Estimates')
  document.querySelector<HTMLInputElement>('input[name=mac]')!.value='5'
  button('Apply')
  act(()=>{
    const filter=document.querySelector('select')!
    filter.value='LOW'
    filter.dispatchEvent(new Event('change',{bubbles:true}))
  })
  await act(async()=>el('.copySummary button').click())
  const summary=writeText.mock.calls[0][0]
  expect(summary).toContain('**HIGH 1** · **MED 6**')
  expect(summary).toContain('**250** | **185**')
  expect(summary).not.toContain('pages.yml')
  expect(el('.copySummary [role=status]').textContent).toBe('PR summary copied')
  click('.file:nth-child(2) button')
  expect(el('.copySummary button').textContent).toBe('Copy Markdown PR Audit Summary')
  await act(async()=>el('.copySummary button').click())
  expect(writeText.mock.calls[1][0]).toContain('pages.yml · **HIGH 0** · **MED 0**')
})
it('offers a Markdown download when clipboard access is denied',async()=>{
  vi.stubGlobal('navigator',{clipboard:{writeText:vi.fn().mockRejectedValue(new Error('Denied'))}})
  await act(async()=>el('.copySummary button').click())
  expect(el('.copySummary small').textContent).toBe('无法访问剪贴板')
  expect(el('.copySummary button:last-child').textContent).toBe('.md')
})
it('ingests pasted YAML and exposes the exact flagged source',()=>{
  button('粘贴 YAML')
  const area=el('textarea')
  act(()=>{
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,'on: push\njobs:\n  smoke:\n    runs-on: ubuntu-latest\n    steps: [{ run: npm install }]')
    area.dispatchEvent(new Event('input',{bubbles:true}))
  })
  button('分析工作流')
  expect(el('.node b').textContent).toBe('smoke')
  click('.finding:last-child')
  expect(el('dialog .highlight').textContent).toContain('npm install')
})

it('opens the ranked overview on demand, switches files by original index and reflects rate edits',()=>{
  expect(document.querySelector('.overview')).toBeNull()
  expect(el('.current span').textContent).toBe('ci.yml')
  button('工作流总览')
  const rows=[...document.querySelectorAll<HTMLButtonElement>('button.rankRow')]
  expect(rows.map(r=>r.querySelector('code')?.textContent)).toEqual(['ci.yml','release.yml','pages.yml'])
  expect(rows[0].getAttribute('aria-current')).toBe('true')
  expect(rows[0].textContent).toMatch(/475.*410.*HIGH 1.*MED 6/)
  expect(rows[1].textContent).toContain('调用 2')
  expect(parseFloat(rows[1].querySelector('rect')!.getAttribute('width')!)).toBeCloseTo(75/475*100)
  act(()=>rows[1].click())
  expect(document.querySelector('dialog')).toBeNull()
  expect(el('h1').textContent).toBe('Release Pipeline')
  expect(el('.relations').textContent).toContain('verify.yml · 未加载')
  button('EN')
  button('Estimates')
  document.querySelector<HTMLInputElement>('input[name=minutes]')!.value='10'
  button('Apply')
  button('All workflows')
  expect(el('button.rankRow').textContent).toContain('950')
  expect(el('.rankRow[aria-current=true]').textContent).toContain('150')
  click('button.rankRow:last-child')
  expect(el('h1').textContent).toBe('Deploy Pages')
})

async function importFiles(files:Record<string,string>) {
  const picker=el('input[accept]')
  Object.defineProperty(picker,'files',{configurable:true,value:Object.entries(files).map(([name,source])=>({
    name,size:source.length,text:async()=>source,webkitRelativePath:'workflows/'+name
  }))})
  await act(async()=>{picker.dispatchEvent(new Event('change',{bubbles:true}))})
}

it('navigates the DAG badge, caller job and Inspector, then recomputes links after removal',async()=>{
  const writeText=vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator',{clipboard:{writeText}})
  button('EN')
  await importFiles({
    'entry.yml':'name: Entry\njobs: {verify: {uses: ./.github/workflows/check.yaml}}',
    'check.yaml':'name: Shared\non: workflow_call\njobs: {test: {runs-on: ubuntu-latest}}'
  })
  expect(el('.relations').textContent).toContain('check.yaml · Linked')
  await act(async()=>el('.copySummary button').click())
  expect(writeText.mock.calls[0][0]).toContain('check.yaml · Linked')
  click('.callBadge')
  expect(el('h1').textContent).toBe('Shared')
  button('Called by entry.yml / verify')
  expect(el('h1').textContent).toBe('Entry')
  expect(el('dialog h2').textContent).toBe('verify')
  click('dialog .relations button')
  expect(el('h1').textContent).toBe('Shared')
  expect(document.querySelector('dialog')).toBeNull()
  click('[aria-label="Remove check.yaml"]')
  expect(document.querySelector('.callBadge')).toBeNull()
  click('.node')
  expect(el('dialog').textContent).toContain('check.yaml · Not loaded')
  expect(document.querySelector('dialog .relations button')).toBeNull()
})

it('shows missing triggers, external refs, and unpriced rows without false navigation',async()=>{
  await importFiles({
    'entry.yml':'jobs: {a: {uses: ./.github/workflows/b.yml}, b: {uses: org/repo/.github/workflows/b.yml@main}}',
    'b.yml':'on: push\njobs: {test: {runs-on: self-hosted}}'
  })
  expect(el('.relations').textContent).toMatch(/缺少 workflow_call.*外部引用/)
  expect(document.querySelectorAll('.callBadge')).toHaveLength(1)
  button('工作流总览')
  expect(el('button.rankRow').textContent).toContain('—')
  expect(el('.rankRow rect').getAttribute('width')).toBe('0%')
  click('[aria-label=关闭]')
  click('.relations button')
  expect(el('h1').textContent).toBe('b.yml')
})

it('shows an empty landing guide with sample cards, live paste validation, and Inspector fix jumps',()=>{
  button('清空工作区')
  expect(document.querySelectorAll('.sampleCard')).toHaveLength(3)
  expect(el('.emptyState').textContent).toContain('12 处')
  click('.sampleCard')
  expect(el('h1').textContent).toBe('Continuous Integration')

  // Inspector explains multiplier & jumps straight to Patch diff
  click('.hot')
  expect(el('dialog').textContent).toContain('macOS 按 10× 计费')
  button('查看修复补丁')
  expect(document.querySelector('dialog')).toBeNull()
  expect(el('.diff').textContent).toContain('npm ci')

  // Paste dialog gives live line-numbered error hints and loads starter template
  button('粘贴 YAML')
  const area=el('textarea')
  act(()=>{
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(area,'name: Broken\n')
    area.dispatchEvent(new Event('input',{bubbles:true}))
  })
  expect(el('.yamlHint.bad').textContent).toContain('第 1 行有误')
  button('分析工作流')
  expect(el('.hintLine').textContent).toContain('jobs:')
  button('在粘贴框中修改')
  button('填入最简模板')
  expect(el('.yamlHint.ok').textContent).toContain('语法正常')
  button('分析工作流')
  expect(el('.node b').textContent).toBe('test')
})

it('shows file upload errors even when the workspace is empty and exposes localized a11y labels',async()=>{
  expect(el('.lang').getAttribute('role')).toBe('group')
  expect(el('.lang button.on').getAttribute('aria-pressed')).toBe('true')
  expect(el('.tabs').getAttribute('role')).toBe('tablist')
  expect(el('.tabs button.selected').getAttribute('aria-selected')).toBe('true')
  expect(el('.network').getAttribute('aria-label')).toBe('任务依赖图')
  expect(el('.zoom button').getAttribute('aria-label')).toBe('缩小')
  button('清空工作区')
  const picker=el('input[accept]')
  Object.defineProperty(picker,'files',{configurable:true,value:[{name:'notes.txt',size:12,text:async()=>'hello'}]})
  await act(async()=>{picker.dispatchEvent(new Event('change',{bubbles:true}))})
  expect(el('[role=alert]').textContent).toContain('YAML')
})
