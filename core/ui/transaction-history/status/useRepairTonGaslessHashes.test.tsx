// @vitest-environment happy-dom
import { renderHook, waitFor } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SendTransactionRecord } from '../core'

const { applyRecordUpdate, findTonGaslessTraceId } = vi.hoisted(() => ({
  applyRecordUpdate: vi.fn(),
  findTonGaslessTraceId: vi.fn(),
}))

vi.mock('./useApplyTransactionRecordUpdate', () => ({
  useApplyTransactionRecordUpdate: () => applyRecordUpdate,
}))

vi.mock('../../mpc/keysign/tx/findTonGaslessTraceId', () => ({
  findTonGaslessTraceId,
}))

import { useRepairTonGaslessHashes } from './useRepairTonGaslessHashes'
import { withTonGaslessTraceHash } from './withTonGaslessTraceHash'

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

describe('useRepairTonGaslessHashes', () => {
  beforeEach(() => {
    applyRecordUpdate.mockReset()
    findTonGaslessTraceId.mockReset()
  })

  it('stores the trace a later lookup finds after confirmation missed it', async () => {
    const record = gaslessSend(new Date().toISOString())

    // The poller's lookup at confirmation: nothing indexed yet.
    findTonGaslessTraceId.mockResolvedValueOnce(undefined)
    await expect(withTonGaslessTraceHash(record)).resolves.toBe(record)

    // A later history open: the indexer has it.
    findTonGaslessTraceId.mockResolvedValue(traceId)
    renderHook(() => useRepairTonGaslessHashes([record]))

    await waitFor(() => expect(applyRecordUpdate).toHaveBeenCalledTimes(1))
    const [{ previous, update }] = applyRecordUpdate.mock.calls[0]
    expect(previous).toBe(record)
    expect(update.txHash).toBe(traceId)
    expect(update.explorerUrl).toContain(traceId)
  })

  it('stores nothing while the trace is still not indexed', async () => {
    findTonGaslessTraceId.mockResolvedValue(undefined)

    renderHook(() =>
      useRepairTonGaslessHashes([gaslessSend(new Date().toISOString())])
    )

    await waitFor(() => expect(findTonGaslessTraceId).toHaveBeenCalled())
    expect(applyRecordUpdate).not.toHaveBeenCalled()
  })

  it('checks each record once per mount', async () => {
    findTonGaslessTraceId.mockResolvedValue(undefined)
    const records = [gaslessSend(new Date().toISOString())]

    const { rerender } = renderHook(
      ({ list }) => useRepairTonGaslessHashes(list),
      { initialProps: { list: records } }
    )
    rerender({ list: [...records] })

    await waitFor(() => expect(findTonGaslessTraceId).toHaveBeenCalled())
    expect(findTonGaslessTraceId).toHaveBeenCalledTimes(1)
  })

  it('skips sends older than the repair window', () => {
    renderHook(() =>
      useRepairTonGaslessHashes([gaslessSend('2020-01-01T00:00:00.000Z')])
    )

    expect(findTonGaslessTraceId).not.toHaveBeenCalled()
  })
})
