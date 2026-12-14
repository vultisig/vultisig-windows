import { useCoinPricesQuery } from '@core/ui/chain/coin/price/queries/useCoinPricesQuery'
import { useSolanaStakeAccountsQuery } from '@core/ui/chain/solana/staking/queries/useSolanaStakeAccountsQuery'
import { useDefiPositions } from '@core/ui/storage/defiPositions'
import { useCurrentVaultAddress } from '@core/ui/vault/state/currentVaultCoins'
import { Chain } from '@vultisig/core-chain/Chain'
import { kaminoVaultRegistry } from '@vultisig/core-chain/chains/solana/kamino/registry'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { coinKeyToString } from '@vultisig/core-chain/coin/Coin'

import {
  getSolanaDefiPortfolio,
  SolanaDefiPortfolio,
} from './getSolanaDefiPortfolio'
import { kaminoVaultAddressFromPositionId } from './kamino/positionId'
import { useKaminoPositionsQuery } from './kamino/queries/useKaminoPositionsQuery'
import { useKaminoVaultsQuery } from './kamino/queries/useKaminoVaultsQuery'
import { kaminoUnderlyingCoin } from './kamino/underlyingCoin'

// SOL first, then each curated vault's underlying coin, one entry per price
// key: the dollar vaults share USDC and the SOL vault shares SOL's price.
const pricedCoins = Object.values(
  Object.fromEntries(
    [
      chainFeeCoin[Chain.Solana],
      ...kaminoVaultRegistry.map(kaminoUnderlyingCoin),
    ].map(coin => [coinKeyToString({ chain: coin.chain, id: coin.id }), coin])
  )
)

/**
 * The Solana DeFi total shared by the chain banner and the DeFi page rollup,
 * so the two cannot drift apart: native stake plus enabled Kamino Earn
 * positions. Kamino reads only hold the total back while the user has a vault
 * enabled, and nothing spins forever for a vault with no Solana address.
 */
export const useSolanaDefiPortfolio = (): SolanaDefiPortfolio & {
  isLoading: boolean
} => {
  const owner = useCurrentVaultAddress(Chain.Solana) ?? ''
  const selectedPositionIds = useDefiPositions(Chain.Solana)

  // The rollup also runs on the home screen: users with no Kamino vault
  // enabled should not pay for the Kamino reads there.
  const hasEnabledKaminoVaults = selectedPositionIds.some(
    id => kaminoVaultAddressFromPositionId(id) !== undefined
  )

  const stakeAccountsQuery = useSolanaStakeAccountsQuery(owner)
  const kaminoVaultsQuery = useKaminoVaultsQuery({
    enabled: hasEnabledKaminoVaults,
  })
  const kaminoPositionsQuery = useKaminoPositionsQuery({
    owner,
    enabled: hasEnabledKaminoVaults,
  })
  const pricesQuery = useCoinPricesQuery({ coins: pricedCoins })

  const isLoading =
    owner.length > 0 &&
    (stakeAccountsQuery.isPending ||
      pricesQuery.isPending ||
      (hasEnabledKaminoVaults &&
        (kaminoVaultsQuery.isPending || kaminoPositionsQuery.isPending)))

  return {
    ...getSolanaDefiPortfolio({
      stakeAccounts: stakeAccountsQuery.data,
      kaminoVaults: kaminoVaultsQuery.data,
      kaminoPositions: kaminoPositionsQuery.data,
      prices: pricesQuery.data,
      selectedPositionIds,
    }),
    isLoading,
  }
}
