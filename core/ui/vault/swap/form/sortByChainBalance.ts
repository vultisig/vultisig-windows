import { Chain } from '@vultisig/core-chain/Chain'
import { order } from '@vultisig/lib-utils/array/order'

import { ChainSummary } from './hooks/useChainSummaries'

type SortByChainBalanceInput<T extends { chain: Chain }> = {
  items: T[]
  /** Undefined while balances or prices are still loading. */
  chainSummaries: Partial<Record<Chain, ChainSummary>> | undefined
}

/**
 * Orders chain picker entries by the fiat value held on each chain, highest
 * first. Ties, including every empty chain, keep their incoming order, and
 * while summaries are loading the list is returned in its original order.
 */
export const sortByChainBalance = <T extends { chain: Chain }>({
  items,
  chainSummaries,
}: SortByChainBalanceInput<T>) => {
  if (!chainSummaries) {
    return items
  }

  return order(
    items,
    ({ chain }) => chainSummaries[chain]?.totalUsd ?? 0,
    'desc'
  )
}
