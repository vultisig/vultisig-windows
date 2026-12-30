import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { waitForClaimTxResult } from './waitForClaimTxResult'

const txHash = 'ab'.repeat(32)

const claimResult = {
  txHash,
  totalAmountClaimed: 100000000n,
  utxosClaimed: 1,
  utxosSkipped: 0,
}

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

const droppedBodyResponse = (status = 200) =>
  new Response(
    new ReadableStream({
      start: controller => controller.error(new TypeError('terminated')),
    }),
    { status }
  )

const stubFetch = (implementation: typeof fetch) => {
  const fetchMock = vi.fn(implementation)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('waitForClaimTxResult', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('allows a response to take longer than the polling interval', async () => {
    const fetchMock = stubFetch(delayedFetch(2_000))

    const result = expect(waitForClaimTxResult({ txHash })).resolves.toEqual(
      claimResult
    )
    await vi.advanceTimersByTimeAsync(2_000)
    await result
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('retries a timed-out request while the inclusion deadline allows', async () => {
    const fetchMock = stubFetch(delayedFetch(2_000))
    fetchMock.mockImplementationOnce(delayedFetch(20_000))

    const result = expect(waitForClaimTxResult({ txHash })).resolves.toEqual(
      claimResult
    )
    await vi.advanceTimersByTimeAsync(13_000)
    await result
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it.each<[string, () => Promise<Response>]>([
    ['not included yet', async () => new Response('', { status: 404 })],
    ['rate limited', async () => new Response('', { status: 429 })],
    ['a server error', async () => new Response('', { status: 502 })],
    ['a network error', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a connection dropped mid-body', async () => droppedBodyResponse()],
  ])('keeps polling after %s', async (_, firstResponse) => {
    const fetchMock = stubFetch(async () => claimResponse())
    fetchMock.mockImplementationOnce(firstResponse)

    const result = expect(waitForClaimTxResult({ txHash })).resolves.toEqual(
      claimResult
    )
    await vi.advanceTimersByTimeAsync(1_000)
    await result
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('reports the inclusion timeout when a request outlasts the deadline', async () => {
    const fetchMock = stubFetch(delayedFetch(20_000))

    const result = expect(
      waitForClaimTxResult({ txHash, timeoutMs: 2_500 })
    ).rejects.toThrow(`QBTC claim tx ${txHash} not included within 2500ms`)
    await vi.advanceTimersByTimeAsync(2_500)
    await result
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('reports the inclusion timeout when every request fails', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')))

    const result = expect(waitForClaimTxResult({ txHash })).rejects.toThrow(
      `QBTC claim tx ${txHash} not included within 30000ms`
    )
    await vi.advanceTimersByTimeAsync(30_000)
    await result
  })

  it.each<[string, () => Response, string]>([
    [
      'a transaction with a non-zero code',
      () => Response.json({ tx_response: { code: 5, raw_log: 'bad proof' } }),
      'QBTC claim tx error: bad proof',
    ],
    [
      'a response without a transaction',
      () => Response.json({}),
      'missing tx_response',
    ],
    [
      'an unexpected status',
      () => new Response('bad hash', { status: 400 }),
      'QBTC claim inclusion query failed (400): bad hash',
    ],
    [
      'an unexpected status whose body is lost',
      () => droppedBodyResponse(400),
      'QBTC claim inclusion query failed (400)',
    ],
  ])('fails immediately on %s', async (_, response, message) => {
    const fetchMock = stubFetch(async () => response())

    await expect(waitForClaimTxResult({ txHash })).rejects.toThrow(message)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
