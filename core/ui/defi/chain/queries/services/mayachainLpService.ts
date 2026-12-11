import { mayanodeBaseUrl } from '../constants'
import { mayaCoin } from '../tokens'
import { ThorchainLpPositionData } from './thorchainLpService'

type MayachainLiquidityProviderResponse = {
  asset: string
  cacao_address: string
  asset_address: string
  last_add_height: number
  units: string
  pending_cacao: string
  pending_asset: string
  cacao_deposit_value: string
  asset_deposit_value: string
  cacao_redeem_value: string
  asset_redeem_value: string
  luvi_deposit_value: string
  luvi_redeem_value: string
  luvi_growth_pct: string
}

// mayanode reports pool asset amounts in THORChain's 1e8 fixed point,
// whatever the asset's own decimals. Only CACAO uses its native 10.
const mayaPoolAssetDecimals = 8

type FetchMayachainLpPositionInput = {
  poolAsset: string
  address: string
}

/**
 * Reads the address's record on a MayaChain pool. Returns `null` only when
 * mayanode has no record; any other failure throws, so a failed read is never
 * mistaken for an empty position and valued at zero.
 */
const fetchMayachainLpPosition = async ({
  poolAsset,
  address,
}: FetchMayachainLpPositionInput): Promise<ThorchainLpPositionData | null> => {
  const url = `${mayanodeBaseUrl}/pool/${poolAsset}/liquidity_provider/${address}`

  const response = await fetch(url, {
    headers: { 'X-Client-ID': 'vultisig' },
  })

  if (response.status === 404) return null

  if (!response.ok) {
    throw new Error(`MayaChain LP record request failed: ${response.status}`)
  }

  const data: MayachainLiquidityProviderResponse = await response.json()

  return {
    poolAsset: data.asset,
    runeRedeemValue: data.cacao_redeem_value,
    assetRedeemValue: data.asset_redeem_value,
    units: data.units,
    runeDepositValue: data.cacao_deposit_value,
    assetDepositValue: data.asset_deposit_value,
  }
}

type FetchMayachainLpPositionsInput = {
  poolAssets: string[]
  address: string
}

/**
 * The address's records on the given pools, in parallel. Pools the address
 * holds no units in are left out; a failed read rejects the whole call.
 */
export const fetchMayachainLpPositions = async ({
  poolAssets,
  address,
}: FetchMayachainLpPositionsInput): Promise<ThorchainLpPositionData[]> => {
  const results = await Promise.all(
    poolAssets.map(poolAsset =>
      fetchMayachainLpPosition({ poolAsset, address })
    )
  )

  return results.filter(
    (r): r is ThorchainLpPositionData => r !== null && r.units !== '0'
  )
}

/**
 * Converts a MayaChain LP position's redeem values into display amounts:
 * CACAO by its 10 decimals, the paired asset by mayanode's 1e8 fixed point.
 */
export const getMayaLpRedeemAmounts = ({
  runeRedeemValue,
  assetRedeemValue,
}: ThorchainLpPositionData) => ({
  runeAmount: Number(runeRedeemValue) / Math.pow(10, mayaCoin.decimals),
  assetAmount: Number(assetRedeemValue) / Math.pow(10, mayaPoolAssetDecimals),
})
