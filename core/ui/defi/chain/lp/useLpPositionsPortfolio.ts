import { useCoinPricesQuery } from '@core/ui/chain/coin/price/queries/useCoinPricesQuery'
import {
  isDefiPositionSelected,
  isLpDefiPositionId,
  LpSupportedChain,
  mapLpPoolsToPositions,
  useDefiLpPoolsQuery,
  useDefiPositions,
} from '@core/ui/storage/defiPositions'
import { useCurrentVaultAddress } from '@core/ui/vault/state/currentVaultCoins'
import { Chain } from '@vultisig/core-chain/Chain'
import { coinKeyToString } from '@vultisig/core-chain/coin/Coin'

import { featureFlags } from '../../../featureFlags'
import { useMayaLpPositionsQuery } from '../queries/useMayaLpPositionsQuery'
import { useThorchainLpPositionsQuery } from '../queries/useThorchainLpPositionsQuery'
import {
  lpBaseCoin,
  LpPositionAmounts,
} from '../services/getDefiChainPortfolio'

type UseLpPositionsPortfolioInput = {
  chain: LpSupportedChain
  /** Skip every read, e.g. for a chain the user has not enabled; defaults to `true`. */
  enabled?: boolean
}

/**
 * The inputs `getDefiChainPortfolio` needs to value a chain's selected LP
 * positions: the positions as the pool list currently prices them, their
 * redeemable amounts and the base coin's fiat price. Pool assets are priced
 * through their pool, so no other price is needed.
 * Nothing is fetched until the user has an LP position selected and the LPs
 * tab is on, so the home-screen rollup stays free for everyone else, and
 * nothing spins forever for a vault with no address.
 */
export const useLpPositionsPortfolio = ({
  chain,
  enabled = true,
}: UseLpPositionsPortfolioInput) => {
  const address = useCurrentVaultAddress(chain)
  const selectedPositionIds = useDefiPositions(chain)

  const isActive =
    enabled &&
    featureFlags.defiLpsTab &&
    selectedPositionIds.some(isLpDefiPositionId)

  const poolsQuery = useDefiLpPoolsQuery({ chain, enabled: isActive })

  const selectedLpPositions = isActive
    ? mapLpPoolsToPositions({
        chain,
        pools: poolsQuery.data ?? [],
      }).filter(position =>
        isDefiPositionSelected({ position, selectedPositionIds })
      )
    : []

  const thorchainLpQuery = useThorchainLpPositionsQuery({
    selectedPositions: chain === Chain.THORChain ? selectedLpPositions : [],
  })
  const mayaLpQuery = useMayaLpPositionsQuery({
    selectedPositions: chain === Chain.MayaChain ? selectedLpPositions : [],
  })
  const lpQuery = {
    [Chain.THORChain]: thorchainLpQuery,
    [Chain.MayaChain]: mayaLpQuery,
  }[chain]

  const baseCoin = lpBaseCoin[chain]
  const pricesQuery = useCoinPricesQuery({
    coins: isActive ? [baseCoin] : [],
  })

  const hasSelectedLpPositions = selectedLpPositions.length > 0

  const isLoading =
    isActive &&
    Boolean(address) &&
    (poolsQuery.isPending ||
      (hasSelectedLpPositions && (lpQuery.isPending || pricesQuery.isPending)))

  const lpAmounts: LpPositionAmounts[] | undefined = lpQuery.data

  return {
    lpPositions: selectedLpPositions,
    lpAmounts,
    basePrice: pricesQuery.data?.[coinKeyToString(baseCoin)],
    isLoading,
    error: isActive
      ? (poolsQuery.error ?? lpQuery.error ?? pricesQuery.errors[0] ?? null)
      : null,
  }
}
