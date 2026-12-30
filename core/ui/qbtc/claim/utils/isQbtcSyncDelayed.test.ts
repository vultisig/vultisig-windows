import { describe, expect, it } from 'vitest'

import { isQbtcSyncDelayed } from './isQbtcSyncDelayed'

describe('isQbtcSyncDelayed', () => {
  it.each([
    ['the usual 6-block lag', 982000, false],
    ['a new Bitcoin block QBTC has not processed yet', 982001, false],
    ['a few quick Bitcoin blocks', 982003, false],
    ['Bitcoin advancing while QBTC stands still', 982004, true],
    ['an unknown Bitcoin tip', undefined, false],
  ])('handles %s', (_, bitcoinTip, expected) => {
    expect(
      isQbtcSyncDelayed({ lastProcessedBlock: '981994', bitcoinTip })
    ).toBe(expected)
  })

  it('clears once QBTC catches up', () => {
    expect(
      isQbtcSyncDelayed({ lastProcessedBlock: '981999', bitcoinTip: 982005 })
    ).toBe(false)
  })
})
