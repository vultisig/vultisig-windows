import { Chain } from '@vultisig/core-chain/Chain'
import { Coin, coinKeyToString } from '@vultisig/core-chain/coin/Coin'
import { sum } from '@vultisig/lib-utils/array/sum'

import {
  DefiPosition,
  isDefiPositionSelected,
  LpSupportedChain,
} from '../../../storage/defiPositions'
import { mayaCoin, runeCoin } from '../queries/tokens'
import { DefiChainPositions } from '../queries/types'
import { aggregateDefiPositions } from './defiPositionAggregator'

/** A liquidity pool position with its redeemable base-asset and pool-asset amounts. */
export type LpPositionAmounts = {
  position: DefiPosition
  /** Redeemable RUNE or CACAO, in whole coins. */
  runeAmount: number
  /** Redeemable pool asset, in whole coins. */
  assetAmount: number
}

type GetDefiChainPortfolioInput = {
  chain: LpSupportedChain
  selectedPositionIds: string[]
  /** Bond and stake positions with fiat already joined. */
  positions: DefiChainPositions | undefined
  lpPositions: LpPositionAmounts[] | undefined
  /** Fiat prices keyed by `coinKeyToString`, covering the base coin and each pool asset. */
  prices: Record<string, number> | undefined
}

/** A THORChain or MayaChain DeFi page's fiat total and how many positions hold a balance. */
export type DefiChainPortfolio = {
  totalFiat: number
  positionsWithBalanceCount: number
}

/** The coin an LP position's `runeAmount` is denominated in. */
export const lpBaseCoin: Record<LpSupportedChain, Coin> = {
  [Chain.THORChain]: runeCoin,
  [Chain.MayaChain]: mayaCoin,
}

type AggregatorPositions = {
  thorchain?: DefiChainPositions
  maya?: DefiChainPositions
}

const toAggregatorPositions: Record<
  LpSupportedChain,
  (positions?: DefiChainPositions) => AggregatorPositions
> = {
  [Chain.THORChain]: thorchain => ({ thorchain }),
  [Chain.MayaChain]: maya => ({ maya }),
}

/**
 * Sums every position a THORChain or MayaChain DeFi page lists: selected bond
 * and stake positions, plus selected liquidity pool positions. An LP position
 * is valued as its redeemable base amount at the RUNE/CACAO price plus its
 * redeemable asset amount at the pool asset's price. A source that has not
 * loaded, or a coin without a price, contributes nothing rather than
 * blocking the rest.
 */
export const getDefiChainPortfolio = ({
  chain,
  selectedPositionIds,
  positions,
  lpPositions,
  prices,
}: GetDefiChainPortfolioInput): DefiChainPortfolio => {
  const aggregates = aggregateDefiPositions({
    chain,
    selectedPositionIds,
    ...toAggregatorPositions[chain](positions),
  })

  const basePrice = prices?.[coinKeyToString(lpBaseCoin[chain])] ?? 0

  const lpValues = (lpPositions ?? []).flatMap(
    ({ position, runeAmount, assetAmount }) => {
      if (!isDefiPositionSelected({ position, selectedPositionIds })) return []
      if (runeAmount <= 0 && assetAmount <= 0) return []

      const assetPrice = position.coin
        ? (prices?.[coinKeyToString(position.coin)] ?? 0)
        : 0

      return [runeAmount * basePrice + assetAmount * assetPrice]
    }
  )

  return {
    totalFiat: aggregates.totalFiat + sum(lpValues),
    positionsWithBalanceCount:
      aggregates.positionsWithBalanceCount + lpValues.length,
  }
}
