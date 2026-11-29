// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SendTransactionRecord } from '../core'

const { applyRecordUpdate, lookupTonGaslessTraceId } = vi.hoisted(() => ({
  applyRecordUpdate: vi.fn(),
  lookupTonGaslessTraceId: vi.fn(),
}))

vi.mock('./useApplyTransactionRecordUpdate', () => ({
  useApplyTransactionRecordUpdate: () => applyRecordUpdate,
}))

vi.mock('../../mpc/keysign/tx/findTonGaslessTraceId', () => ({
  lookupTonGaslessTraceId,
}))

import { getTonGaslessTraceRecordUpdate } from './getTonGaslessTraceRecordUpdate'
import { useResolveTonGaslessTraces } from './useResolveTonGaslessTraces'

const bodyHash =
  '1426cf514e8581a22d01373c2fbc0ffdf219769cbd6d1687f6cfe36b7d7f4973'
const traceId =
  'aed800c9b8ab4d0f6a13969a53f6079c32cbe47868d00c1fc340767237d5ee94'

const gaslessSend = (timestamp: string): SendTransactionRecord => ({
  id: `send-${timestamp}`,
  vaultId: 'vault',
  type: 'send',
  status: 'confirmed',
  chain: Chain.Ton,
  timestamp,
  txHash: bodyHash,
  explorerUrl: `https://tonviewer.com/transaction/${bodyHash}`,
  fiatValue: '',
  data: {
    fromAddress: 'UQCM1VGC',
    toAddress: 'UQCM1VGC',
    amount: '0.842097',
    token: 'USDT',
    tokenLogo: 'usdt',
    tokenId: 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs',
    decimals: 6,
  },
})

describe('useResolveTonGaslessTraces', () => {
  beforeEach(() => {
    applyRecordUpdate.mockReset()
    lookupTonGaslessTraceId.mockReset()
  })

  it('stores the trace a later pass finds after confirmation could not', async () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')

    // The poller's check at confirmation: the indexer was unreachable.
    lookupTonGaslessTraceId.mockRejectedValueOnce(new Error('network'))
    await expect(getTonGaslessTraceRecordUpdate(record)).resolves.toBeNull()

    // A later history open: the indexer answers.
    lookupTonGaslessTraceId.mockResolvedValue(traceId)
    renderHook(() => useResolveTonGaslessTraces([record]))

    await waitFor(() => expect(applyRecordUpdate).toHaveBeenCalledTimes(1))
    const [{ previous, update }] = applyRecordUpdate.mock.calls[0]
    expect(previous).toBe(record)
    expect(update.txHash).toBe(traceId)
    expect(update.data.tonTraceCheckedAt).toEqual(expect.any(String))
  })

  it('repairs a send of any age that was never checked', async () => {
    lookupTonGaslessTraceId.mockResolvedValue(traceId)

    renderHook(() =>
      useResolveTonGaslessTraces([gaslessSend('2020-01-01T00:00:00.000Z')])
    )

    await waitFor(() => expect(applyRecordUpdate).toHaveBeenCalledTimes(1))
    expect(applyRecordUpdate.mock.calls[0][0].update.txHash).toBe(traceId)
  })

  it('stores nothing while the indexer cannot be reached', async () => {
    lookupTonGaslessTraceId.mockRejectedValue(new Error('network'))

    renderHook(() =>
      useResolveTonGaslessTraces([gaslessSend('2026-11-29T10:29:00.000Z')])
    )

    await waitFor(() => expect(lookupTonGaslessTraceId).toHaveBeenCalled())
    expect(applyRecordUpdate).not.toHaveBeenCalled()
  })

  it('checks each record once per mount', async () => {
    lookupTonGaslessTraceId.mockRejectedValue(new Error('network'))
    const records = [gaslessSend('2026-11-29T10:29:00.000Z')]

    const { rerender } = renderHook(
      ({ list }) => useResolveTonGaslessTraces(list),
      { initialProps: { list: records } }
    )
    rerender({ list: [...records] })

    await waitFor(() => expect(lookupTonGaslessTraceId).toHaveBeenCalled())
    expect(lookupTonGaslessTraceId).toHaveBeenCalledTimes(1)
  })

  it('skips records the indexer already answered for', () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')

    renderHook(() =>
      useResolveTonGaslessTraces([
        {
          ...record,
          data: { ...record.data, tonTraceCheckedAt: '2026-11-29T10:30:00Z' },
        },
      ])
    )

    expect(lookupTonGaslessTraceId).not.toHaveBeenCalled()
  })
})
