// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { applyRecordUpdate, getStoredRecord, lookupTonGaslessTraceId } =
  vi.hoisted(() => ({
    applyRecordUpdate: vi.fn(),
    getStoredRecord: vi.fn(),
    lookupTonGaslessTraceId: vi.fn(),
  }))

vi.mock('./useApplyTransactionRecordUpdate', () => ({
  useApplyTransactionRecordUpdate: () => applyRecordUpdate,
}))

vi.mock('../../storage/transactionHistory', () => ({
  useGetStoredTransactionRecord: () => getStoredRecord,
}))

vi.mock('../../mpc/keysign/tx/findTonGaslessTraceId', () => ({
  lookupTonGaslessTraceId,
}))

import { getTonGaslessTraceRecordUpdate } from './getTonGaslessTraceRecordUpdate'
import { gaslessSend, gaslessTraceId } from './tonGaslessTraceFixtures'
import { useResolveTonGaslessTraces } from './useResolveTonGaslessTraces'

const found = { status: 'found', traceId: gaslessTraceId }

describe('useResolveTonGaslessTraces', () => {
  beforeEach(() => {
    applyRecordUpdate.mockReset()
    getStoredRecord.mockReset()
    lookupTonGaslessTraceId.mockReset()
    getStoredRecord.mockImplementation(async (id: string) =>
      gaslessSend(id.replace('send-', ''))
    )
  })

  it('stores the trace a later pass finds after confirmation could not reach the indexer', async () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')

    lookupTonGaslessTraceId.mockRejectedValueOnce(new Error('network'))
    await expect(getTonGaslessTraceRecordUpdate(record)).resolves.toBeNull()

    lookupTonGaslessTraceId.mockResolvedValue(found)
    renderHook(() => useResolveTonGaslessTraces([record]))

    await waitFor(() => expect(applyRecordUpdate).toHaveBeenCalledTimes(1))
    expect(applyRecordUpdate.mock.calls[0][0].update.txHash).toBe(
      gaslessTraceId
    )
  })

  it('stores the trace a later pass finds after confirmation saw no trace yet', async () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')

    // At confirmation the indexer matched the body but hadn't built the trace.
    lookupTonGaslessTraceId.mockResolvedValueOnce({ status: 'untraced' })
    await expect(getTonGaslessTraceRecordUpdate(record)).resolves.toBeNull()

    lookupTonGaslessTraceId.mockResolvedValue(found)
    renderHook(() => useResolveTonGaslessTraces([record]))

    await waitFor(() => expect(applyRecordUpdate).toHaveBeenCalledTimes(1))
    const { update } = applyRecordUpdate.mock.calls[0][0]
    expect(update.txHash).toBe(gaslessTraceId)
    expect(update.data.tonTraceCheckedAt).toEqual(expect.any(String))
  })

  it('repairs a send of any age that was never checked', async () => {
    lookupTonGaslessTraceId.mockResolvedValue(found)

    renderHook(() =>
      useResolveTonGaslessTraces([gaslessSend('2020-01-01T00:00:00.000Z')])
    )

    await waitFor(() => expect(applyRecordUpdate).toHaveBeenCalledTimes(1))
    expect(applyRecordUpdate.mock.calls[0][0].update.txHash).toBe(
      gaslessTraceId
    )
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

  it('skips records already settled', () => {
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
