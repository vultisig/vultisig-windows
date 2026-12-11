import {
  LpSupportedChain,
  useDefiPositions,
} from '@core/ui/storage/defiPositions'
import { useCurrentVaultAddress } from '@core/ui/vault/state/currentVaultCoins'
import { Chain } from '@vultisig/core-chain/Chain'

import { useLpPositionsPortfolio } from './lp/useLpPositionsPortfolio'
import { useMayaDefiPositionsQuery } from './queries/useMayaDefiPositionsQuery'
import { useThorchainDefiPositionsQuery } from './queries/useThorchainDefiPositionsQuery'
import {
  DefiChainPortfolio,
  getDefiChainPortfolio,
} from './services/getDefiChainPortfolio'

type UseDefiChainPortfolioInput = {
  chain: LpSupportedChain
  /** Skip every read, e.g. for a chain the user has not enabled; defaults to `true`. */
  enabled?: boolean
}

/**
 * The THORChain or MayaChain DeFi total shared by the chain banner and the
 * DeFi page rollup, so the two cannot drift apart: selected bond, stake and
 * liquidity pool positions. LP reads only hold the total back while the user
 * has an LP position selected.
 */
export const useDefiChainPortfolio = ({
  chain,
  enabled = true,
}: UseDefiChainPortfolioInput): DefiChainPortfolio & {
  isLoading: boolean
  error: unknown
} => {
  const address = useCurrentVaultAddress(chain)
  const selectedPositionIds = useDefiPositions(chain)

  const thorchainQuery = useThorchainDefiPositionsQuery({
    enabled: enabled && chain === Chain.THORChain,
  })
  const mayaQuery = useMayaDefiPositionsQuery({
    enabled: enabled && chain === Chain.MayaChain,
  })
  const positionsQuery = {
    [Chain.THORChain]: thorchainQuery,
    [Chain.MayaChain]: mayaQuery,
  }[chain]

  const lp = useLpPositionsPortfolio({ chain, enabled })

  const isLoading =
    enabled && Boolean(address) && (positionsQuery.isPending || lp.isLoading)

  return {
    ...getDefiChainPortfolio({
      chain,
      selectedPositionIds,
      positions: positionsQuery.data,
      lpPositions: lp.lpPositions,
      lpAmounts: lp.lpAmounts,
      basePrice: lp.basePrice,
    }),
    isLoading,
    error: positionsQuery.error ?? lp.error,
  }
}
