import { tonAddressToBounceable } from '@vultisig/core-chain/chains/ton/address'
import { TonNominatorPosition } from '@vultisig/core-chain/chains/ton/staking'

/**
 * A user's TON nominator-pool staking position, ready for the DeFi card. Amounts
 * are nanotons. A wallet may hold funded positions in more than one pool.
 */
export type TonStakePosition = {
  /** Bounceable user-friendly (`EQ…`) pool address for add-more / unstake sends. */
  poolAddress: string
  /** Pool implementation (`whales` / `tf`) — resolves the deposit/withdraw comment. */
  poolImplementation?: string
  poolName?: string
  /**
   * Funds still attributed to this pool: active stake (or TF pending withdraw
   * when amount is cleared), pending deposit, and ready withdraw. Ready-only
   * positions stay visible so the second Withdraw command is reachable.
   */
  stakedAmount: bigint
  /** APY as a percentage (e.g. `13.27`), or undefined when unavailable. */
  apr?: number
  /**
   * `true` while a withdrawal was requested and funds are not ready yet. Ready
   * withdrawals are excluded so the second Withdraw send stays enabled.
   */
  withdrawalPending: boolean
  /** `true` when `readyWithdraw` is funded and the pool expects another Withdraw. */
  withdrawalReady: boolean
  /** Unix seconds the validation cycle ends — roughly when a pending withdrawal unlocks. */
  withdrawalUnlockTime?: number
}

/** Pool metadata looked up from tonapi for a nominator position. */
export type TonStakePoolInfo = {
  implementation?: string
  name?: string
  apy?: number
  cycleEnd?: number
}

type ResolveTonStakePositionsInput = {
  positions: readonly TonNominatorPosition[]
  poolInfoByAddress: Readonly<Record<string, TonStakePoolInfo | undefined>>
}

/**
 * Total nanotons still attributed to a nominator pool position, including
 * in-flight and ready withdrawals. Positions with only `readyWithdraw` must
 * stay visible so Whales-style second Withdraw commands remain reachable.
 *
 * Whales keeps `pendingWithdraw` inside `amount` until the cycle settles, so
 * adding both would double-count. TF moves the whole balance into
 * `pendingWithdraw` and zeroes `amount`, so fall back to `pendingWithdraw`
 * only when `amount` is empty.
 */
export const tonStakePositionBalance = (
  position: TonNominatorPosition
): bigint =>
  (position.amount > 0n ? position.amount : position.pendingWithdraw) +
  position.pendingDeposit +
  position.readyWithdraw

/**
 * Maps raw tonapi nominator positions into DeFi-card rows. Drops empty pools,
 * keeps every funded pool (not only the largest), and separates pending vs
 * ready withdrawals so a ready claim is not mistaken for a locked pending one.
 */
export const resolveTonStakePositions = ({
  positions,
  poolInfoByAddress,
}: ResolveTonStakePositionsInput): TonStakePosition[] =>
  positions
    .filter(position => tonStakePositionBalance(position) > 0n)
    .map(position => {
      const poolInfo = poolInfoByAddress[position.pool]
      const withdrawalReady = position.readyWithdraw > 0n
      const withdrawalPending =
        position.pendingWithdraw > 0n && !withdrawalReady

      return {
        poolAddress: tonAddressToBounceable(position.pool),
        poolImplementation: poolInfo?.implementation,
        poolName: poolInfo?.name,
        stakedAmount: tonStakePositionBalance(position),
        apr: poolInfo?.apy,
        withdrawalPending,
        withdrawalReady,
        withdrawalUnlockTime: withdrawalPending
          ? poolInfo?.cycleEnd
          : undefined,
      }
    })
