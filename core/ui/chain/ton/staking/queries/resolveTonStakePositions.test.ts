import { describe, expect, it } from 'vitest'

import {
  resolveTonStakePositions,
  tonStakePositionBalance,
} from './resolveTonStakePositions'

const poolSmall = 'EQDAFuDWly4z3eA16Ej_JHpoL6CcXdt0IRUrODKKsu60HYMi'
const poolLarge = 'EQCvaZohosTA0ak9ZFMs-cvL1JrXqogqJH8sI2uO6k8clMei'
const poolReady = 'EQCIcjES4cQET0z6nRixZ0MdvTB4u3_8triztLSrIIrDkpgJ'
const poolEmpty = 'EQCmBAn_latV6yLWm391BEFTWP7jZX5mUFJ4Dc5TJAnvVkCz'

const position = ({
  pool,
  amount = 0n,
  pendingDeposit = 0n,
  pendingWithdraw = 0n,
  readyWithdraw = 0n,
}: {
  pool: string
  amount?: bigint
  pendingDeposit?: bigint
  pendingWithdraw?: bigint
  readyWithdraw?: bigint
}) => ({
  pool,
  amount,
  pendingDeposit,
  pendingWithdraw,
  readyWithdraw,
})

describe('tonStakePositionBalance', () => {
  it('counts Whales amount once when pending withdraw is still inside balance', () => {
    expect(
      tonStakePositionBalance(
        position({
          pool: poolSmall,
          amount: 1n,
          pendingDeposit: 2n,
          pendingWithdraw: 3n,
          readyWithdraw: 4n,
        })
      )
    ).toBe(7n)
  })

  it('counts TF pending withdraw when amount has already been cleared', () => {
    expect(
      tonStakePositionBalance(
        position({
          pool: poolSmall,
          amount: 0n,
          pendingWithdraw: 4n,
        })
      )
    ).toBe(4n)
  })
})

describe('resolveTonStakePositions', () => {
  it('keeps a ready-only position instead of treating it as no stake', () => {
    const resolved = resolveTonStakePositions({
      positions: [position({ pool: poolReady, readyWithdraw: 5n })],
      poolInfoByAddress: {
        [poolReady]: { implementation: 'whales', name: 'Whales', apy: 12 },
      },
    })

    expect(resolved).toEqual([
      {
        poolAddress: poolReady,
        poolImplementation: 'whales',
        poolName: 'Whales',
        stakedAmount: 5n,
        apr: 12,
        withdrawalPending: false,
        withdrawalReady: true,
        withdrawalUnlockTime: undefined,
      },
    ])
  })

  it('does not mark a ready withdrawal as pending', () => {
    const [resolved] = resolveTonStakePositions({
      positions: [
        position({
          pool: poolLarge,
          amount: 10n,
          pendingWithdraw: 2n,
          readyWithdraw: 3n,
        }),
      ],
      poolInfoByAddress: {
        [poolLarge]: { implementation: 'whales', cycleEnd: 1_700_000_000 },
      },
    })

    expect(resolved.withdrawalReady).toBe(true)
    expect(resolved.withdrawalPending).toBe(false)
    expect(resolved.withdrawalUnlockTime).toBeUndefined()
    expect(resolved.stakedAmount).toBe(13n)
  })

  it('keeps a pending-only withdrawal locked until the cycle ends', () => {
    const [resolved] = resolveTonStakePositions({
      positions: [
        position({ pool: poolSmall, amount: 10n, pendingWithdraw: 4n }),
      ],
      poolInfoByAddress: {
        [poolSmall]: { implementation: 'tf', cycleEnd: 1_700_000_000 },
      },
    })

    expect(resolved.withdrawalPending).toBe(true)
    expect(resolved.withdrawalReady).toBe(false)
    expect(resolved.withdrawalUnlockTime).toBe(1_700_000_000)
  })

  it('returns every funded pool, not only the largest', () => {
    const resolved = resolveTonStakePositions({
      positions: [
        position({ pool: poolSmall, amount: 1n }),
        position({ pool: poolLarge, amount: 100n }),
        position({ pool: poolEmpty }),
        position({ pool: poolReady, readyWithdraw: 7n }),
      ],
      poolInfoByAddress: {
        [poolSmall]: { name: 'Small' },
        [poolLarge]: { name: 'Large' },
        [poolReady]: { name: 'Ready' },
      },
    })

    expect(resolved.map(item => item.poolAddress)).toEqual([
      poolSmall,
      poolLarge,
      poolReady,
    ])
  })
})
