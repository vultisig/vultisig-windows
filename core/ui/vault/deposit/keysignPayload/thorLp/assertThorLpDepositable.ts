import { Chain } from '@vultisig/core-chain/Chain'
import {
  getThorchainLpHaltStatus,
  getThorchainLpHaltStatusAll,
  getThorchainLpPoolPauseStatus,
} from '@vultisig/core-chain/chains/cosmos/thor/lp/halts'
import { getThorchainLpPositionFromThornode } from '@vultisig/core-chain/chains/cosmos/thor/lp/position'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { match } from '@vultisig/lib-utils/match'

import { getMayaLpPairing } from '../../mayaLp/pairing'

type AssertThorLpDepositableInput = {
  coin: AccountCoin
  pool: string
  pairedAddress: string | undefined
}

const getPoolChain = (pool: string) => {
  const [chain, asset] = pool.toUpperCase().split('.')
  if (!chain || !asset) throw new Error(`${pool} is not a THORChain pool`)
  return chain
}

// THORChain's own pools (THOR.TCY, THOR.RUJI) have no inbound address, and an
// add to them is a native MsgDeposit that fails for at most its fee if
// THORChain refuses it, so nothing is read for them.
const isPoolDepositable = async (pool: string) => {
  const chain = getPoolChain(pool)
  if (chain === 'THOR') return true

  const [haltStatus, poolPause] = await Promise.all([
    getThorchainLpHaltStatus(chain),
    getThorchainLpPoolPauseStatus(pool.toUpperCase()),
  ])
  return haltStatus.depositable && !poolPause.paused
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
  if (!(await isPoolDepositable(pool))) {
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

/**
 * Refuses a THORChain LP withdraw while THORChain has paused LP actions on the
 * pool's chain (thornode's IsLPPaused). Any other refusal fails the native
 * withdraw for at most its fee, so it is not checked, and a failed read lets
 * the withdraw through. THORChain's own pools have no inbound entry and pass.
 */
export const assertThorLpWithdrawable = async (pool: string) => {
  // Not getPoolChain: a malformed pool id must not refuse a withdraw.
  const chain = pool.split('.')[0].toUpperCase()
  const statuses = await getThorchainLpHaltStatusAll().catch(error => {
    console.warn('THORChain LP withdraw check skipped', error)
    return []
  })
  const status = statuses.find(s => s.chain.toUpperCase() === chain)
  if (status?.raw.chain_lp_actions_paused) {
    throw new Error(
      `LP withdrawals are currently paused for ${pool} on THORChain`
    )
  }
}
