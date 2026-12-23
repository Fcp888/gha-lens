import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { JSDOM } from 'jsdom'

const html = await readFile('dist/index.html','utf8')
const dom = new JSDOM(html,{url:'http://localhost/gha-lens/',runScripts:'outside-only'})
const {window} = dom
const {document} = window
assert.equal(document.querySelector('meta[http-equiv]').content,
  "default-src 'self'; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'")
for(const asset of document.querySelectorAll('link, script')){
  const path = asset.getAttribute('src') ?? asset.getAttribute('href')
  assert.ok(path.startsWith('./'),path)
  const content=await readFile('dist/'+path,'utf8')
  if (asset.tagName==='SCRIPT') {
    // Execute only the project's own production bundle with no network helpers.
    window.eval(content)
  }
}
for(let i=0; i<50 && !document.querySelector('.network');i++)
  await new Promise(resolve=>setTimeout(resolve,20))
assert.equal(document.querySelectorAll('.node').length,5)
assert.equal(document.querySelector('.hot strong').textContent,'×9')
assert.equal(document.querySelectorAll('.costBar rect').length,5)
assert.equal(document.querySelector('.costRow code').textContent,'test')
assert.equal(document.querySelector('.costRow span').textContent,'94.7%')
assert.match(document.querySelector('.copySummary button').textContent,/Markdown/)
console.log('Production smoke passed · relative assets, CSP, demo DAG, cost chart, PR summary button')
window.close()
