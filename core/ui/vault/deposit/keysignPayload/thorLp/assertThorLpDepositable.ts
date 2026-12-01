import { getCurrentHeight } from '@core/ui/vault/settings/referral/services/getCurrentHeight'
import { Chain } from '@vultisig/core-chain/Chain'
import {
  getThorchainLpHaltStatus,
  getThorchainLpPoolPauseStatus,
} from '@vultisig/core-chain/chains/cosmos/thor/lp/halts'
import { getThorchainLpPositionFromThornode } from '@vultisig/core-chain/chains/cosmos/thor/lp/position'
import { getThorchainMimir } from '@vultisig/core-chain/chains/cosmos/thor/lp/validation'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { match } from '@vultisig/lib-utils/match'

import { getMayaLpPairing } from '../../mayaLp/pairing'

type AssertThorLpDepositableInput = {
  coin: AccountCoin
  pool: string
  pairedAddress: string | undefined
}

const nodePauseKey = 'NODEPAUSECHAINGLOBAL'

/** thornode's IsChainHalted and IsLPPaused for `chain`: all that blocks a withdraw (handler_withdraw.go). */
const getLpWithdrawPauseKeys = (chain: string) => [
  'PAUSELP',
  `PAUSELP${chain}`,
  'HALTCHAINGLOBAL',
  nodePauseKey,
  `HALT${chain}CHAIN`,
  `SOLVENCYHALT${chain}CHAIN`,
]

/** An add also stops on IsTradingHalt, where THOR.TCY has its own trading halt. */
const getThorPoolDepositPauseKeys = (pool: string) => [
  ...getLpWithdrawPauseKeys('THOR'),
  'HALTTRADING',
  pool === 'THOR.TCY' ? 'HALTTCYTRADING' : 'HALTTHORTRADING',
]

// thornode pauses chains until NodePauseChainGlobal's height and halts
// everything else from its key's height on (keeper_halt.go).
const isAnyHaltActive = async (keys: string[]) => {
  const [mimir, height] = await Promise.all([
    getThorchainMimir(),
    getCurrentHeight(),
  ])
  if (!(height > 0)) throw new Error('No THORChain block height')
  return keys.some(key => {
    const value = mimir[key] ?? 0
    return key === nodePauseKey ? value >= height : value > 0 && value <= height
  })
}

const getPoolChain = (pool: string) => {
  const [chain, asset] = pool.toUpperCase().split('.')
  if (!chain || !asset) throw new Error(`${pool} is not a THORChain pool`)
  return chain
}

// THORChain's own pools (THOR.TCY, THOR.RUJI) have no inbound address, so
// their halts come from mimir directly.
const isPoolDepositable = async (pool: string) => {
  const chain = getPoolChain(pool)
  if (chain !== 'THOR') {
    return (await getThorchainLpHaltStatus(chain)).depositable
  }
  return !(await isAnyHaltActive(
    getThorPoolDepositPauseKeys(pool.toUpperCase())
  ))
}

/**
 * Refuses a THORChain LP add the network would refund: a halted or paused
 * chain, a pool whose deposits mimir has paused, or a paired add the vault's
 * position cannot take.
 */
export const assertThorLpDepositable = async ({
  coin,
  pool,
  pairedAddress,
}: AssertThorLpDepositableInput) => {
  const [isDepositable, poolPause] = await Promise.all([
    isPoolDepositable(pool),
    getThorchainLpPoolPauseStatus(pool.toUpperCase()),
  ])
  if (!isDepositable || poolPause.paused) {
    throw new Error(`LP deposits are currently paused for ${pool} on THORChain`)
  }

  // A single-sided add names no paired address and is credited as is.
  if (!pairedAddress) return

  const isRuneSide = coin.chain === Chain.THORChain
  const runeAddress = isRuneSide ? coin.address : pairedAddress
  const assetAddress = isRuneSide ? pairedAddress : coin.address

  const position = await getThorchainLpPositionFromThornode({
    thorAddress: runeAddress,
    pool,
  })

  // thornode applies the same address rules as mayanode to an add that names
  // both addresses (handler_add_liquidity.go: pending check, then
  // errAddLiquidityMismatchAddr on the record's asset address).
  const pairing = getMayaLpPairing({
    provider: position && {
      cacao_address: position.runeAddress,
      asset_address: position.assetAddress,
      units: position.liquidityUnits,
      pending_cacao: position.runePending,
      pending_asset: position.assetPending,
    },
    cacaoAddress: runeAddress,
    assetAddress,
  })

  const refusal = match(pairing, {
    pairable: () => null,
    cacaoOnly: () =>
      `Your ${pool} position on THORChain has no paired asset address, so a paired add would be refunded`,
    pairedWithOther: () =>
      `Your ${pool} position on THORChain is paired with a different asset address, so this add would be refunded`,
    mismatch: () =>
      `A pending ${pool} add on THORChain is waiting on different addresses, so this add would be refunded`,
  })
  if (refusal) throw new Error(refusal)
}

/** Refuses a THORChain LP withdraw while the pool's chain is halted or its LP actions are paused. */
export const assertThorLpWithdrawable = async (pool: string) => {
  if (await isAnyHaltActive(getLpWithdrawPauseKeys(getPoolChain(pool)))) {
    throw new Error(
      `LP withdrawals are currently paused for ${pool} on THORChain`
    )
  }
}
