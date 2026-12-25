import { isMap, parseDocument } from 'yaml'
import { createTwoFilesPatch } from 'diff'
import { audit, type Rule } from './auditor'
import { fingerprint, parseWorkflow, type Workflow } from './workflow'

export function patch(w:Workflow, selected?:Rule[]) {
  if (w.complex || w.diagnostics.length || !w.jobs.length) throw Error('Unsupported YAML')
  const doc = parseDocument(w.source)
  const changes = audit(w).filter(f=>f.fix && (!selected || selected.includes(f.rule)))
  if (!changes.length) return { yaml:w.source,diff:'',changes }
  for (const f of changes) {
    const step = ['jobs',f.job!,'steps',f.step!]
    switch (f.rule) {
      case 'concurrency':
        doc.set('concurrency',{group:'${{ github.workflow }}-${{ github.ref }}','cancel-in-progress':true})
        break
      case 'permissions': doc.set('permissions',{contents:'read'}); break
      case 'timeout': doc.setIn(['jobs',f.job!,'timeout-minutes'],30); break
      case 'npm': doc.setIn([...step,'run'],'npm ci'); break
      case 'cache': {
        const withNode = doc.getIn([...step,'with'],true)
        if (withNode !== undefined && !isMap(withNode)) throw Error('Unsupported with block')
        const node = /^actions\/setup-node@/i.test(String(doc.getIn([...step,'uses'])))
        doc.setIn([...step,'with','cache'],node?'npm':'pip')
        break
      }
    }
  }
  const yaml = doc.toString({lineWidth:0}).replace(/\n/g,w.source.includes('\r\n')?'\r\n':'\n')
  const result = parseWorkflow(yaml,w.file)
  if (result.diagnostics.length || fingerprint(result.root)!==fingerprint(doc.toJS()) ||
      audit(result).some(g=>changes.some(f=>g.rule===f.rule && g.job===f.job && g.step===f.step)))
    throw Error('Could not verify patch')
  const file = '.github/workflows/'+w.file.replace(/[^a-zA-Z0-9_.-]/g,'_')
  const diff = createTwoFilesPatch('a/'+file,'b/'+file,w.source,yaml,'','',{context:3,timeout:1000})
  if (!diff) throw Error('Diff too large')
  return { yaml,diff,changes }
}
