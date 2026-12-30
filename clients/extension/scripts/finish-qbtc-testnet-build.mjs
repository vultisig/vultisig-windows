import { readdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// Runs after a `VULTISIG_QBTC_NETWORK=testnet` build. It refuses an artifact
// that still talks to QBTC mainnet, then labels the manifest so the build can
// be told apart from the store extension on chrome://extensions.
const currentDir = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.resolve(currentDir, '..', 'dist')
const label = 'QBTC testnet'
const nameSuffix = ` (${label})`

const mainnetPatterns = [
  { name: 'mainnet chain ID', pattern: /["'`]qbtc-1["'`]/g, allowed: 1 },
  {
    name: 'mainnet REST, RPC or proof host',
    pattern: /https:\/\/(?:rest|rpc|proof-service)\.qbtc\.net(?!\/testnet)/g,
    allowed: 0,
  },
]

const listJsFiles = async directory => {
  const entries = await readdir(directory, { withFileTypes: true })
  const nested = await Promise.all(
    entries.map(entry => {
      const entryPath = path.resolve(directory, entry.name)
      if (entry.isDirectory()) return listJsFiles(entryPath)
      return entry.name.endsWith('.js') ? [entryPath] : []
    })
  )
  return nested.flat()
}

const files = await listJsFiles(distDir)
const sources = await Promise.all(
  files.map(async file => ({
    file: path.relative(distDir, file),
    source: await readFile(file, 'utf8'),
  }))
)

// A text search of the bundle, not a check on a URL someone supplied.
const testnetRestPattern = /https:\/\/rest\.qbtc\.net\/testnet/
const testnetFiles = sources.filter(({ source }) =>
  testnetRestPattern.test(source)
)
if (testnetFiles.length === 0) {
  throw new Error(
    'No file in dist uses https://rest.qbtc.net/testnet. Build with VULTISIG_QBTC_NETWORK=testnet first.'
  )
}

// The only `qbtc-1` a testnet build may keep is the chain ID it refuses to
// sign for (`retiredQbtcChainId`), once per file that bundles it.
const offenders = sources.flatMap(({ file, source }) =>
  mainnetPatterns.flatMap(({ name, pattern, allowed }) => {
    const count = [...source.matchAll(pattern)].length
    return count > allowed ? [`${file}: ${name} x${count}`] : []
  })
)
if (offenders.length > 0) {
  throw new Error(
    `The QBTC testnet build still holds mainnet values:\n${offenders.join('\n')}`
  )
}

const manifestPath = path.resolve(distDir, 'manifest.json')
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
const labeledManifest = {
  ...manifest,
  name: manifest.name.endsWith(nameSuffix)
    ? manifest.name
    : `${manifest.name}${nameSuffix}`,
  version_name: `${manifest.version} ${label}`,
}
await writeFile(manifestPath, `${JSON.stringify(labeledManifest, null, 2)}\n`)

console.log(
  `QBTC testnet build OK: ${testnetFiles.length} file(s) use the testnet hosts, none use mainnet. Manifest name: "${labeledManifest.name}".`
)
