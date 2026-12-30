import { Plugin } from 'vite'

type Replacement = {
  from: string
  to: string
}

type ModuleRewrite = {
  moduleSuffix: string
  replacements: Replacement[]
}

// The QBTC network is a set of constants spread over the SDK packages and one
// local file, with no runtime switch. Each entry names the module that owns a
// constant and the exact text to swap, so a renamed or reworded constant fails
// the build instead of leaving a mainnet value in a testnet artifact.
const moduleRewrites: ModuleRewrite[] = [
  {
    moduleSuffix:
      '/@vultisig/core-chain/dist/chains/cosmos/qbtc/tendermintRpcUrl.js',
    replacements: [
      {
        from: "'https://rest.qbtc.net'",
        to: "'https://rest.qbtc.net/testnet'",
      },
      {
        from: "'https://rpc.qbtc.net'",
        to: "'https://rpc.qbtc.net/testnet'",
      },
    ],
  },
  {
    moduleSuffix:
      '/@vultisig/core-chain/dist/chains/cosmos/qbtc/claim/proofService.js',
    replacements: [
      {
        from: "'https://proof-service.qbtc.net'",
        to: "'https://proof-service.qbtc.net/testnet'",
      },
    ],
  },
  {
    moduleSuffix: '/@vultisig/core-mpc/dist/chains/cosmos/qbtc/QBTCTx.js',
    replacements: [
      {
        from: "export const qbtcChainID = 'qbtc-1'",
        to: "export const qbtcChainID = 'qbtc'",
      },
    ],
  },
  {
    moduleSuffix: '/core/ui/qbtc/dapp/qbtcDirectConstants.ts',
    replacements: [
      {
        from: "export const qbtcChainId = 'qbtc-1'",
        to: "export const qbtcChainId = 'qbtc'",
      },
      // The testnet runs under the ID mainnet retired, so the refused ID
      // becomes mainnet's: a testnet build must not sign for `qbtc-1`.
      {
        from: "export const retiredQbtcChainId = 'qbtc'",
        to: "export const retiredQbtcChainId = 'qbtc-1'",
      },
    ],
  },
]

// `@vultisig/sdk` ships as minified chunks with its own inlined copies of the
// same constants. Chunk names are hashed and only one of them holds QBTC code,
// so these are swapped wherever they appear; `finish-qbtc-testnet-build.mjs`
// is what proves no mainnet value survived.
const sdkBundleMarker = '/@vultisig/sdk/dist/'
const sdkBundleReplacements: Replacement[] = [
  {
    from: '"https://rest.qbtc.net"',
    to: '"https://rest.qbtc.net/testnet"',
  },
  { from: '"qbtc-1"', to: '"qbtc"' },
]

const countOccurrences = (code: string, text: string) =>
  code.split(text).length - 1

/**
 * Points every QBTC constant at the testnet (`/testnet` hosts, chain ID
 * `qbtc`) while the modules that own them are bundled. The build fails if a
 * constant is not found exactly once, so the artifact is never half mainnet.
 */
export const qbtcTestnetVitePlugin = (): Plugin => ({
  name: 'vultisig:qbtc-testnet',
  enforce: 'pre',
  transform(code, id) {
    const normalizedId = id.replace(/\\/g, '/').replace(/\?.*$/, '')

    if (normalizedId.includes(sdkBundleMarker)) {
      const rewritten = sdkBundleReplacements.reduce(
        (current, { from, to }) => current.replaceAll(from, to),
        code
      )
      return rewritten === code ? null : { code: rewritten, map: null }
    }

    const rewrite = moduleRewrites.find(({ moduleSuffix }) =>
      normalizedId.endsWith(moduleSuffix)
    )
    if (!rewrite) return null

    const rewritten = rewrite.replacements.reduce((current, { from, to }) => {
      const occurrences = countOccurrences(current, from)
      if (occurrences !== 1) {
        this.error(
          `QBTC testnet build: expected ${from} once in ${rewrite.moduleSuffix}, found it ${occurrences} times. Update qbtcTestnetVitePlugin to match the new source.`
        )
      }
      return current.replace(from, to)
    }, code)

    return { code: rewritten, map: null }
  },
})
