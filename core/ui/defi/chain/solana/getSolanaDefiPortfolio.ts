import { fromChainAmount } from '@vultisig/core-chain/amount/fromChainAmount'
import { Chain } from '@vultisig/core-chain/Chain'
import { kaminoShareToTokenValue } from '@vultisig/core-chain/chains/solana/kamino/amount'
import { KaminoVaultInfo } from '@vultisig/core-chain/chains/solana/kamino/models'
import { SolanaStakeAccount } from '@vultisig/core-chain/chains/solana/staking/models/stakeAccount'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { coinKeyToString } from '@vultisig/core-chain/coin/Coin'

import { kaminoEarnPositionId } from './kamino/positionId'
import { KaminoOwnedPosition } from './kamino/queries/useKaminoPositionsQuery'
import { kaminoUnderlyingCoin } from './kamino/underlyingCoin'

type GetSolanaDefiPortfolioInput = {
  stakeAccounts: SolanaStakeAccount[] | undefined
  kaminoVaults: KaminoVaultInfo[] | undefined
  /** The owner's Kamino positions, keyed by vault address. */
  kaminoPositions:
    | Record<string, Pick<KaminoOwnedPosition, 'shares'>>
    | undefined
  /** Fiat prices keyed by `coinKeyToString`, covering SOL and the vaults' underlying coins. */
  prices: Record<string, number> | undefined
  selectedPositionIds: string[]
}

/** The Solana DeFi chain's fiat total and how many positions hold a balance. */
export type SolanaDefiPortfolio = {
  totalFiat: number
  positionsWithBalanceCount: number
}

const priceOf = (
  prices: Record<string, number> | undefined,
  coin: { chain: Chain; id?: string }
) => prices?.[coinKeyToString({ chain: coin.chain, id: coin.id })]

/**
 * Sums every position the Solana DeFi page lists: native stake accounts with a
 * delegation, plus the Kamino Earn vaults the user has enabled. A Kamino
 * position is valued the same way its Earn card values it — share balance ×
 * `tokensPerShare` × the underlying coin's price — so the header and the cards
 * always agree. A source that has not loaded, or a coin without a price,
 * contributes nothing rather than blocking the rest.
 */
export const getSolanaDefiPortfolio = ({
  stakeAccounts,
  kaminoVaults,
  kaminoPositions,
  prices,
  selectedPositionIds,
}: GetSolanaDefiPortfolioInput): SolanaDefiPortfolio => {
  const delegatedAccounts = (stakeAccounts ?? []).flatMap(({ delegation }) =>
    delegation ? [delegation] : []
  )
  const stakedLamports = delegatedAccounts.reduce(
    (total, { stake }) => total + stake,
    0n
  )
  const solPrice = priceOf(prices, { chain: Chain.Solana })
  const stakeFiat =
    solPrice === undefined
      ? 0
      : fromChainAmount(stakedLamports, chainFeeCoin[Chain.Solana].decimals) *
        solPrice

  const selected = new Set(selectedPositionIds)
  const kaminoHoldings = (kaminoVaults ?? []).flatMap(info => {
    const { address } = info.descriptor
    if (!selected.has(kaminoEarnPositionId(address))) return []

    const position = kaminoPositions?.[address]
    if (!position) return []

    const coin = kaminoUnderlyingCoin(info.descriptor)
    const value = kaminoShareToTokenValue({
      shares: position.shares.total,
      tokensPerShare: info.tokensPerShare,
      tokenDecimals: coin.decimals,
    })
    if (!value || value.baseUnits <= 0n) return []

    const price = priceOf(prices, coin)
    const fiat =
      price === undefined
        ? 0
        : fromChainAmount(value.baseUnits, value.decimals) * price

    return [fiat]
  })

  return {
    totalFiat: stakeFiat + kaminoHoldings.reduce((sum, fiat) => sum + fiat, 0),
    positionsWithBalanceCount: delegatedAccounts.length + kaminoHoldings.length,
  }
}
