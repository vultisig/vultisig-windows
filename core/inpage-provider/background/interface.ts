import { VaultAppSession } from '@core/extension/storage/appSessions'
import { KeplrSuggestedChainsRecord } from '@core/extension/storage/keplrSuggestedChains'
import { VaultExport } from '@core/ui/vault/export/core'
import { ChainInfo } from '@keplr-wallet/types'
import {
  Chain,
  CosmosChain,
  EvmChain,
  OtherChain,
} from '@vultisig/core-chain/Chain'
import { ChainOfKind } from '@vultisig/core-chain/ChainKind'
import { CoinKey, CoinMetadata, Token } from '@vultisig/core-chain/coin/Coin'
import { ChainWithTokenMetadataDiscovery } from '@vultisig/core-chain/coin/token/metadata/chains'
import { Method } from '@vultisig/lib-utils/types/Method'

import { ActiveChainKind } from '../chain'

type GetAppChainMethod<K extends ActiveChainKind = ActiveChainKind> = Method<
  { chainKind: K },
  ChainOfKind<K>
>

export type SetAppChainInput = {
  [K in ActiveChainKind]: { [P in K]: ChainOfKind<P> }
}[ActiveChainKind]

export type GetAccountInput = {
  chain: Chain
  /**
   * Echoed back from the grantVaultAccess popup response on the immediate
   * follow-up call. Its presence signals a grant just happened so background
   * authorization tolerates the post-write storage race (#3973); its contents
   * are not trusted — authorization is always re-derived from storage against
   * the trusted request origin.
   */
  appSession?: VaultAppSession
}

type BroadcastTxChain = CosmosChain | OtherChain.QBTC

export type SuiExecuteTransactionOutput = {
  digest: string
  /** Base64 effects BCS, or `''` when the execute response is unavailable. */
  effects: string
}

/**
 * Methods the inpage provider can call on the background. Pages can post
 * these directly, so anything that needs user approval must open its popup
 * from the resolver rather than rely on the inpage provider.
 */
export type BackgroundInterface = {
  getAppChainId: Method<{ chainKind: ActiveChainKind }, string>
  setAppChain: Method<SetAppChainInput>
  getAppChain: GetAppChainMethod
  getEvmSigningChain: Method<{ account: string }, EvmChain>
  getAccount: Method<GetAccountInput, { address: string; publicKey: string }>
  signOut: Method<{}>
  hasAppSession: Method<{}, boolean>
  evmClientRequest: Method<{ method: string; params?: unknown[] }, unknown>
  exportVault: Method<{}, VaultExport>
  getTx: Method<{ chain: Chain; hash: string }, unknown>
  broadcastTx: Method<
    { chain: BroadcastTxChain; txBytes: string },
    { txHash: string }
  >
  suiBuildTransaction: Method<
    { transactionJson: string; sender: string },
    { transactionBytes: string }
  >
  suiExecuteTransaction: Method<
    { transactionBytes: string; signature: string },
    SuiExecuteTransactionOutput
  >
  getTokenMetadata: Method<
    Token<CoinKey<ChainWithTokenMetadataDiscovery>>,
    CoinMetadata
  >
  getIsWalletPrioritized: Method<{}, boolean>
  hasChainInVault: Method<{ chain: Chain }, boolean>
  getKeplrSuggestedChains: Method<{}, KeplrSuggestedChainsRecord>
  suggestKeplrChain: Method<{ chainInfo: ChainInfo }>
}

export type BackgroundMethod = keyof BackgroundInterface

export const authorizedBackgroundMethods = [
  'getAccount',
  'setAppChain',
  'exportVault',
] as const satisfies readonly BackgroundMethod[]

export type AuthorizedBackgroundMethod =
  (typeof authorizedBackgroundMethods)[number]
