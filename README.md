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

- **导入方式**：拖入单个或多个 `.yml` / `.yaml`、直接拖入整个 `.github/workflows/` 目录，或粘贴 YAML 源码。
- **交互依赖图**：基于 `needs:` 构建拓扑分层 DAG，高亮关键路径与并行波次，展开 `strategy.matrix` 笛卡尔积（处理 `include` / `exclude`），显示 `1×` / `2×` / `10×` 计费倍率徽章与预估耗时（支持在「估算设置」中自定义假设）。
- **审计规则（12 类）**：`HIGH` / `MED` / `LOW` 分级定位精确行号——高成本运行器矩阵、未设 `cancel-in-progress` 并发组、缺 `timeout-minutes`、`npm install` 未改 `npm ci`、依赖未缓存、`fetch-depth: 0` 全历史检出、过宽或缺失 `permissions`、第三方 Action 未固定 SHA / 浮动分支、`pull_request_target` 检出风险等。
- **安全修复补丁**：在「修复补丁」页查看统一 diff，重新解析校验生成后的 YAML 合法性，支持复制或导出 `.patch` / `.yml` / JSON / 独立离线 HTML 审计报告。
- **隐私与限制**：生产构建注入严格 CSP（`connect-src 'none'`），只加载同源静态资源；计费倍率为公开标准运行器的示意值（Linux `1×`、Windows `2×`、macOS `10×`），实际账单以 GitHub 官方最新定价为准；自动补丁不保证原样保留复杂 YAML 锚点或注释，应用前请复核 diff。

## English

Drop one or more workflow YAML files (or an entire `.github/workflows/` folder), or paste raw YAML. Everything parses and runs in browser memory with a production `connect-src 'none'` CSP.

- **Interactive DAG & matrix expansion**: Parses `needs:` graphs (safely flagging cycles), computes topological parallel waves and critical path, expands `strategy.matrix` (`include`/`exclude`), and displays illustrative standard runner multipliers (Linux `1×`, Windows `2×`, macOS `10×` — customizable in Estimation settings).
- **Actionable cost & hygiene audit**: Exact line-numbered `HIGH` / `MED` / `LOW` findings covering missing `concurrency` cancellation, missing `timeout-minutes`, uncached setup steps, raw `npm install`, expensive matrix runners, `fetch-depth: 0`, broad/missing `permissions`, unpinned action refs, and unsafe `pull_request_target` patterns.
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

Tests cover workflow parsing, cycle detection, matrix expansion, all audit rules, clean-workflow zero false positives, patch re-parse validity, and bilingual UI flows (`40/40` passing).

[MIT](LICENSE) © Fcp888
