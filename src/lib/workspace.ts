import { defaults, estimate, type Rates } from './costs'
import { loadedName, safePath } from './input'
import { str, type Workflow } from './workflow'

export type WorkflowCall = {
  caller: string; callerIndex: number; job: string; uses: string; kind: 'local' | 'external'
  target: string; targetIndex?: number; cycle: boolean
  status: 'resolved' | 'missing' | 'ambiguous' | 'invalid' | 'missingTrigger' | 'external'
}

function reusableRef(uses: string) {
  if (!uses) return
  const path = safePath(uses)
  if (/^\.[\\/]/.test(uses)) {
    const target = /^\.github\/workflows\/([^/@]+\.ya?ml)$/.exec(path)?.[1]
    if (target) return { kind: 'local' as const, target }
  } else if (/^[\w-]+\/[\w.-]+\/\.github\/workflows\/[^/@]+\.ya?ml@[^\s@]+$/.test(path)) {
    return { kind: 'external' as const, target: uses }
  }
}

// One shortest return path per cyclic edge. Enumerating every simple cycle can be exponential.
function callCycles(calls: WorkflowCall[], workflows: Workflow[]) {
  const incoming = workflows.map(() => new Set<number>())
  for (const c of calls) if (c.targetIndex !== undefined) incoming[c.targetIndex].add(c.callerIndex)
  const cycles = new Map<string, string[]>()
  workflows.forEach((_, start) => {
    const next = new Map([[start, start]])
    const queue = [start]
    for (const node of queue) for (const parent of incoming[node]) {
      if (next.has(parent)) continue
      next.set(parent, node)
      queue.push(parent)
    }
    for (const c of calls) {
      if (c.callerIndex !== start || c.targetIndex === undefined || !next.has(c.targetIndex)) continue
      c.cycle = true
      const path = [start]
      for (let i = c.targetIndex; i !== start; i = next.get(i)!) path.push(i)
      const first = path.indexOf(Math.min(...path))
      const loop = path.slice(first).concat(path.slice(0, first), path[first])
      cycles.set(loop.join(','), loop.map(i => workflows[i].file))
    }
  })
  return [...cycles.values()]
}

export function workspaceLinks(workflows: Workflow[]) {
  const files = new Map<string, number | null>()
  workflows.forEach(({ file }, i) => {
    const name = loadedName(file)
    if (name) files.set(name, files.has(name) ? null : i)
  })
  const calls: WorkflowCall[] = []
  workflows.forEach((w, callerIndex) => {
    for (const job of w.jobs) {
      const uses = str(job.raw.uses).trim()
      const ref = reusableRef(uses)
      if (!ref) continue
      const call: WorkflowCall = { caller: w.file, callerIndex, job: job.id, uses, ...ref, status: 'external', cycle: false }
      if (ref.kind === 'local') {
        const index = files.get(ref.target)
        if (index === undefined) call.status = 'missing'
        else if (index === null) call.status = 'ambiguous'
        else {
          call.targetIndex = index
          const target = workflows[index]
          call.status = !target.jobs.length ? 'invalid' : target.triggers.includes('workflow_call') ? 'resolved' : 'missingTrigger'
        }
      }
      calls.push(call)
    }
  })
  const cycles = callCycles(calls, workflows)
  const missingLocal = calls.filter(c => c.kind === 'local' && c.targetIndex === undefined)
  const missingTrigger = calls.filter(c => c.status === 'missingTrigger')
  return { calls, missingLocal, missingTrigger, cycles }
}

type WorkspaceItem = { w: Workflow; issues: readonly { severity: string }[] }
export function workspaceOverview(items: WorkspaceItem[], rates: Rates = defaults, links = workspaceLinks(items.map(item => item.w))) {
  return items.map(({ w, issues }, index) => {
    const totals = estimate(w, rates)
    const calls = links.calls.filter(c => c.callerIndex === index)
    return {
      index, file: w.file, name: w.name, ...totals,
      high: issues.filter(f => f.severity === 'HIGH').length, med: issues.filter(f => f.severity === 'MED').length,
      calls: calls.length, calledBy: links.calls.filter(c => c.targetIndex === index).length,
      reusable: w.triggers.includes('workflow_call'), invalid: !w.jobs.length,
      warnings: calls.filter(c => c.cycle || (c.kind === 'local' && c.status !== 'resolved')).length
    }
  }).sort((a, b) => b.weighted - a.weighted || a.index - b.index)
}
