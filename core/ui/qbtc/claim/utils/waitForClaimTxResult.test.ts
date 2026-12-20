import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { waitForClaimTxResult } from './waitForClaimTxResult'

const txHash = 'ab'.repeat(32)

const claimResponse = () =>
  Response.json({
    tx_response: {
      code: 0,
      events: [
        {
          type: 'claim_with_proof',
          attributes: [
            { key: 'total_amount', value: '100000000' },
            { key: 'utxos_claimed', value: '1' },
            { key: 'utxos_skipped', value: '0' },
          ],
        },
      ],
    },
  })

const delayedFetch =
  (delayMs: number): typeof fetch =>
  (_input, init) =>
    new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(claimResponse()), delayMs)
      const signal = init?.signal
      signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timer)
          reject(signal.reason)
        },
        { once: true }
      )
    })

describe('waitForClaimTxResult', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('allows a response to take longer than the polling interval', async () => {
    const fetch = vi.fn(delayedFetch(2_000))
    vi.stubGlobal('fetch', fetch)

    const result = expect(waitForClaimTxResult({ txHash })).resolves.toEqual({
      txHash,
      totalAmountClaimed: 100000000n,
      utxosClaimed: 1,
      utxosSkipped: 0,
    })
    await vi.advanceTimersByTimeAsync(2_000)
    await result
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('retries a timed-out request while the inclusion deadline allows', async () => {
    const fetch = vi
      .fn(delayedFetch(2_000))
      .mockImplementationOnce(delayedFetch(20_000))
    vi.stubGlobal('fetch', fetch)

    const result = expect(
      waitForClaimTxResult({ txHash })
    ).resolves.toMatchObject({
      txHash,
      totalAmountClaimed: 100000000n,
    })
    await vi.advanceTimersByTimeAsync(13_000)
    await result
    expect(fetch).toHaveBeenCalledTimes(2)
  })

  it('reports the inclusion timeout when the overall deadline is reached', async () => {
    const fetch = vi.fn(delayedFetch(20_000))
    vi.stubGlobal('fetch', fetch)

    const result = expect(
      waitForClaimTxResult({ txHash, timeoutMs: 2_500 })
    ).rejects.toThrow(`QBTC claim tx ${txHash} not included within 2500ms`)
    await vi.advanceTimersByTimeAsync(2_500)
    await result
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
