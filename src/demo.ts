export const demoMeta: Record<string, { tagZh: string; tagEn: string; zh: string; en: string }> = {
  'ci.yml': {
    tagZh: '问题对照 · 12 处',
    tagEn: 'Issues demo · 12',
    zh: '刻意包含 macOS 3×3 矩阵放大（10× 倍率）、缺超时、缺并发取消、未缓存 npm install 等典型隐患。',
    en: 'Intentionally includes a 3×3 macOS matrix (10× billing), missing timeouts, no cancel-in-progress, and uncached npm install.'
  },
  'pages.yml': {
    tagZh: '最佳实践 · 0 处',
    tagEn: 'Clean demo · 0',
    zh: '最小权限、并发取消、npm 缓存与路径过滤齐备的干净部署工作流，可作为模板参考。',
    en: 'Clean deployment workflow with least-privilege permissions, concurrency cancellation, npm cache, and path filters.'
  },
  'release.yml': {
    tagZh: '多阶段发布',
    tagEn: 'Multi-stage release',
    zh: '演示 include/exclude 混合系统矩阵、多阶段 fan-in 依赖以及 workflow_call 可复用工作流调用。',
    en: 'Shows mixed-OS matrix include/exclude rules, multi-stage fan-in DAG, and reusable workflow_call references.'
  }
}

export const starterWorkflow = `name: CI
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
concurrency:
  group: \${{ github.workflow }}-\${{ github.ref }}
  cancel-in-progress: true
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm test
`

export const demos = [
  {file:'ci.yml',source:`name: Continuous Integration
on: [push, pull_request]
permissions: write-all

jobs:
  prepare:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm install
      - run: npm run validate

  lint:
    needs: prepare
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm run lint

  test:
    needs: prepare
    runs-on: macos-latest
    strategy:
      fail-fast: false
      matrix:
        node: [20, 22, 24]
        suite: [unit, integration, e2e]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: \${{ matrix.node }}
      - run: npm install
      - run: npm run test:\${{ matrix.suite }}

  build:
    needs: prepare
    runs-on: windows-latest
    timeout-minutes: 20
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm run build

  report:
    needs: [lint, test, build]
    if: always()
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: acme-labs/ci-summary@main
        with:
          results: \${{ toJSON(needs) }}
`},
  {file:'pages.yml',source:`name: Deploy Pages
on:
  push:
    branches: [main]
    paths: ['docs/**', '.github/workflows/pages.yml']
permissions:
  contents: read
concurrency:
  group: docs-\${{ github.ref }}
  cancel-in-progress: true
jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run docs
      - uses: actions/upload-pages-artifact@v3
        with:
          path: dist
  deploy:
    needs: build
    runs-on: ubuntu-latest
    timeout-minutes: 10
    environment: github-pages
    permissions:
      pages: write
      id-token: write
    steps:
      - uses: actions/deploy-pages@v4
`},
  {file:'release.yml',source:`name: Release Pipeline
on:
  workflow_call:
  workflow_dispatch:
permissions:
  contents: read
jobs:
  verify:
    uses: ./.github/workflows/verify.yml
  package:
    needs: verify
    runs-on: \${{ matrix.os }}
    timeout-minutes: 25
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest]
        target: [x64, arm64]
        exclude:
          - os: windows-latest
            target: arm64
        include:
          - os: macos-latest
            target: arm64
    steps:
      - uses: actions/checkout@v4
      - run: npm ci
      - run: npm run bundle -- --arch \${{ matrix.target }}
      - uses: actions/upload-artifact@v4
        with:
          name: \${{ matrix.os }}-\${{ matrix.target }}
          path: dist
  notes:
    needs: verify
    runs-on: ubuntu-latest
    timeout-minutes: 5
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 0
      - run: git log -10 --pretty=oneline >> "$GITHUB_STEP_SUMMARY"
  publish:
    needs: [package, notes]
    permissions:
      contents: write
    uses: ./.github/workflows/publish.yml
`}
]

