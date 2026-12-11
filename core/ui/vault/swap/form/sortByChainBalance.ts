import { Chain } from '@vultisig/core-chain/Chain'
import { order } from '@vultisig/lib-utils/array/order'

import { ChainSummary } from './hooks/useChainSummaries'

type SortByChainBalanceInput<T extends { chain: Chain }> = {
  items: T[]
  /**
   * Undefined until prices and at least one balance have resolved. After that
   * it may still be partial: a balance that is still loading counts as zero.
   */
  chainSummaries: Partial<Record<Chain, ChainSummary>> | undefined
}

/**
 * Orders chain picker entries by the fiat value held on each chain, highest
 * first. Ties, including every empty chain, keep their incoming order. Without
 * summaries the list comes back unchanged. Partial summaries are sorted as they
 * are, so the order settles as balances arrive, the same as the token list's
 * `useSortedByBalanceCoins`. Waiting for `isPending` instead would drop the
 * sort whenever a balance with no data is retried or refetched, since React
 * Query reports that query as pending again.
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
