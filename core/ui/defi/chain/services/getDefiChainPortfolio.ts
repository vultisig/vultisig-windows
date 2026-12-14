import { Chain } from '@vultisig/core-chain/Chain'
import { Coin } from '@vultisig/core-chain/coin/Coin'
import { sum } from '@vultisig/lib-utils/array/sum'

import {
  DefiPosition,
  isDefiPositionSelected,
  LpSupportedChain,
} from '../../../storage/defiPositions'
import { mayaCoin, runeCoin } from '../queries/tokens'
import { DefiChainPositions } from '../queries/types'
import { aggregateDefiPositions } from './defiPositionAggregator'

/** The redeemable base-asset and pool-asset amounts of one liquidity pool position. */
export type LpPositionAmounts = {
  position: Pick<DefiPosition, 'id'>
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
  /** The chain's LP positions as the pool list currently describes them, prices included. */
  lpPositions: DefiPosition[]
  /** Redeemable amounts per LP position, as last read from the node. */
  lpAmounts: LpPositionAmounts[] | undefined
  /** The RUNE or CACAO fiat price; pool assets are priced through their pool. */
  basePrice: number | undefined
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
 * is valued in RUNE/CACAO first, redeemable base amount plus redeemable asset
 * amount at the pool's own asset price, then at the base coin's fiat price.
 * Pricing through the pool keeps obscure pool tokens that no price feed
 * knows from being mispriced. The price comes from the current pool list,
 * not from the amounts read, which are cached longer and refreshed
 * separately. A source that has not loaded, or a pool without a price,
 * contributes nothing rather than blocking the rest.
 */
export const getDefiChainPortfolio = ({
  chain,
  selectedPositionIds,
  positions,
  lpPositions,
  lpAmounts,
  basePrice = 0,
}: GetDefiChainPortfolioInput): DefiChainPortfolio => {
  const aggregates = aggregateDefiPositions({
    chain,
    selectedPositionIds,
    ...toAggregatorPositions[chain](positions),
  })

  const amountsByPositionId = new Map(
    (lpAmounts ?? []).map(amounts => [amounts.position.id, amounts])
  )

  const lpValues = lpPositions.flatMap(position => {
    if (!isDefiPositionSelected({ position, selectedPositionIds })) return []

    const amounts = amountsByPositionId.get(position.id)
    if (!amounts) return []

    const { runeAmount, assetAmount } = amounts
    if (runeAmount <= 0 && assetAmount <= 0) return []

    const assetValueInBase = assetAmount * (position.poolAssetPrice ?? 0)

    return [(runeAmount + assetValueInBase) * basePrice]
  })

  return {
    totalFiat: aggregates.totalFiat + sum(lpValues),
    positionsWithBalanceCount:
      aggregates.positionsWithBalanceCount + lpValues.length,
  }
}
