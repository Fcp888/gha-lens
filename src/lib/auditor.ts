import { fingerprint, map, object, str, type Workflow, type Job } from './workflow'

export type Lang = 'zh' | 'en'
// [severity, zhTitle, enTitle, zhFix, enFix, zhWhy, enWhy]
export const rules = {
  concurrency: ['MED', '未取消过期运行', 'Stale runs may overlap',
    '为同一分支的 CI 设置并发组并取消过期运行。发布任务需保留排队。', 'Group CI by workflow and ref and cancel stale runs. Keep deployment queues intact.',
    '连推多个提交时，旧的 CI 会继续白烧分钟数。', 'Rapid pushes let outdated CI runs keep burning minutes.'],
  timeout: ['MED', '任务缺少超时限制', 'Missing job timeout',
    '按实际耗时设置上限，避免卡住时占用最长 6 小时。', 'Set a realistic timeout to avoid hangs lasting up to six hours.',
    '默认超时长达 6 小时，脚本卡死会瞬间耗尽额度。', 'Default timeout is 6 hours, so a hung step can drain quota.'],
  cache: ['MED', '检查依赖缓存', 'Review dependency cache',
    '确认锁文件与依赖路径。新版 setup-go 和部分 setup-node 配置可自动缓存。', 'Verify lockfiles and dependency paths. Recent setup-go and some setup-node configurations cache automatically.',
    '每次运行都重新下载依赖，既拖慢关键路径又多计费。', 'Re-downloading dependencies every run slows the critical path and adds cost.'],
  npm: ['LOW', '使用可复现的依赖安装', 'Prefer reproducible installs',
    '确认锁文件与 package.json 一致后，使用 npm ci。', 'Use npm ci with a committed, synchronized lockfile.',
    'npm install 可能改动锁文件，且 CI 中通常比 npm ci 慢。', 'npm install can drift from the lockfile and is usually slower than npm ci.'],
  expensive: ['HIGH', '高成本运行器矩阵', 'Expensive runner matrix',
    '将通用检查移至 Linux，仅在需要平台覆盖时运行完整矩阵。', 'Move portable checks to Linux. Retain the full matrix where platform coverage matters.',
    'macOS 10×、Windows 2× 叠加矩阵会成倍放大加权分钟。', 'macOS (10×) and Windows (2×) multiply every matrix combination.'],
  explosion: ['HIGH', '矩阵规模过大', 'Large matrix fan-out',
    '精简组合或使用 exclude。max-parallel 仅限制并发，单个矩阵上限 256。', 'Prune axes or exclude combinations. max-parallel only caps concurrency. Limit 256 jobs.',
    '组合数 ≥ 16 时，单次触发会并发消耗大量运行器分钟。', '16+ matrix runs burn many runner minutes on every single trigger.'],
  depth: ['LOW', '检出完整 Git 历史', 'Full history checkout',
    '如无需标签或历史比较，移除 fetch-depth: 0。', 'Remove fetch-depth: 0 unless tags or history comparisons require it.',
    '大仓库拉取全部历史会显著拖长检出耗时。', 'Fetching full history significantly slows checkout on large repos.'],
  permissions: ['MED', '检查默认令牌权限', 'Review token permissions',
    '显式声明最小权限，按任务授予发布写权限。默认权限取决于仓库设置。', 'Declare minimal permissions. Grant write access per publishing job. Defaults depend on repository settings.',
    '过宽的 GITHUB_TOKEN 权限会放大供应链或脚本失误风险。', 'Broad GITHUB_TOKEN access widens blast radius if a step is compromised.'],
  pin: ['LOW', '第三方 Action 引用可变', 'Mutable third-party action',
    '核对来源并固定到完整提交 SHA。', 'Verify the source and pin to a full commit SHA.',
    '引用分支或浮动标签可能随时被上游改写内容。', 'Branches and moving tags can change unexpectedly upstream.'],
  paths: ['LOW', '推送未设置路径过滤', 'Unfiltered push trigger',
    '若文档变更无需 CI，可添加 paths-ignore。先检查必需状态检查。', 'Consider paths-ignore for docs-only pushes. Check required status checks before filtering.',
    '只改 README 等文档也会触发整套 CI。', 'Docs-only commits still trigger the entire CI pipeline.'],
  duplicate: ['LOW', '重复的矩阵组合或步骤', 'Repeated matrix row or step',
    '确认是否需要重复执行，移除多余项。', 'Check whether repetition is intentional before removing duplicate work.',
    '相同组合或步骤会重复执行并浪费运行时间。', 'Identical rows or steps repeat work and waste runner minutes.'],
  duplicateName: ['LOW', '同一任务中步骤名称重复', 'Duplicate step name',
    '为同一任务中的步骤设置不同名称，方便定位日志。', 'Give steps distinct names within this job so reviewers can identify them in the logs.',
    '同名步骤会让失败日志与审阅更难分辨。', 'Repeated step names make logs and reviews harder to scan.'],
  target: ['HIGH', '特权事件检出外部代码风险', 'Privileged checkout risk',
    '避免在 pull_request_target 中检出不受信任的 PR 内容。改用低权限 pull_request 并隔离发布。', 'Avoid untrusted PR code on pull_request_target. Use least-privilege pull_request and isolate publishing.',
    'pull_request_target 持有仓库写入权限与 Secrets，运行 PR 代码易被提权。', 'pull_request_target carries secrets and write rights; executing PR code risks takeover.']
} as const

export type Rule = keyof typeof rules
export type Finding = { rule: Rule; severity: 'HIGH' | 'MED' | 'LOW'; job?: string; line: number; step?: number; fix?: boolean }
export const title = (r: Rule, l: Lang) => rules[r][l === 'zh' ? 1 : 2]
export const detail = (r: Rule, l: Lang) => rules[r][l === 'zh' ? 3 : 4]
export const meaning = (r: Rule, l: Lang) => rules[r][l === 'zh' ? 5 : 6]

const repeats = (items: unknown[]) => {
  const seen = new Set<string>()
  return items.findIndex(item => {
    const key = fingerprint(item)
    if (seen.has(key)) return true
    seen.add(key)
    return false
  })
}
function cancels(value: unknown) {
  const cfg = map(value)
  return !!cfg.group && (cfg['cancel-in-progress'] === true || str(cfg['cancel-in-progress']).includes('${{'))
}
export function audit(w: Workflow) {
  const out: Finding[] = []
  if (!w.jobs.length) return out
  function add(rule: Rule, line: number, j?: Job, step?: number, fix = false) {
    out.push({ rule, severity: rules[rule][0], line, job: j?.id, step, fix })
  }
  const root = w.root
  const active = w.triggers.some(t => ['push', 'pull_request', 'pull_request_target'].includes(t))
  if (active && !cancels(root.concurrency) && !w.jobs.every(j => cancels(j.raw.concurrency)))
    add('concurrency', w.line(root.concurrency === undefined ? 'on' : 'concurrency'), undefined, undefined, root.concurrency === undefined)
  const perms = root.permissions
  if (perms == null || perms === 'write-all' || Object.values(map(perms)).includes('write'))
    add('permissions', w.line(perms == null ? 'jobs' : 'permissions'), undefined, undefined, perms === undefined)
  const push = map(map(root.on).push)
  if (w.triggers.includes('push') && !push.paths && !push['paths-ignore'] && !push.tags)
    add('paths', Object.hasOwn(map(root.on), 'push') ? w.line('on', 'push') : w.line('on'))
  for (const j of w.jobs) {
    const line = (...keys: (string | number)[]) => w.line('jobs', j.id, ...keys)
    const matrixLine = line('strategy', 'matrix')
    if (!j.raw.uses && j.raw['timeout-minutes'] == null) add('timeout', j.line, j, undefined, j.raw['timeout-minutes'] === undefined)
    if (active && j.matrix && j.runs.some(r => r.platform === 'mac' || r.platform === 'windows'))
      add('expensive', matrixLine, j)
    if (j.runs.length >= 16) add('explosion', matrixLine, j)
    if (repeats(j.runs.map(r => r.values)) >= 0) add('duplicate', matrixLine, j)
    const dup = repeats(j.steps.map(s => s.raw))
    if (dup >= 0) add('duplicate', j.steps[dup].line, j, dup)
    function checkPin(uses: string, n: number, i?: number) {
      if (/^(?!actions\/|github\/|\.\/|docker:\/\/).+@/i.test(uses) && !/@[0-9a-f]{40}$/i.test(uses)) add('pin', n, j, i)
    }
    if (j.raw.uses) checkPin(str(j.raw.uses), line('uses'))
    const cached = j.steps.some(s => /^actions\/cache(?:\/restore)?@/i.test(s.uses))
    const names = new Set<string>()
    j.steps.forEach((s, i) => {
      const cfg = map(s.raw.with)
      const at = (...keys: string[]) => line('steps', i, ...keys)
      const name = str(s.raw.name).trim()
      if (name && names.has(name)) add('duplicateName', at('name'), j, i)
      if (name) names.add(name)
      if (s.uses) checkPin(s.uses, at('uses'), i)
      if (/^actions\/checkout@/i.test(s.uses)) {
        if (cfg['fetch-depth'] === 0 || cfg['fetch-depth'] === '0') add('depth', at('with', 'fetch-depth'), j, i)
        const trusted = [s.raw.if, j.raw.if].some(v => /^(?:\$\{\{\s*)?github\.event\.pull_request\.head\.repo\.full_name\s*==\s*github\.repository(?:\s*\}\})?$/.test(str(v).trim()))
        const base = ['${{ github.sha }}', '${{ github.event.pull_request.base.sha }}'].includes(str(cfg.ref))
        if (w.triggers.includes('pull_request_target') && !trusted && !base)
          add('target', at('uses'), j, i)
      }
      const setup = /^actions\/setup-(node|python|go)@(.+)$/i.exec(s.uses)
      if (setup && !cached && !cfg.cache) {
        const go = setup[1].toLowerCase() === 'go'
        const auto = go && cfg.cache === undefined && /^v(?:[5-9]|\d{2,})\b/.test(setup[2])
        if (!auto) add('cache', at('uses'), j, i, !go && cfg.cache === undefined && (s.raw.with === undefined || object(s.raw.with)))
      }
      if (/(?:^|\n|&&|\|\||;)\s*npm\s+(?:install|i)(?=\s|$)/.test(s.run)) {
        add('npm', at('run'), j, i, /^npm install$/.test(s.run.trim()))
      }
    })
  }
  const rank = { HIGH: 0, MED: 1, LOW: 2 }
  return out.sort((a, b) => rank[a.severity] - rank[b.severity] || a.line - b.line)
}
