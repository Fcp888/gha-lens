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
  click('[aria-label=Close]')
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
