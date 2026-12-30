import {
  qbtcBech32Prefix,
  qbtcChainId,
  retiredQbtcChainId,
} from '@core/ui/qbtc/dapp/qbtcDirectConstants'
import { ChainInfo } from '@keplr-wallet/types'

/**
 * Whether suggested chain info claims to be QBTC under any ID other than the
 * one supported natively. Suggested chains get a secp256k1 key, but QBTC
 * addresses come from the vault's ML-DSA key, so registering one would show a
 * `qbtc1…` address the vault can't spend from.
 */
export const isUnsupportedQbtcChain = ({
  chainId,
  bech32Config,
}: Pick<ChainInfo, 'chainId' | 'bech32Config'>): boolean =>
  chainId !== qbtcChainId &&
  (chainId === retiredQbtcChainId ||
    bech32Config?.bech32PrefixAccAddr.toLowerCase() === qbtcBech32Prefix)
