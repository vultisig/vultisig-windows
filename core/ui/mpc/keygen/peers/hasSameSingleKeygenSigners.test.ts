import { describe, expect, it } from 'vitest'

import { hasSameSingleKeygenSigners } from './hasSameSingleKeygenSigners'

describe('hasSameSingleKeygenSigners', () => {
  const existingSigners = ['device-a', 'device-b', 'device-c']

  it('accepts exactly the existing vault signers', () => {
    expect(
      hasSameSingleKeygenSigners({
        existingSigners,
        localPartyId: 'device-a',
        selectedPeers: ['device-c', 'device-b'],
      })
    ).toBe(true)
  })

  it.each([
    ['extra peer', ['device-b', 'device-c', 'device-d']],
    ['replacement peer', ['device-b', 'device-d']],
    ['missing peer', ['device-b']],
    ['duplicate peer', ['device-b', 'device-b']],
  ])('rejects an %s', (_, selectedPeers) => {
    expect(
      hasSameSingleKeygenSigners({
        existingSigners,
        localPartyId: 'device-a',
        selectedPeers,
      })
    ).toBe(false)
  })

  it('rejects a local device outside the vault', () => {
    expect(
      hasSameSingleKeygenSigners({
        existingSigners,
        localPartyId: 'device-d',
        selectedPeers: ['device-b', 'device-c'],
      })
    ).toBe(false)
  })
})
