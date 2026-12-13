import { afterEach, describe, expect, it, vi } from 'vitest'

import { fetchThorchainLpPositions } from './thorchainLpService'

// Mainnet thornode record for a BTC.BTC position, trimmed to the fields the
// LP card reads.
const btcLpRecord = {
  asset: 'BTC.BTC',
  units: '123456789',
  rune_redeem_value: '1000000000',
  asset_redeem_value: '100000',
  rune_deposit_value: '900000000',
  asset_deposit_value: '90000',
}

describe('thorchainLpService', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("reads thornode's rune fields", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify(btcLpRecord)))
    )

    await expect(
      fetchThorchainLpPositions(['BTC.BTC'], 'thor1me')
    ).resolves.toEqual([
      {
        poolAsset: 'BTC.BTC',
        units: '123456789',
        runeRedeemValue: '1000000000',
        assetRedeemValue: '100000',
        runeDepositValue: '900000000',
        assetDepositValue: '90000',
      },
    ])
  })

  it('leaves out a pool thornode has no record for', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('not found', { status: 404 }))
    )

    await expect(
      fetchThorchainLpPositions(['BTC.BTC'], 'thor1me')
    ).resolves.toEqual([])
  })

  it('rejects on a failed read rather than reporting an empty position', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('upstream error', { status: 500 }))
    )

    await expect(
      fetchThorchainLpPositions(['BTC.BTC'], 'thor1me')
    ).rejects.toThrow('500')
  })

  it('rejects when the network is unreachable', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      })
    )

    await expect(
      fetchThorchainLpPositions(['BTC.BTC'], 'thor1me')
    ).rejects.toThrow('Failed to fetch')
  })
})
