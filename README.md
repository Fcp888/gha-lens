# gha-lens

[![CI](https://github.com/Fcp888/gha-lens/actions/workflows/deploy-pages.yml/badge.svg?branch=main)](https://github.com/Fcp888/gha-lens/actions/workflows/deploy-pages.yml)
[![Live Demo](https://img.shields.io/badge/Live_Demo-GitHub_Pages-4f46e5)](https://fcp888.github.io/gha-lens/)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**100% offline GitHub Actions DAG visualizer, runner-minute waste auditor, and YAML patch diff generator.** Zero uploads, zero telemetry, zero server.

**100% 离线 GitHub Actions DAG 依赖图可视化、计费浪费审计与修复补丁生成器。** 私有仓库 YAML 不必上传给任何第三方网站，全程在浏览器内存中解析。

[在线体验 / Live Demo](https://fcp888.github.io/gha-lens/) · [中文说明](#中文说明) · [English](#english) · [MIT](LICENSE)

![gha-lens interactive DAG and cost-waste audit demo](docs/studio.png)

## 中文说明

打开页面默认加载 3 份示例工作流：`ci.yml`（刻意包含 `macos-latest` 3×3 矩阵放大、缺 `concurrency`、缺 `timeout-minutes`、未缓存 `npm install`、`fetch-depth: 0` 等 12 处典型问题）、`pages.yml`（干净示例）与 `release.yml`（多阶段 fan-in 发布 DAG）。

- **导入方式**：拖入单个或多个 `.yml` / `.yaml`、直接拖入整个 `.github/workflows/` 目录，或粘贴 YAML 源码（实时检查语法并提示行号，支持一键填入最简模板与 `Ctrl/Cmd + Enter` 分析）。
- **新手引导与空状态**：清空工作区后展示一句话说明、拖拽/粘贴入口与 3 份示例卡片（分别标注问题对照、最佳实践与多阶段发布场景）；默认加载 `ci.yml` 时也会展示通俗的图例、成本倍率结论与关键路径说明。
- **工作流总览（v1.2.0）**按每次触发的已知加权分钟排序，对比等时转用 Linux 的节省量、`HIGH` / `MED` 数量和调用关系。点击一行打开工作流。被调用工作流单独估算。
- **可复用工作流**支持从任务图或任务详情跳转到已加载的本地文件，再从调用方链接返回。PR 摘要和 HTML / JSON 报告会标明未加载的文件、缺少的 `workflow_call` 和循环调用。外部引用仅展示，不联网获取。
- **交互依赖图**：基于 `needs:` 构建拓扑分层 DAG，高亮关键路径与并行波次，展开 `strategy.matrix` 笛卡尔积（处理 `include` / `exclude`），显示 `1×` / `2×` / `10×` 计费倍率徽章与预估耗时（支持在「估算设置」中自定义假设），点击节点在详情中直接解释为什么处于关键路径或高倍率计费并可一键跳到修复补丁。
- **运行器成本明细**按加权分钟从高到低排列任务。每个条形表示任务占已知用量的比例，混合矩阵按平台分别计算。未知运行器和动态矩阵不计入加权分钟。
- **复制 Markdown PR 审计摘要**可将当前工作流的并行波次、等时转用 Linux 的预计节省量和全部 `HIGH` / `MED` 发现复制到剪贴板。复制失败时可下载 `.md` 文件。
- **依赖与步骤校验**会标出 `needs` 中不存在的任务 ID，并尝试给出编辑距离最近的候选项。同一任务中的重复步骤名标为 `LOW`。
- **审计规则（13 类）**按 `HIGH` / `MED` / `LOW` 分级定位行号，覆盖高成本运行器矩阵、未设 `cancel-in-progress` 并发组、缺 `timeout-minutes`、`npm install` 未改 `npm ci`、依赖未缓存、`fetch-depth: 0` 全历史检出、过宽或缺失 `permissions`、第三方 Action 未固定 SHA / 浮动分支、`pull_request_target` 检出风险等。
- **安全修复补丁**：在「修复补丁」页查看统一 diff，重新解析校验生成后的 YAML 合法性，支持复制或导出 `.patch` / `.yml` / JSON / 独立离线 HTML 审计报告。
- **隐私与限制**：生产构建注入严格 CSP（`connect-src 'none'`），只加载同源静态资源；计费倍率为公开标准运行器的示意值（Linux `1×`、Windows `2×`、macOS `10×`），实际账单以 GitHub 官方最新定价为准；自动补丁不保证原样保留复杂 YAML 锚点或注释，应用前请复核 diff。

## English

Drop one or more workflow YAML files (or an entire `.github/workflows/` folder), or paste raw YAML. Everything parses and runs in browser memory with a production `connect-src 'none'` CSP.

- **All workflows (v1.2.0)** ranks files by known weighted minutes per trigger. Compare equal-duration Linux savings, `HIGH` / `MED` counts and call badges, then select a row to open it. Each callee is priced separately.
- **Reusable workflows** link job-level `uses: ./.github/workflows/check.yml` to loaded files from the DAG and Inspector. Follow a caller link back to its job. PR summaries and HTML / JSON reports flag unloaded targets, missing `workflow_call` triggers and cycles. External references are displayed without fetching them.
- **Interactive DAG & matrix expansion**: Parses `needs:` graphs (safely flagging cycles), computes topological parallel waves and critical path, expands `strategy.matrix` (`include`/`exclude`), and displays illustrative standard runner multipliers (Linux `1×`, Windows `2×`, macOS `10×` — customizable in Estimation settings).
- **Runner Cost Breakdown** ranks jobs by their share of known weighted minutes. Mixed matrices use each platform’s multiplier. Unknown runners and dynamic matrices are excluded from the cost estimate.
- **Copy Markdown PR Audit Summary** copies the selected workflow’s DAG waves, potential savings at equal duration on Linux, and all `HIGH` / `MED` findings. A `.md` download is available if clipboard access fails.
- **Dependency and step checks** flag unknown `needs` IDs with the closest available suggestion by Levenshtein distance and mark repeated step names within a job as `LOW`.
- **Actionable cost & hygiene audit** provides line-numbered `HIGH` / `MED` / `LOW` findings covering missing `concurrency` cancellation, missing `timeout-minutes`, uncached setup steps, raw `npm install`, expensive matrix runners, `fetch-depth: 0`, broad/missing `permissions`, unpinned action refs, and unsafe `pull_request_target` patterns.
- **Inspectable YAML patches & reports**: Preview unified diffs for deterministic fixes, re-parse patched YAML to verify validity, download `.patch` / `.yml`, or export JSON and standalone offline HTML reports.
- **Limits**: Runner multipliers are illustrative assumptions and may differ by GitHub plan or policy changes. Generated YAML patches do not guarantee preservation of complex YAML anchors or comments — review diffs before committing.

## Development / 本地开发

```sh
npm ci
npm run dev
npx tsc --noEmit
npm test
npm run build
npm run preview
```

Tests cover workflow parsing, dependency checks, reusable calls, matrix expansion, cost rankings, report escaping, all audit rules, patch validity, friendly error hints, and bilingual UI flows.

## Architecture / 目录结构

```text
src/
  App.tsx          Main layout, empty landing guide, paste/rates/export modals
  Graph.tsx        Interactive SVG DAG, legend, matrix expansion, call badges
  CostChart.tsx    Runner cost breakdown chart & workspace overview leaderboard
  Panels.tsx       Findings list, patch diff, source viewer, job inspector
  demo.ts          Built-in sample workflows, descriptions & starter template
  style.css        Responsive layout (zero overflow down to 390×844)
  lib/
    workflow.ts    YAML parser, matrix expansion, needs validation & DAG layout
    costs.ts       Runner multiplier defaults, costBreakdown & estimate
    workspace.ts   Reusable workflow linking, cycle detection & overview ranking
    auditor.ts     13 audit rules with title, plain-language meaning & fix tips
    patcher.ts     Verified deterministic YAML patch & unified diff generator
    report.ts      Diagnostic hints, Markdown PR summary & HTML/JSON reports
    input.ts       Safe path checks & drag-and-drop file/folder ingestion
scripts/
  check-build.mjs  Production dist smoke test (CSP, relative assets, DOM)
```

[MIT](LICENSE) © Fcp888
