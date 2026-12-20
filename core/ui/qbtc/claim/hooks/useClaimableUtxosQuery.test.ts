import { describe, expect, it } from 'vitest'

import {
  getClaimableUtxosQueryKey,
  isQbtcSyncDelayed,
} from './useClaimableUtxosQuery'

describe('getClaimableUtxosQueryKey', () => {
  it('includes the btc address so each vault has its own cache entry', () => {
    expect(getClaimableUtxosQueryKey({ btcAddress: 'bc1qabc' })).toEqual([
      'qbtcClaimableUtxos',
      'bc1qabc',
    ])
  })

  it('produces different keys for different addresses', () => {
    const a = getClaimableUtxosQueryKey({ btcAddress: 'bc1qaaa' })
    const b = getClaimableUtxosQueryKey({ btcAddress: 'bc1qbbb' })
    expect(a).not.toEqual(b)
  })
})

describe('isQbtcSyncDelayed', () => {
  const previous = {
    lastProcessedBlock: '950100',
    bitcoinTip: 950105,
    syncDelayed: false,
  }

  it('detects a stalled QBTC height when the Bitcoin tip advances', () => {
    expect(
      isQbtcSyncDelayed({
        previous,
        current: { lastProcessedBlock: '950100', bitcoinTip: 950106 },
      })
    ).toBe(true)
    expect(
      isQbtcSyncDelayed({
        previous,
        current: { lastProcessedBlock: '950101', bitcoinTip: 950106 },
      })
    ).toBe(false)
  })

  it('keeps the delayed status until QBTC processing resumes', () => {
    expect(
      isQbtcSyncDelayed({
        previous: { ...previous, syncDelayed: true },
        current: previous,
      })
    ).toBe(true)
    expect(
      isQbtcSyncDelayed({
        previous: { ...previous, syncDelayed: true },
        current: { ...previous, lastProcessedBlock: '950101' },
      })
    ).toBe(false)
  })
})
