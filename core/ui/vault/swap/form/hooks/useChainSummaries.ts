import { useCoinPricesQuery } from '@core/ui/chain/coin/price/queries/useCoinPricesQuery'
import { useCombineQueries } from '@lib/ui/query/hooks/useCombineQueries'
import { Query } from '@lib/ui/query/Query'
import { fromChainAmount } from '@vultisig/core-chain/amount/fromChainAmount'
import {
  accountCoinKeyToString,
  extractAccountCoinKey,
} from '@vultisig/core-chain/coin/AccountCoin'
import { Coin, coinKeyToString } from '@vultisig/core-chain/coin/Coin'
import { isFeeCoin } from '@vultisig/core-chain/coin/utils/isFeeCoin'
import { useMemo } from 'react'

import { useBalancesQuery } from '../../../../chain/coin/queries/useBalancesQuery'
import { usePortfolioVaultCoins } from '../../../state/currentVaultCoins'

/** Per-chain totals shown in the chain pickers: native amount and fiat value of all coins. */
export type ChainSummary = {
  feeCoinAmount: number
  totalUsd: number
}

export const useChainSummaries = (): Query<
  Record<Coin['chain'], ChainSummary>
> => {
  const coins = usePortfolioVaultCoins()
  const balancesQuery = useBalancesQuery(coins.map(extractAccountCoinKey))
  const pricesQuery = useCoinPricesQuery({ coins })

  const transform = useMemo(
    () =>
      ({
        balances,
        prices,
      }: {
        balances: Record<string, number | bigint>
        prices: Record<string, number>
      }) => {
        const result: Record<Coin['chain'], ChainSummary> = {} as any

        for (const coin of coins) {
          const balanceKey = accountCoinKeyToString(extractAccountCoinKey(coin))
          const priceKey = coinKeyToString(coin)
          const rawBal = balances[balanceKey] ?? 0
          const amount = fromChainAmount(rawBal, coin.decimals)
          const price = prices[priceKey] ?? 0
          const usd = amount * price

          const chain = coin.chain
          const bucket =
            result[chain] ?? (result[chain] = { feeCoinAmount: 0, totalUsd: 0 })

          bucket.totalUsd += usd
          if (isFeeCoin(coin)) bucket.feeCoinAmount = amount
        }

        return result
      },
    [coins]
  )

  return useCombineQueries({
    queries: {
      balances: { ...balancesQuery, error: balancesQuery.errors[0] },
      prices: { ...pricesQuery, error: pricesQuery.errors[0] },
    },
    joinData: ({ balances, prices }) => transform({ balances, prices }),
    eager: false,
  })
}
