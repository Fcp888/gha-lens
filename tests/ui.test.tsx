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
  button('导出报告')
  expect(el('dialog').textContent).toContain('JSON')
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
