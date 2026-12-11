import { BroadcastError } from '@core/ui/mpc/keysign/broadcastKeysignTx'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { suiExecuteTransaction } from './suiExecuteTransaction'

const broadcastSuiTxMock = vi.hoisted(() => vi.fn())
const getTxHashMock = vi.hoisted(() => vi.fn())

vi.mock('@vultisig/core-chain/tx/broadcast/resolvers/sui', () => ({
  broadcastSuiTx: (...args: unknown[]) => broadcastSuiTxMock(...args),
}))

vi.mock('@vultisig/core-chain/tx/hash', () => ({
  getTxHash: (...args: unknown[]) => getTxHashMock(...args),
}))

const digest = 'AxVhQ8dXvGqJq5mN3S2Lw7hKtP9bR4cE1fYzW6uD8oT'
const derivedDigest = 'BgT2nV9kLq3Xw8Rz5HcM1pYs7JdF4aE6uK0oN2bQiWx'
const effectsBcs = new Uint8Array([1, 2, 3, 4, 5])

const execute = () =>
  suiExecuteTransaction({
    input: {
      transactionBytes: Buffer.from([9, 9, 9]).toString('base64'),
      signature: Buffer.from([7, 7, 7]).toString('base64'),
    },
    context: { requestOrigin: 'https://example.com' },
  })

describe('suiExecuteTransaction', () => {
  beforeEach(() => {
    broadcastSuiTxMock.mockReset()
    getTxHashMock.mockReset()
    getTxHashMock.mockResolvedValue(derivedDigest)
  })

  it('returns the digest and base64 effects from the execute response', async () => {
    broadcastSuiTxMock.mockResolvedValue({
      status: 'accepted',
      finality: 'pending',
      txHash: digest,
      details: {
        provider: {
          $kind: 'Transaction',
          Transaction: {
            digest,
            status: { success: true, error: null },
            effects: { bcs: effectsBcs, transactionDigest: digest },
          },
        },
      },
    })

    await expect(execute()).resolves.toEqual({
      digest,
      effects: Buffer.from(effectsBcs).toString('base64'),
    })
    expect(getTxHashMock).not.toHaveBeenCalled()
  })

  it('returns empty effects when the accept carries no execute response', async () => {
    broadcastSuiTxMock.mockResolvedValue({
      status: 'accepted',
      finality: 'pending',
      txHash: digest,
    })

    await expect(execute()).resolves.toEqual({ digest, effects: '' })
    expect(getTxHashMock).not.toHaveBeenCalled()
  })

  it('rejects with the chain reason when the transaction aborted on chain', async () => {
    broadcastSuiTxMock.mockResolvedValue({
      status: 'failed',
      code: 'BROADCAST_REJECTED',
      retryable: false,
      cause: new Error(
        'Sui transaction failed on-chain: MoveAbort in 0x2::balance::split'
      ),
    })

    const error = await execute().catch(thrown => thrown)

    expect(error).toBeInstanceOf(BroadcastError)
    expect(error.message).toContain('MoveAbort in 0x2::balance::split')
  })

  it('resolves with the derived digest when a transport failure left the outcome unknown', async () => {
    broadcastSuiTxMock.mockResolvedValue({
      status: 'failed',
      code: 'BROADCAST_TRANSPORT_ERROR',
      retryable: true,
      cause: new Error('fetch failed'),
    })

    await expect(execute()).resolves.toEqual({
      digest: derivedDigest,
      effects: '',
    })
  })
})
