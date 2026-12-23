import type { Workflow } from './workflow'

export const defaults = { minutes: 5, linux: 1, windows: 2, mac: 10 }
export type Rates = typeof defaults
export const roundNum = (n: number) => Number(n.toFixed(4))

export function costBreakdown(w: Workflow, rates: Rates = defaults) {
  const jobs = w.jobs.map(({ id, runs, dynamic }) => {
    const counts = { linux: 0, windows: 0, mac: 0 }
    let unknown = 0, weighted = 0, delta = 0
    for (const run of runs) {
      if (run.platform) counts[run.platform]++
      else unknown++
    }
    const runners = (['linux', 'windows', 'mac'] as const).filter(p => counts[p]).map(platform => {
      const count = counts[platform], multiplier = rates[platform]
      const minutes = count * rates.minutes
      weighted += minutes * multiplier
      delta += minutes * Math.max(0, multiplier - rates.linux)
      return { platform, count, multiplier, weighted: minutes * multiplier }
    })
    return { id, count: runs.length, dynamic, unknown, weighted, delta, runners }
  }).sort((a, b) => b.weighted - a.weighted)
  const duration = w.jobs.filter(j => w.path.includes(j.id)).reduce((s, j) => s + j.slots * rates.minutes, 0)
  const totals = { count: 0, dynamic: false, weighted: 0, delta: 0, unknown: 0, duration }
  for (const j of jobs) {
    totals.count += j.count
    totals.dynamic ||= j.dynamic
    totals.weighted += j.weighted
    totals.delta += j.delta
    totals.unknown += j.unknown
  }
  return { jobs, totals }
}

export const estimate = (w: Workflow, rates: Rates = defaults) => costBreakdown(w, rates).totals
