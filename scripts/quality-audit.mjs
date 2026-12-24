/**
 * `quality:audit` gate (invoked from `quality:health`).
 *
 * Advisory suppressions are declared here — with dependency path, rationale,
 * owner, and a review-by date — instead of as bare `--ignore` flags in
 * package.json, which is JSON and cannot carry that context. Every entry must
 * justify why the advisory is tolerated; if one cannot, delete it and upgrade
 * or remediate the affected transitive dependency instead.
 *
 * A suppression whose `reviewBy` date has passed is surfaced as a warning so
 * stale exceptions get revisited rather than silently lingering. Flip the
 * warning to a hard failure if the team wants a strict expiry gate.
 *
 * Run: `node scripts/quality-audit.mjs` (add `--print` to only echo the
 * resolved command without contacting the registry).
 */
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

/**
 * @typedef {Object} AuditSuppression
 * @property {number} id        npm-audit advisory id passed to `--ignore`
 * @property {string} advisory  upstream GHSA identifier (or "unknown")
 * @property {string} package   affected transitive package
 * @property {string} path      dependency path that pulls it in
 * @property {string} reason    why the advisory is tolerated here
 * @property {string} owner     team/person accountable for the exception
 * @property {string} reviewBy  YYYY-MM-DD date to re-evaluate the suppression
 */

/** @type {AuditSuppression[]} */
const suppressions = [
  {
    id: 1103747,
    advisory: 'GHSA-3gc7-fjrx-p6mg',
    package: 'bigint-buffer',
    path: '@solana/buffer-layout-utils > bigint-buffer',
    reason:
      'Buffer overflow via toBigIntLE() in bigint-buffer (<=1.1.5), a transitive dep pulled in through the Solana SDK (@solana/spl-token > @solana/buffer-layout-utils). The package is unmaintained and 1.1.5 (2022) is still its latest release, so there is no fixed version to upgrade to; @solana/buffer-layout-utils 0.3.0 is also still the latest. Inherited from #4352; re-checked for #5087, suppression retained until a maintained replacement is available upstream.',
    owner: 'vultisig/windows',
    reviewBy: '2027-01-01',
  },
  {
    id: 1240992,
    advisory: 'GHSA-vfj7-8cjw-p6xm',
    package: 'braces',
    path: 'vite-plugin-static-copy > chokidar > braces; fast-glob > micromatch > braces; markdownlint-cli2 > micromatch > braces',
    reason:
      'Stack-exhaustion denial of service when braces expands deeply nested patterns (<=3.0.3). It is only reachable through build and lint tooling (vite-plugin-static-copy, fast-glob, markdownlint-cli2) over glob patterns this repo controls, and is never bundled into the shipped desktop or extension runtime. The advisory has no patched version (first_patched_version is null) and 3.0.3 is the latest braces release, so there is nothing to upgrade to; suppression retained until upstream publishes a fix.',
    owner: 'vultisig/windows',
    reviewBy: '2027-01-01',
  },
  {
    id: 1243066,
    advisory: 'GHSA-mrhx-c7xc-m3w5',
    package: 'zod',
    path: 'eslint-plugin-react-compiler > zod; @ton/ton > zod',
    reason:
      'Memory exhaustion when zod validates oversized constrained collections. The 3.x line (3.25.76) is the latest and has no patched release; the fix exists only in 4.6.6+, whose API drops z.function().args that eslint-plugin-react-compiler relies on, so forcing 4.x breaks lint. Direct zod usage in this repo is already on 4.6.7+. The 3.x copies validate only lint config and TON SDK responses, never untrusted bulk input.',
    owner: 'vultisig/windows',
    reviewBy: '2027-01-01',
  },
  {
    id: 1247710,
    advisory: 'GHSA-fc5q-39xc-vjpf',
    package: 'picomatch',
    path: 'dependency-cruiser > picomatch; knip > picomatch; micromatch > picomatch',
    reason:
      'ReDoS through single-branch repeated extglobs in picomatch (<=4.0.7). It is only reachable through build, lint and quality tooling (dependency-cruiser, knip, micromatch) matching glob patterns this repo controls, and is never bundled into the shipped desktop or extension runtime. The advisory has no patched version (first_patched_version is null) and 4.0.7 is the latest picomatch release, so there is nothing to upgrade to; suppression retained until upstream publishes a fix.',
    owner: 'vultisig/windows',
    reviewBy: '2027-01-01',
  },
  // cheerio 1.2.0 still depends on domutils 3.x; 4.x is ESM-only and breaks
  // css-select's adapter (adapter.isTag). No 3.x patch exists.
  ...[
    [1254456, 'GHSA-42h4-gpjh-8xhf'],
    [1254538, 'GHSA-67qx-9g9r-35qr'],
  ].map(([id, advisory]) => ({
    id,
    advisory,
    package: 'domutils',
    path: 'markdown-link-check > markdown-link-extractor > html-link-extractor > cheerio > domutils',
    reason:
      'Denial-of-service issues in domutils (<=4.0.2). The patched releases are 4.1.0+, but cheerio 1.2.0 (latest) depends on domutils ^3.2.2 and css-select 5.x, and a root domutils 4.1.2 resolution breaks markdown-link-check with "adapter.isTag is not a function". There is no patched 3.x release. cheerio is pulled only by markdown-link-check for repo Markdown, never by the shipped desktop or extension runtime, and the docs checker parses repository files rather than untrusted HTML or feeds. Suppress until cheerio publishes a release that depends on patched domutils.',
    owner: 'vultisig/windows',
    reviewBy: '2027-04-01',
  })),
  {
    id: 1251581,
    advisory: 'GHSA-w3gc-668g-rf8f',
    package: 'cross-spawn',
    path: 'eslint > cross-spawn; cross-env > cross-spawn; execa > cross-spawn; foreground-child > cross-spawn; npm-run-all2 > cross-spawn',
    reason:
      'Command injection on Windows when the spawned command is not a plain program name or path (<7.1.1). Only dev and lint tooling pulls it in, running commands this repo controls; nothing in the shipped desktop or extension runtime depends on it. The fixed 7.1.1 (2026-11-28) is inside the 14-day dependency cooldown, so the cross-spawn resolution moves to 7.1.1 once it clears.',
    owner: 'vultisig/windows',
    reviewBy: '2026-12-12',
  },
  // tar 8.x-only advisories — see shared reason on the first entry.
  // node-gyp 13.x still requires tar ^7.5.x and pipelines extract() as a stream.
  ...[
    [1251052, 'GHSA-25mm-r35j-6hgm'],
    [1251100, 'GHSA-mhqm-9wj8-w7r4'],
    [1251101, 'GHSA-jmj2-9c5q-vw73'],
    [1251102, 'GHSA-hqgx-p3r3-2cfg'],
    [1251103, 'GHSA-gvrf-jx37-rjv5'],
    [1251104, 'GHSA-6wwr-g865-f46r'],
    [1251105, 'GHSA-4pf9-5fpx-xmr6'],
    [1251106, 'GHSA-3wwj-8j6r-q339'],
    [1251107, 'GHSA-98v3-7xjr-fg83'],
    [1251110, 'GHSA-wpwg-r92p-fjjh'],
    [1251111, 'GHSA-rgjp-p5j7-w36x'],
    [1251112, 'GHSA-qv2w-fc3h-pm27'],
    [1251114, 'GHSA-mpg7-vg3p-wc3m'],
    [1251115, 'GHSA-ffhw-4r4q-5cwv'],
    [1251116, 'GHSA-7c32-79xj-j3jp'],
    [1251117, 'GHSA-72fp-85cc-g945'],
    [1251319, 'GHSA-xm6h-2993-3ch9'],
    [1251320, 'GHSA-9hmx-4f52-v64x'],
    [1251643, 'GHSA-9239-v992-p74f'],
    [1251785, 'GHSA-5qxq-cgm8-6j7r'],
    [1251786, 'GHSA-343g-5v7x-x325'],
  ].map(([id, advisory]) => ({
    id,
    advisory,
    package: 'tar',
    path: 'node-gyp > tar',
    reason:
      'Patched only in tar 8.x. node-gyp 13.x (pulled by native optional deps such as fsevents/bufferutil) declares tar ^7.5.x and pipelines tar.extract() as a writable stream when downloading Node headers without a local tarball; tar 8 returns a Promise from extract() when no file/input is set, so a root tar 8 resolution breaks uncached header installs (and Yarn quarantines tar 8.0.5). Pinned to 7.5.24 (latest 7.x) for #5358; suppress until node-gyp accepts tar 8.',
    owner: 'vultisig/windows',
    reviewBy: '2027-04-01',
  })),
]

const args = [
  'npm',
  'audit',
  '--recursive',
  '--all',
  '--severity',
  'high',
  ...suppressions.flatMap(({ id }) => ['--ignore', String(id)]),
]

const socketTimeoutPattern = /RequestError: Timeout awaiting 'socket' for \d+ms/
const retryDelaysMs = [2_000, 15_000, 45_000, 90_000]
const isMain = fileURLToPath(import.meta.url) === process.argv[1]

/**
 * Warns about suppressions past their review-by date. Only run when this
 * file is the entry point, so importing it never prints date-dependent
 * output.
 */
function warnAboutExpiredSuppressions() {
  const today = new Date().toISOString().slice(0, 10)
  for (const { id, package: pkg, reviewBy } of suppressions) {
    if (reviewBy < today) {
      console.warn(
        `⚠ audit suppression ${id} (${pkg}) is past its review-by date ${reviewBy} — re-evaluate or upgrade the dependency.`
      )
    }
  }
}

if (isMain) {
  warnAboutExpiredSuppressions()

  if (process.argv.includes('--print')) {
    console.log(`yarn ${args.join(' ')}`)
  } else {
    try {
      await runAudit()
    } catch (error) {
      console.error(error.message)
      process.exitCode = error.status ?? 1
    }
  }
}

export async function runAudit({
  run = spawnSync,
  wait = milliseconds =>
    new Promise(resolve => setTimeout(resolve, milliseconds)),
  stdout = process.stdout,
  stderr = process.stderr,
} = {}) {
  const yarn = process.platform === 'win32' ? 'yarn.cmd' : 'yarn'

  const maxAttempts = retryDelaysMs.length + 1
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const result = run(yarn, args, {
      encoding: 'utf8',
      maxBuffer: 16 * 1024 * 1024,
    })
    if (result.stdout) stdout.write(result.stdout)
    if (result.stderr) stderr.write(result.stderr)
    if (result.error) throw result.error
    if (result.status === 0) return

    const output = `${result.stdout ?? ''}\n${result.stderr ?? ''}`
    const shouldRetry =
      attempt < maxAttempts && socketTimeoutPattern.test(output)
    if (!shouldRetry) {
      const error = new Error(
        `yarn quality:audit exited with code ${result.status}`
      )
      error.status = result.status ?? 1
      throw error
    }

    const retryDelayMs = retryDelaysMs[attempt - 1]
    stderr.write(
      `Transient Yarn registry socket timeout; retrying audit in ${retryDelayMs / 1_000} seconds (attempt ${attempt + 1}/${maxAttempts}).\n`
    )
    await wait(retryDelayMs)
  }
}
