import {
  mayaMidgardBaseUrl,
  midgardBaseUrl,
} from '@core/ui/defi/chain/queries/constants'
import { mayaCoin, runeCoin } from '@core/ui/defi/chain/queries/tokens'
import { useRefetchQueries } from '@lib/ui/query/hooks/useRefetchQueries'
import { noRefetchQueryOptions } from '@lib/ui/query/utils/options'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Chain } from '@vultisig/core-chain/Chain'
import {
  getThorchainLpPool,
  thorchainLpChainCode,
} from '@vultisig/core-chain/chains/cosmos/thor/thorchainLp'
import { kaminoVaultRegistry } from '@vultisig/core-chain/chains/solana/kamino/registry'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { Coin } from '@vultisig/core-chain/coin/Coin'
import { knownTokens } from '@vultisig/core-chain/coin/knownTokens'
import { getKnownToken } from '@vultisig/core-chain/coin/knownTokens/utils'
import { findByTicker } from '@vultisig/core-chain/coin/utils/findByTicker'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { useMemo } from 'react'

import { kaminoEarnPositionId } from '../defi/chain/solana/kamino/positionId'
import { kaminoUnderlyingCoin } from '../defi/chain/solana/kamino/underlyingCoin'
import { currentProductBrand, ProductBrand } from '../product/brand'
import { useCore } from '../state/core'
import { StorageKey } from './StorageKey'

type DefiPositionType = 'bond' | 'stake' | 'lp' | 'earn'

export type DefiPosition = {
  id: string
  name: string
  ticker: string
  type: DefiPositionType
  chain: Chain
  coin?: Coin
  poolAsset?: string
  legacyIds?: string[]
  apr?: number
  /** The pool asset's price in RUNE or CACAO, from Midgard; LP positions only. */
  poolAssetPrice?: number
}

/** The chains whose DeFi page lists THORChain-style liquidity pool positions. */
export type LpSupportedChain = typeof Chain.THORChain | typeof Chain.MayaChain

/**
 * The curated Kamino Earn vaults as selectable DeFi positions.
 *
 * Built from the registry rather than listed here, so adding a vault upstream
 * surfaces it without a second edit. The coin comes from the shared resolver
 * the Earn cards use, so a tile and its card can never show different tokens.
 */
const kaminoEarnPositions = (): DefiPosition[] =>
  kaminoVaultRegistry.map(descriptor => {
    const coin = kaminoUnderlyingCoin(descriptor)

    return {
      id: kaminoEarnPositionId(descriptor.address),
      name: descriptor.fallbackName,
      ticker: coin.ticker,
      type: 'earn' as const,
      chain: Chain.Solana,
      coin,
    }
  })

const staticDefiPositions: Partial<Record<Chain, DefiPosition[]>> = {
  [Chain.THORChain]: [
    {
      id: 'thor-bond-rune',
      name: 'RUNE',
      ticker: 'RUNE',
      type: 'bond',
      chain: Chain.THORChain,
    },
    {
      id: 'thor-stake-tcy',
      name: 'TCY',
      ticker: 'TCY',
      type: 'stake',
      chain: Chain.THORChain,
    },
    {
      id: 'thor-stake-ruji',
      name: 'RUJI',
      ticker: 'RUJI',
      type: 'stake',
      chain: Chain.THORChain,
    },
    {
      id: 'thor-stake-yrune',
      name: 'yRUNE',
      ticker: 'yRUNE',
      type: 'stake',
      chain: Chain.THORChain,
    },
    {
      id: 'thor-stake-ytcy',
      name: 'yTCY',
      ticker: 'yTCY',
      type: 'stake',
      chain: Chain.THORChain,
    },
    {
      id: 'thor-stake-stcy',
      name: 'sTCY',
      ticker: 'sTCY',
      type: 'stake',
      chain: Chain.THORChain,
    },
    {
      id: 'thor-stake-brune',
      name: 'bRUNE',
      ticker: 'bRUNE',
      type: 'stake',
      chain: Chain.THORChain,
    },
  ],
  [Chain.MayaChain]: [
    {
      id: 'maya-bond-cacao',
      name: 'CACAO',
      ticker: 'CACAO',
      type: 'bond',
      chain: Chain.MayaChain,
    },
    {
      id: 'maya-stake-cacao',
      name: 'CACAO',
      ticker: 'CACAO',
      type: 'stake',
      chain: Chain.MayaChain,
    },
  ],
  [Chain.Terra]: [
    {
      id: 'terra-stake-luna',
      name: 'LUNA',
      ticker: 'LUNA',
      type: 'stake',
      chain: Chain.Terra,
    },
  ],
  [Chain.TerraClassic]: [
    {
      id: 'terraclassic-stake-lunc',
      name: 'LUNC',
      ticker: 'LUNC',
      type: 'stake',
      chain: Chain.TerraClassic,
    },
  ],
  [Chain.QBTC]: [
    {
      id: 'qbtc-stake-qbtc',
      name: 'QBTC',
      ticker: 'QBTC',
      type: 'stake',
      chain: Chain.QBTC,
    },
  ],
  [Chain.Ton]: [
    {
      id: 'ton-stake-ton',
      name: 'GRAM',
      ticker: 'GRAM',
      type: 'stake',
      chain: Chain.Ton,
    },
  ],
  [Chain.Solana]: [
    {
      id: 'solana-stake-sol',
      name: 'SOL',
      ticker: 'SOL',
      type: 'stake',
      chain: Chain.Solana,
    },
    ...kaminoEarnPositions(),
  ],
}

const getAvailablePositionsForChain = (chain: Chain): DefiPosition[] => {
  return staticDefiPositions[chain] || []
}

/** Returns the IDs of all static positions for a chain, used to auto-enable positions when a chain is first toggled on. */
export const getDefaultDefiPositionIds = (chain: Chain): string[] =>
  getAvailablePositionsForChain(chain).map(p => p.id)

/**
 * IDs of a chain's static stake positions only. A staking entry point seeds
 * these instead of the full default set, so bond and LP tiles stay something
 * the user opts into.
 */
export const getDefaultStakePositionIds = (chain: Chain): string[] =>
  getAvailablePositionsForChain(chain)
    .filter(({ type }) => type === 'stake')
    .map(({ id }) => id)

type DefiPositionsRecord = Record<string, string[]> // chain -> position ids

export const getInitialDefiPositions = (
  productBrand: ProductBrand
): DefiPositionsRecord =>
  productBrand === 'station'
    ? {
        [Chain.Terra]: getDefaultDefiPositionIds(Chain.Terra),
        [Chain.TerraClassic]: getDefaultDefiPositionIds(Chain.TerraClassic),
      }
    : {}

type ResolveDefiPositionsInput = {
  storedPositions?: DefiPositionsRecord
  productBrand: ProductBrand
}

export const resolveDefiPositions = ({
  storedPositions,
  productBrand,
}: ResolveDefiPositionsInput): DefiPositionsRecord =>
  storedPositions ?? getInitialDefiPositions(productBrand)

export const initialDefiPositions = getInitialDefiPositions(currentProductBrand)

const lpBaseTicker: Record<LpSupportedChain, string> = {
  [Chain.THORChain]: runeCoin.ticker,
  [Chain.MayaChain]: mayaCoin.ticker,
}

export const lpChainMap: Partial<Record<string, Chain>> = {
  AVAX: Chain.Avalanche,
  BASE: Chain.Base,
  BCH: Chain.BitcoinCash,
  BSC: Chain.BSC,
  BTC: Chain.Bitcoin,
  DASH: Chain.Dash,
  DOGE: Chain.Dogecoin,
  ETH: Chain.Ethereum,
  GAIA: Chain.Cosmos,
  LTC: Chain.Litecoin,
  THOR: Chain.THORChain,
  TRON: Chain.Tron,
  XRP: Chain.Ripple,
  ARB: Chain.Arbitrum,
  ZEC: Chain.Zcash,
}

const legacyThorLpIdsByAsset: Record<string, string> = {
  'ETH.ETH': 'thor-lp-rune-eth',
  'BTC.BTC': 'thor-lp-rune-btc',
  'BSC.BNB': 'thor-lp-rune-bnb',
  'ETH.USDC-0XA0B86991C6218B36C1D19D4A2E9EB0CE3606EB48': 'thor-lp-rune-usdc',
}

type BuildLpPositionIdInput = {
  chain: Chain
  poolAsset: string
}

const lpPositionIdMarker = '-lp-'

const buildLpPositionId = ({ chain, poolAsset }: BuildLpPositionIdInput) => {
  const normalizedAsset = poolAsset.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()
  return `${chain.toLowerCase()}${lpPositionIdMarker}${normalizedAsset}`
}

/**
 * Whether a stored position id names a liquidity pool position, current or
 * legacy (`thor-lp-rune-*`). Lets callers know LP data is wanted before the
 * pool list that resolves the id has been fetched.
 */
export const isLpDefiPositionId = (positionId: string) =>
  positionId.includes(lpPositionIdMarker)

type ParsedPoolAsset = {
  chain: Chain
  ticker: string
  tokenId?: string
  poolAsset: string
}

const parsePoolAsset = (poolAsset: string): ParsedPoolAsset | undefined => {
  const [chainCode, assetPart] = poolAsset.split('.')
  if (!chainCode || !assetPart) return undefined

  const chain = lpChainMap[chainCode.toUpperCase()]
  if (!chain) return undefined

  const [rawTicker, tokenId] = assetPart.split('-')
  if (!rawTicker) return undefined

  return {
    chain,
    ticker: rawTicker.toUpperCase(),
    tokenId,
    poolAsset,
  }
}

const buildCoinFromPoolAsset = ({
  chain,
  ticker,
  tokenId,
  poolAsset,
}: ParsedPoolAsset): Coin => {
  const knownTokenById =
    tokenId !== undefined
      ? (getKnownToken({ chain, id: tokenId }) ??
        (thorchainLpChainCode[chain]
          ? knownTokens[chain]?.find(
              coin => getThorchainLpPool({ ...coin, ticker }) === poolAsset
            )
          : undefined))
      : undefined
  const knownTokenByTicker = findByTicker({
    coins: knownTokens[chain] ?? [],
    ticker,
  })

  const fallbackCoin = chainFeeCoin[chain]
  const source = knownTokenById ?? knownTokenByTicker
  const logo = source?.logo ?? fallbackCoin?.logo ?? ticker.toLowerCase()

  return {
    chain,
    id: source?.id ?? tokenId,
    ticker,
    logo,
    decimals: source?.decimals ?? fallbackCoin?.decimals ?? 8,
    priceProviderId: source?.priceProviderId ?? fallbackCoin?.priceProviderId,
  }
}

type GetLegacyIdsForPoolInput = {
  chain: Chain
  poolAsset: string
}

const getLegacyIdsForPool = ({
  chain,
  poolAsset,
}: GetLegacyIdsForPoolInput): string[] => {
  if (chain !== Chain.THORChain) return []

  const legacyId = legacyThorLpIdsByAsset[poolAsset.toUpperCase()]
  return legacyId ? [legacyId] : []
}

type MidgardPool = {
  asset: string
  poolAPY?: string
  annualPercentageRate?: string
  /** The asset's price in the pool's base asset (RUNE or CACAO). */
  assetPrice?: string
}

const fetchThorchainPools = () =>
  queryUrl<MidgardPool[]>(`${midgardBaseUrl}/pools?status=available`)

const fetchMayachainPools = () =>
  queryUrl<MidgardPool[]>(`${mayaMidgardBaseUrl}/pools?status=available`, {
    headers: { 'X-Client-ID': 'vultisig' },
  })

const lpPoolResolvers: Record<LpSupportedChain, () => Promise<MidgardPool[]>> =
  {
    [Chain.THORChain]: fetchThorchainPools,
    [Chain.MayaChain]: fetchMayachainPools,
  }

/** Fetches the pools open for adds on THORChain or MayaChain from Midgard. */
export const fetchLpPools = (chain: LpSupportedChain) =>
  lpPoolResolvers[chain]()

type MapLpPoolsToPositionsInput = {
  chain: LpSupportedChain
  pools: MidgardPool[]
}

export const mapLpPoolsToPositions = ({
  chain,
  pools,
}: MapLpPoolsToPositionsInput): DefiPosition[] => {
  const baseTicker = lpBaseTicker[chain]

  return pools
    .map(pool => parsePoolAsset(pool.asset))
    .filter((parsed): parsed is ParsedPoolAsset => Boolean(parsed))
    .map(parsed => {
      const coin = buildCoinFromPoolAsset(parsed)
      const legacyIds = getLegacyIdsForPool({
        chain,
        poolAsset: parsed.poolAsset,
      })
      const pool = pools.find(({ asset }) => asset === parsed.poolAsset)
      const aprValue = pool?.poolAPY ?? pool?.annualPercentageRate
      const aprNumber =
        aprValue !== undefined ? Number.parseFloat(aprValue) * 100 : undefined
      const apr = Number.isFinite(aprNumber) ? aprNumber : undefined
      const poolAssetPriceNumber =
        pool?.assetPrice !== undefined
          ? Number.parseFloat(pool.assetPrice)
          : undefined
      const poolAssetPrice = Number.isFinite(poolAssetPriceNumber)
        ? poolAssetPriceNumber
        : undefined

      return {
        id: buildLpPositionId({ chain, poolAsset: parsed.poolAsset }),
        name: `${baseTicker}/${parsed.ticker}`,
        ticker: parsed.ticker,
        type: 'lp' as const,
        chain,
        coin,
        poolAsset: parsed.poolAsset,
        legacyIds,
        apr,
        poolAssetPrice,
      }
    })
    .sort((left, right) => {
      const nameCompare = left.name.localeCompare(right.name)
      if (nameCompare !== 0) return nameCompare

      return (left.poolAsset ?? '').localeCompare(right.poolAsset ?? '')
    })
}

type UseDefiLpPoolsQueryInput = {
  chain: Chain
  /** Skip the Midgard read where no LP position is in play; defaults to `true`. */
  enabled?: boolean
}

/** The pools open for adds on THORChain or MayaChain; inactive for other chains. */
export const useDefiLpPoolsQuery = ({
  chain,
  enabled = true,
}: UseDefiLpPoolsQueryInput) => {
  const isSupported = chain === Chain.THORChain || chain === Chain.MayaChain

  return useQuery({
    queryKey: ['defi', chain, 'lp', 'pools'],
    enabled: enabled && isSupported,
    queryFn: () => fetchLpPools(chain as LpSupportedChain),
  })
}

export const useAvailableDefiPositions = (chain: Chain) => {
  const staticPositions = useMemo(
    () => getAvailablePositionsForChain(chain),
    [chain]
  )

  const lpPoolsQuery = useDefiLpPoolsQuery({ chain })
  const isLpChain = chain === Chain.THORChain || chain === Chain.MayaChain

  const lpPositions = useMemo(
    () =>
      isLpChain
        ? mapLpPoolsToPositions({
            chain: chain as LpSupportedChain,
            pools: lpPoolsQuery.data ?? [],
          })
        : [],
    [chain, isLpChain, lpPoolsQuery.data]
  )

  const positions = useMemo(
    () => [...staticPositions, ...lpPositions],
    [lpPositions, staticPositions]
  )

  return {
    positions,
    isLoading: isLpChain ? lpPoolsQuery.isPending : false,
    error: isLpChain ? (lpPoolsQuery.error ?? null) : null,
  }
}

type IsDefiPositionSelectedInput = {
  position: DefiPosition
  selectedPositionIds: string[]
}

export const isDefiPositionSelected = ({
  position,
  selectedPositionIds,
}: IsDefiPositionSelectedInput) =>
  selectedPositionIds.includes(position.id) ||
  position.legacyIds?.some(id => selectedPositionIds.includes(id)) === true

type GetDefiPositionsFunction = () => Promise<DefiPositionsRecord>
type SetDefiPositionsFunction = (
  positions: DefiPositionsRecord
) => Promise<void>

export type DefiPositionsStorage = {
  getDefiPositions: GetDefiPositionsFunction
  setDefiPositions: SetDefiPositionsFunction
}

/** The stored DeFi position selection for every chain. */
export const useDefiPositionsQuery = () => {
  const { getDefiPositions } = useCore()

  return useQuery({
    queryKey: [StorageKey.defiPositions],
    queryFn: getDefiPositions,
    ...noRefetchQueryOptions,
  })
}

export const useDefiPositions = (chain: Chain): string[] => {
  const { data } = useDefiPositionsQuery()
  const positions = resolveDefiPositions({
    storedPositions: data,
    productBrand: currentProductBrand,
  })

  return positions[chain] ?? []
}

const useAllDefiPositions = (): DefiPositionsRecord => {
  const { data } = useDefiPositionsQuery()

  return resolveDefiPositions({
    storedPositions: data,
    productBrand: currentProductBrand,
  })
}

const useSetDefiPositionsMutation = () => {
  const { setDefiPositions } = useCore()
  const refetchQueries = useRefetchQueries()

  return useMutation({
    mutationFn: async (positions: DefiPositionsRecord) => {
      await setDefiPositions(positions)
      await refetchQueries([StorageKey.defiPositions])
    },
  })
}

export const useToggleDefiPosition = (chain: Chain) => {
  const allPositions = useAllDefiPositions()
  const chainPositions = allPositions[chain] ?? []
  const { mutate: setDefiPositions, isPending } = useSetDefiPositionsMutation()

  const togglePosition = (position: DefiPosition) => {
    const isSelected = isDefiPositionSelected({
      position,
      selectedPositionIds: chainPositions,
    })

    const legacyIds = position.legacyIds ?? []
    const filteredPositions = chainPositions.filter(
      id => id !== position.id && !legacyIds.includes(id)
    )

    const newChainPositions = isSelected
      ? filteredPositions
      : [...filteredPositions, position.id]

    setDefiPositions({
      ...allPositions,
      [chain]: newChainPositions,
    })
  }

  return { togglePosition, isPending }
}
