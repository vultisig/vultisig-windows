import { useCoinPricesQuery } from '@core/ui/chain/coin/price/queries/useCoinPricesQuery'
import { cosmosStakedFiat } from '@core/ui/chain/cosmos/staking/cosmosStakedFiat'
import { useCosmosDelegationsQuery } from '@core/ui/chain/cosmos/staking/queries/useCosmosDelegationsQuery'
import { useSolanaStakeAccountsQuery } from '@core/ui/chain/solana/staking/queries/useSolanaStakeAccountsQuery'
import { useTonStakePositionQuery } from '@core/ui/chain/ton/staking/queries/useTonStakePositionQuery'
import { useIsCircleIncluded } from '@core/ui/storage/circleVisibility'
import { useTronAccountResourcesQuery } from '@core/ui/vault/chain/tron/useTronAccountResourcesQuery'
import { useCurrentVaultAddress } from '@core/ui/vault/state/currentVaultCoins'
import { fromChainAmount } from '@vultisig/core-chain/amount/fromChainAmount'
import { Chain } from '@vultisig/core-chain/Chain'
import { sunToTrx } from '@vultisig/core-chain/chains/tron/resources'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { coinKeyToString } from '@vultisig/core-chain/coin/Coin'
import { useMemo } from 'react'

import { useDefiChains } from '../../../storage/defiChains'
import { useDefiPositions } from '../../../storage/defiPositions'
import { tronDefiCoins } from '../../chain/queries/tokens'
import { useDefiChainPortfolio } from '../../chain/useDefiChainPortfolio'
import { useCircleAccountUsdcFiatBalanceQuery } from '../../protocols/circle/queries/useCircleAccountUsdcFiatBalanceQuery'
import { getDefiPortfolioBalance } from '../utils/getDefiPortfolioBalance'

export type DefiChainPortfolio = {
  chain: Chain
  totalFiat: number
  positionsWithBalanceCount: number
  isLoading: boolean
}

export const useDefiChainPortfolios = () => {
  const enabledChains = useDefiChains()
  const tonSelectedPositions = useDefiPositions(Chain.Ton)

  // THORChain and MayaChain: selected bond, stake and LP positions. Shared
  // with each chain's banner so the row here and the banner there always
  // agree.
  const thorchainPortfolio = useDefiChainPortfolio({
    chain: Chain.THORChain,
    enabled: enabledChains.includes(Chain.THORChain),
  })
  const mayaPortfolio = useDefiChainPortfolio({
    chain: Chain.MayaChain,
    enabled: enabledChains.includes(Chain.MayaChain),
  })
  const tronResourcesQuery = useTronAccountResourcesQuery()
  const tronPricesQuery = useCoinPricesQuery({ coins: tronDefiCoins })

  // Terra-family native staking. Per-chain fiat = sum(staked uluna) ÷
  // 10^decimals × LUNA/LUNC USD price. Prices are routed via the fee
  // coin's `priceProviderId` (e.g. `terra-luna-2`) — same feed the
  // `CosmosDelegationsView` chain page uses, so the rollup and the
  // chain-detail banner stay in sync.
  const terraAddress = useCurrentVaultAddress(Chain.Terra)
  const terraClassicAddress = useCurrentVaultAddress(Chain.TerraClassic)
  const terraDelegationsQuery = useCosmosDelegationsQuery({
    chain: Chain.Terra,
    delegatorAddress: terraAddress ?? '',
  })
  const terraClassicDelegationsQuery = useCosmosDelegationsQuery({
    chain: Chain.TerraClassic,
    delegatorAddress: terraClassicAddress ?? '',
  })
  const terraPricesQuery = useCoinPricesQuery({
    coins: [{ ...chainFeeCoin[Chain.Terra], chain: Chain.Terra }],
  })
  const terraClassicPricesQuery = useCoinPricesQuery({
    coins: [{ ...chainFeeCoin[Chain.TerraClassic], chain: Chain.TerraClassic }],
  })

  // QBTC native staking. Same shape as Terra, but QBTC has no spot-price feed
  // on the testnet, so the fiat rollup is 0 — the position count still surfaces
  // the staked balance in the DeFi tab.
  const qbtcAddress = useCurrentVaultAddress(Chain.QBTC)
  const qbtcDelegationsQuery = useCosmosDelegationsQuery({
    chain: Chain.QBTC,
    delegatorAddress: qbtcAddress ?? '',
  })
  const qbtcPricesQuery = useCoinPricesQuery({
    coins: [{ ...chainFeeCoin[Chain.QBTC], chain: Chain.QBTC }],
  })

  // TON nominator-pool staking. Funded nominator pools (active, pending, and
  // ready withdrawals) are read live from tonapi; their TON value × spot price
  // rolls into the DeFi total. Opt-in like the other chains: the rollup below
  // is gated on `tonSelectedPositions` so a disabled position contributes
  // nothing.
  const tonAddress = useCurrentVaultAddress(Chain.Ton)
  const tonStakePositionQuery = useTonStakePositionQuery(tonAddress)
  const tonPricesQuery = useCoinPricesQuery({
    coins: [{ ...chainFeeCoin[Chain.Ton], chain: Chain.Ton }],
  })

  // Solana native staking: total staked = sum of the delegated stake across the
  // wallet's on-chain stake accounts (discovered on-chain, no opt-in), rolled
  // up at spot price. One card per wallet, count = number of delegations.
  const solanaAddress = useCurrentVaultAddress(Chain.Solana)
  const solanaStakeAccountsQuery = useSolanaStakeAccountsQuery(
    solanaAddress ?? ''
  )
  const solanaPricesQuery = useCoinPricesQuery({
    coins: [{ ...chainFeeCoin[Chain.Solana], chain: Chain.Solana }],
  })

  const data = useMemo<DefiChainPortfolio[]>(() => {
    const portfolios: DefiChainPortfolio[] = []

    if (enabledChains.includes(Chain.THORChain)) {
      portfolios.push({
        chain: Chain.THORChain,
        totalFiat: thorchainPortfolio.totalFiat,
        positionsWithBalanceCount: thorchainPortfolio.positionsWithBalanceCount,
        isLoading: thorchainPortfolio.isLoading,
      })
    }

    if (enabledChains.includes(Chain.MayaChain)) {
      portfolios.push({
        chain: Chain.MayaChain,
        totalFiat: mayaPortfolio.totalFiat,
        positionsWithBalanceCount: mayaPortfolio.positionsWithBalanceCount,
        isLoading: mayaPortfolio.isLoading,
      })
    }

    if (enabledChains.includes(Chain.Tron)) {
      let totalFiat = 0
      let positionsWithBalanceCount = 0

      if (tronResourcesQuery.data && tronPricesQuery.data) {
        const pendingWithdrawalSun =
          tronResourcesQuery.data.unfreezingEntries.reduce(
            (acc, entry) => acc + entry.unfreezeAmountSun,
            0n
          )
        const totalLockedTrx = sunToTrx(
          tronResourcesQuery.data.frozenForBandwidthSun +
            tronResourcesQuery.data.frozenForEnergySun +
            pendingWithdrawalSun
        )
        const trxKey = coinKeyToString(tronDefiCoins[0])
        const trxPrice = tronPricesQuery.data[trxKey] ?? 0
        totalFiat = totalLockedTrx * trxPrice
        positionsWithBalanceCount = totalLockedTrx > 0 ? 1 : 0
      }

      portfolios.push({
        chain: Chain.Tron,
        totalFiat,
        positionsWithBalanceCount,
        isLoading: tronResourcesQuery.isPending || tronPricesQuery.isPending,
      })
    }

    if (enabledChains.includes(Chain.Terra)) {
      portfolios.push({
        chain: Chain.Terra,
        totalFiat: cosmosStakedFiat({
          delegations: terraDelegationsQuery.data,
          price:
            terraPricesQuery.data?.[coinKeyToString({ chain: Chain.Terra })],
          decimals: chainFeeCoin[Chain.Terra].decimals,
        }),
        positionsWithBalanceCount: terraDelegationsQuery.data?.length ?? 0,
        isLoading:
          terraDelegationsQuery.isPending || terraPricesQuery.isPending,
      })
    }

    if (enabledChains.includes(Chain.TerraClassic)) {
      portfolios.push({
        chain: Chain.TerraClassic,
        totalFiat: cosmosStakedFiat({
          delegations: terraClassicDelegationsQuery.data,
          price:
            terraClassicPricesQuery.data?.[
              coinKeyToString({ chain: Chain.TerraClassic })
            ],
          decimals: chainFeeCoin[Chain.TerraClassic].decimals,
        }),
        positionsWithBalanceCount:
          terraClassicDelegationsQuery.data?.length ?? 0,
        isLoading:
          terraClassicDelegationsQuery.isPending ||
          terraClassicPricesQuery.isPending,
      })
    }

    if (enabledChains.includes(Chain.QBTC)) {
      portfolios.push({
        chain: Chain.QBTC,
        totalFiat: cosmosStakedFiat({
          delegations: qbtcDelegationsQuery.data,
          price: qbtcPricesQuery.data?.[coinKeyToString({ chain: Chain.QBTC })],
          decimals: chainFeeCoin[Chain.QBTC].decimals,
        }),
        positionsWithBalanceCount: qbtcDelegationsQuery.data?.length ?? 0,
        isLoading: qbtcDelegationsQuery.isPending || qbtcPricesQuery.isPending,
      })
    }

    if (enabledChains.includes(Chain.Ton)) {
      // Respect the position opt-in: a disabled `ton-stake-ton` hides the
      // balance and count, matching the "No positions selected" empty state.
      const isSelected = tonSelectedPositions.length > 0
      const positions = isSelected ? (tonStakePositionQuery.data ?? []) : []
      const price = tonPricesQuery.data?.[coinKeyToString({ chain: Chain.Ton })]
      const stakedAmount = positions.reduce(
        (total, position) => total + position.stakedAmount,
        0n
      )
      const stakedUi = Number(
        fromChainAmount(stakedAmount, chainFeeCoin[Chain.Ton].decimals)
      )

      portfolios.push({
        chain: Chain.Ton,
        totalFiat: price !== undefined ? stakedUi * price : 0,
        positionsWithBalanceCount: positions.length,
        isLoading:
          isSelected &&
          (tonStakePositionQuery.isPending || tonPricesQuery.isPending),
      })
    }

    if (enabledChains.includes(Chain.Solana)) {
      const accounts = (solanaStakeAccountsQuery.data ?? []).filter(
        account => account.delegation !== undefined
      )
      const stakedLamports = accounts.reduce(
        (total, account) => total + (account.delegation?.stake ?? 0n),
        0n
      )
      const stakedUi = Number(
        fromChainAmount(stakedLamports, chainFeeCoin[Chain.Solana].decimals)
      )
      const price =
        solanaPricesQuery.data?.[coinKeyToString({ chain: Chain.Solana })]

      portfolios.push({
        chain: Chain.Solana,
        totalFiat: price !== undefined ? stakedUi * price : 0,
        positionsWithBalanceCount: accounts.length,
        isLoading:
          solanaStakeAccountsQuery.isPending || solanaPricesQuery.isPending,
      })
    }

    return portfolios
  }, [
    enabledChains,
    thorchainPortfolio,
    mayaPortfolio,
    tronResourcesQuery.data,
    tronResourcesQuery.isPending,
    tronPricesQuery.data,
    tronPricesQuery.isPending,
    terraDelegationsQuery.data,
    terraDelegationsQuery.isPending,
    terraClassicDelegationsQuery.data,
    terraClassicDelegationsQuery.isPending,
    terraPricesQuery.data,
    terraPricesQuery.isPending,
    terraClassicPricesQuery.data,
    terraClassicPricesQuery.isPending,
    qbtcDelegationsQuery.data,
    qbtcDelegationsQuery.isPending,
    qbtcPricesQuery.data,
    qbtcPricesQuery.isPending,
    tonSelectedPositions,
    tonStakePositionQuery.data,
    tonStakePositionQuery.isPending,
    tonPricesQuery.data,
    tonPricesQuery.isPending,
    solanaStakeAccountsQuery.data,
    solanaStakeAccountsQuery.isPending,
    solanaPricesQuery.data,
    solanaPricesQuery.isPending,
  ])

  const isPending =
    (enabledChains.includes(Chain.THORChain) && thorchainPortfolio.isLoading) ||
    (enabledChains.includes(Chain.MayaChain) && mayaPortfolio.isLoading) ||
    (enabledChains.includes(Chain.Tron) &&
      (tronResourcesQuery.isPending || tronPricesQuery.isPending)) ||
    (enabledChains.includes(Chain.Terra) &&
      (terraDelegationsQuery.isPending || terraPricesQuery.isPending)) ||
    (enabledChains.includes(Chain.TerraClassic) &&
      (terraClassicDelegationsQuery.isPending ||
        terraClassicPricesQuery.isPending)) ||
    (enabledChains.includes(Chain.QBTC) &&
      (qbtcDelegationsQuery.isPending || qbtcPricesQuery.isPending)) ||
    (enabledChains.includes(Chain.Ton) &&
      tonSelectedPositions.length > 0 &&
      (tonStakePositionQuery.isPending || tonPricesQuery.isPending)) ||
    (enabledChains.includes(Chain.Solana) &&
      (solanaStakeAccountsQuery.isPending || solanaPricesQuery.isPending))

  const isTronEnabled = enabledChains.includes(Chain.Tron)

  const error =
    thorchainPortfolio.error ??
    mayaPortfolio.error ??
    (isTronEnabled
      ? (tronResourcesQuery.error ?? tronPricesQuery.errors[0])
      : null) ??
    null

  return {
    isPending,
    data,
    error,
  }
}

/**
 * DeFi portfolio total, resolved progressively — see
 * `getDefiPortfolioBalance` for the resolution rules. `isUpdating` stays true
 * while any chain or the Circle balance is still pending so the UI can render
 * an "updating" affordance alongside the partial number.
 */
export const useDefiPortfolioBalance = () => {
  const portfolios = useDefiChainPortfolios()
  const isCircleIncluded = useIsCircleIncluded()
  const circleFiatBalanceQuery = useCircleAccountUsdcFiatBalanceQuery()

  return {
    ...getDefiPortfolioBalance({
      portfolios: portfolios.data,
      arePortfoliosPending: portfolios.isPending,
      isCircleIncluded,
      circleFiatBalance: circleFiatBalanceQuery.data,
      isCirclePending: circleFiatBalanceQuery.isPending,
    }),
    error:
      portfolios.error ??
      (isCircleIncluded ? circleFiatBalanceQuery.error : null),
  }
}
