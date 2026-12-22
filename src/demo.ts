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

