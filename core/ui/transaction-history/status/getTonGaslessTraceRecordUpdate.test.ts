import { Chain } from '@vultisig/core-chain/Chain'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { SendTransactionRecord, TransactionRecordStatus } from '../core'

const lookupTonGaslessTraceIdMock = vi.hoisted(() => vi.fn())

vi.mock('../../mpc/keysign/tx/findTonGaslessTraceId', () => ({
  lookupTonGaslessTraceId: (input: unknown) =>
    lookupTonGaslessTraceIdMock(input),
}))

import { getTonGaslessTraceRecordUpdate } from './getTonGaslessTraceRecordUpdate'

// The gasless send in issue #5318: its signed body's hash, and its trace.
const bodyHash =
  '1426cf514e8581a22d01373c2fbc0ffdf219769cbd6d1687f6cfe36b7d7f4973'
const traceId =
  'aed800c9b8ab4d0f6a13969a53f6079c32cbe47868d00c1fc340767237d5ee94'
const walletAddress = 'UQAY2mWGg4yn7Swg5-pCKBb4sGCRDzLu-Czxn5hI-ND6-vJ6'
const usdtMaster = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs'

type TonSendInput = {
  status?: TransactionRecordStatus
  chain?: Chain
  tokenId?: string
  tonTraceCheckedAt?: string
}

const tonSend = ({
  status = 'confirmed',
  chain = Chain.Ton,
  tokenId = usdtMaster,
  tonTraceCheckedAt,
}: TonSendInput = {}): SendTransactionRecord => ({
  id: 'send-1',
  vaultId: 'vault',
  type: 'send',
  status,
  chain,
  timestamp: '2026-11-29T10:29:00.000Z',
  txHash: bodyHash,
  explorerUrl: `https://tonviewer.com/transaction/${bodyHash}`,
  fiatValue: '',
  data: {
    fromAddress: walletAddress,
    toAddress: 'UQCM1VGC',
    amount: '0.842097',
    token: 'USDT',
    tokenLogo: 'usdt',
    tokenId,
    decimals: 6,
    tonTraceCheckedAt,
  },
})

describe('getTonGaslessTraceRecordUpdate', () => {
  beforeEach(() => {
    lookupTonGaslessTraceIdMock.mockReset()
  })

  it('swaps a body hash for its trace id and marks the record checked', async () => {
    lookupTonGaslessTraceIdMock.mockResolvedValue({ status: 'found', traceId })

    const update = await getTonGaslessTraceRecordUpdate(tonSend())

    expect(update?.txHash).toBe(traceId)
    expect(update?.explorerUrl).toContain(traceId)
    expect(update?.status).toBe('confirmed')
    expect(update?.data.tonTraceCheckedAt).toEqual(expect.any(String))
    expect(lookupTonGaslessTraceIdMock).toHaveBeenCalledWith({
      by: 'body_hash',
      hash: bodyHash,
      walletAddress,
    })
  })

  it('only marks the record checked when its hash is no body hash', async () => {
    lookupTonGaslessTraceIdMock.mockResolvedValue({ status: 'notFound' })

    const update = await getTonGaslessTraceRecordUpdate(tonSend())

    expect(update?.txHash).toBe(bodyHash)
    expect(update?.explorerUrl).toBe(
      `https://tonviewer.com/transaction/${bodyHash}`
    )
    expect(update?.data.tonTraceCheckedAt).toEqual(expect.any(String))
  })

  it('leaves the record unchecked while its trace is not built', async () => {
    lookupTonGaslessTraceIdMock.mockResolvedValue({ status: 'untraced' })

    await expect(getTonGaslessTraceRecordUpdate(tonSend())).resolves.toBeNull()
  })

  it('leaves the record unchecked when the lookup could not page through every match', async () => {
    lookupTonGaslessTraceIdMock.mockResolvedValue({ status: 'incomplete' })

    await expect(getTonGaslessTraceRecordUpdate(tonSend())).resolves.toBeNull()
  })

  it('leaves the record unchecked when the indexer cannot be reached', async () => {
    lookupTonGaslessTraceIdMock.mockRejectedValue(new Error('network'))

    await expect(getTonGaslessTraceRecordUpdate(tonSend())).resolves.toBeNull()
  })

  it('never asks again about a checked record', async () => {
    await expect(
      getTonGaslessTraceRecordUpdate(
        tonSend({ tonTraceCheckedAt: '2026-11-29T10:30:00.000Z' })
      )
    ).resolves.toBeNull()
    expect(lookupTonGaslessTraceIdMock).not.toHaveBeenCalled()
  })

  it('leaves records that have not confirmed alone', async () => {
    await expect(
      getTonGaslessTraceRecordUpdate(tonSend({ status: 'pending' }))
    ).resolves.toBeNull()
    expect(lookupTonGaslessTraceIdMock).not.toHaveBeenCalled()
  })

  it('leaves native TON sends alone, which the relay never carries', async () => {
    const record = tonSend()

    await expect(
      getTonGaslessTraceRecordUpdate({
        ...record,
        data: { ...record.data, tokenId: undefined },
      })
    ).resolves.toBeNull()
    expect(lookupTonGaslessTraceIdMock).not.toHaveBeenCalled()
  })

  it('leaves other chains alone', async () => {
    await expect(
      getTonGaslessTraceRecordUpdate(tonSend({ chain: Chain.Solana }))
    ).resolves.toBeNull()
    expect(lookupTonGaslessTraceIdMock).not.toHaveBeenCalled()
  })
})
