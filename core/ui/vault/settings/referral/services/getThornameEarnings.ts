import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'

import { midgardBaseUrl, thorchainNodeBaseUrl } from '../config'
import { NameDetails } from './getUserThorchainNameDetails'

const thorchainAmountDecimals = 8
const runePayoutAsset = '.'

type AffiliateHistory = { meta: { volume: string } }

type Pool = { balance_asset: string; balance_rune: string }

export type ThornameEarnings = { amount: number; ticker: string }

const getAssetTicker = (asset: string) =>
  asset.split('.')[1]?.split('-')[0] ?? asset

/** Lifetime affiliate fees earned by a THORName, in its payout asset at the current pool price. */
export const getThornameEarnings = async ({
  name,
  preferred_asset,
}: Pick<
  NameDetails,
  'name' | 'preferred_asset'
>): Promise<ThornameEarnings> => {
  const { meta } = await queryUrl<AffiliateHistory>(
    `${midgardBaseUrl}/history/affiliate?thorname=${encodeURIComponent(name)}`
  )
  const earnedRune = Number(meta.volume) / 10 ** thorchainAmountDecimals

  if (!preferred_asset || preferred_asset === runePayoutAsset) {
    return { amount: earnedRune, ticker: 'RUNE' }
  }

  const pool = await queryUrl<Pool>(
    `${thorchainNodeBaseUrl}/pool/${preferred_asset}`
  )
  const amount =
    (earnedRune * Number(pool.balance_asset)) / Number(pool.balance_rune)
  if (!Number.isFinite(amount)) {
    throw new Error(`Unusable THORChain pool depths: ${preferred_asset}`)
  }

  return { amount, ticker: getAssetTicker(preferred_asset) }
}
