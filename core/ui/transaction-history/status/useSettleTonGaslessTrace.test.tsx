// @vitest-environment happy-dom
import { renderHook } from '@testing-library/react'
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

import { gaslessSend, gaslessTraceId } from './tonGaslessTraceFixtures'
import { useSettleTonGaslessTrace } from './useSettleTonGaslessTrace'

const settle = () => renderHook(() => useSettleTonGaslessTrace()).result.current

describe('useSettleTonGaslessTrace', () => {
  beforeEach(() => {
    applyRecordUpdate.mockReset()
    getStoredRecord.mockReset()
    lookupTonGaslessTraceId.mockReset()
  })

  it('stores the trace on top of what is stored now', async () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')
    const fee = { amount: '3951', decimals: 6, ticker: 'USDT' }
    // Written by another update while the lookup was out.
    const stored = { ...record, data: { ...record.data, networkFee: fee } }
    getStoredRecord.mockResolvedValue(stored)
    lookupTonGaslessTraceId.mockResolvedValue({
      status: 'found',
      traceId: gaslessTraceId,
    })

    await expect(settle()(record)).resolves.toBe(false)

    const [{ previous, update }] = applyRecordUpdate.mock.calls[0]
    expect(previous).toBe(stored)
    expect(update.txHash).toBe(gaslessTraceId)
    expect(update.explorerUrl).toContain(gaslessTraceId)
    expect(update.data.networkFee).toEqual(fee)
    expect(update.data.tonTraceCheckedAt).toEqual(expect.any(String))
  })

  it('keeps a trace another pass stored while this lookup was out', async () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')
    getStoredRecord.mockResolvedValue({
      ...record,
      txHash: gaslessTraceId,
      data: { ...record.data, tonTraceCheckedAt: '2026-11-29T10:30:00Z' },
    })
    // This pass's own lookup came back empty-handed.
    lookupTonGaslessTraceId.mockResolvedValue({ status: 'notFound' })

    await settle()(record)

    expect(applyRecordUpdate).not.toHaveBeenCalled()
  })

  it('skips a record whose stored hash changed', async () => {
    const record = gaslessSend('2026-11-29T10:29:00.000Z')
    getStoredRecord.mockResolvedValue({ ...record, txHash: 'other-hash' })
    lookupTonGaslessTraceId.mockResolvedValue({
      status: 'found',
      traceId: gaslessTraceId,
    })

    await settle()(record)

    expect(applyRecordUpdate).not.toHaveBeenCalled()
  })

  it('skips a record no longer in storage', async () => {
    getStoredRecord.mockResolvedValue(undefined)
    lookupTonGaslessTraceId.mockResolvedValue({
      status: 'found',
      traceId: gaslessTraceId,
    })

    await settle()(gaslessSend('2026-11-29T10:29:00.000Z'))

    expect(applyRecordUpdate).not.toHaveBeenCalled()
  })

  it('neither reads nor writes while the trace is not built', async () => {
    lookupTonGaslessTraceId.mockResolvedValue({ status: 'untraced' })

    await expect(
      settle()(gaslessSend('2026-11-29T10:29:00.000Z'))
    ).resolves.toBe(true)

    expect(getStoredRecord).not.toHaveBeenCalled()
    expect(applyRecordUpdate).not.toHaveBeenCalled()
  })
})
