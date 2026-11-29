import { beforeEach, describe, expect, it, vi } from 'vitest'

const queryUrlMock = vi.hoisted(() => vi.fn())

vi.mock('@vultisig/lib-utils/query/queryUrl', () => ({
  queryUrl: (url: string) => queryUrlMock(url),
}))

vi.mock('@vultisig/lib-utils/sleep', () => ({
  sleep: async () => {},
}))

import {
  findTonGaslessTraceId,
  lookupTonGaslessTraceId,
} from './findTonGaslessTraceId'

// The wallet tx of the gasless send in issue #5318, as toncenter returns it.
const bodyHash =
  '1426cf514e8581a22d01373c2fbc0ffdf219769cbd6d1687f6cfe36b7d7f4973'
const traceIdBase64 = 'rtgAybirTQ9qE5aaU/YHnDLL5Hho0Awfw0B2cjfV7pQ='
const traceIdHex =
  'aed800c9b8ab4d0f6a13969a53f6079c32cbe47868d00c1fc340767237d5ee94'
// The sender's W5 wallet, as the vault stores it and as toncenter lists it.
const walletAddress = 'UQAY2mWGg4yn7Swg5-pCKBb4sGCRDzLu-Czxn5hI-ND6-vJ6'
const walletAccount =
  '0:18DA6586838CA7ED2C20E7EA422816F8B060910F32EEF82CF19F9848F8D0FAFA'
// The relay's highload wallet, which sent the wallet that message.
const otherAccount =
  '0:147CB558F69A4D95D99F76A6D600E839172EECBF4C06D1A2695F430274FA956F'
const copiesPage = (size: number) =>
  Array.from({ length: size }, () => ({
    account: otherAccount,
    trace_id: 'b3RoZXI=',
  }))
const bodyLookup = { by: 'body_hash', hash: bodyHash, walletAddress } as const

describe('findTonGaslessTraceId', () => {
  beforeEach(() => {
    queryUrlMock.mockReset()
  })

  it('returns the trace id as hex, looked up by body hash', async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [{ account: walletAccount, trace_id: traceIdBase64 }],
    })

    await expect(findTonGaslessTraceId(bodyLookup)).resolves.toBe(traceIdHex)
    expect(queryUrlMock.mock.calls[0][0]).toContain(`body_hash=${bodyHash}`)
  })

  it('looks up by external message hash', async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [{ account: walletAccount, trace_id: traceIdBase64 }],
    })

    await expect(
      findTonGaslessTraceId({ by: 'msg_hash', hash: 'message-hash' })
    ).resolves.toBe(traceIdHex)
    expect(queryUrlMock.mock.calls[0][0]).toContain('msg_hash=message-hash')
  })

  it('retries until the indexer has the trace', async () => {
    queryUrlMock
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ transactions: [] })
      .mockResolvedValueOnce({
        transactions: [{ account: walletAccount, trace_id: null }],
      })
      .mockResolvedValue({
        transactions: [{ account: walletAccount, trace_id: traceIdBase64 }],
      })

    await expect(findTonGaslessTraceId(bodyLookup)).resolves.toBe(traceIdHex)
    expect(queryUrlMock).toHaveBeenCalledTimes(4)
  })

  it('gives up after a bounded number of attempts', async () => {
    queryUrlMock.mockResolvedValue({ transactions: [] })

    await expect(findTonGaslessTraceId(bodyLookup)).resolves.toBeUndefined()
    expect(queryUrlMock).toHaveBeenCalledTimes(5)
  })
})

describe('lookupTonGaslessTraceId', () => {
  beforeEach(() => {
    queryUrlMock.mockReset()
  })

  it('asks once and returns the trace id as hex', async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [{ account: walletAccount, trace_id: traceIdBase64 }],
    })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'found',
      traceId: traceIdHex,
    })
    expect(queryUrlMock).toHaveBeenCalledTimes(1)
  })

  it('reports no match when the indexer holds no such transaction', async () => {
    queryUrlMock.mockResolvedValue({ transactions: [] })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'notFound',
    })
  })

  it('reports a match whose trace is not built yet', async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [{ account: walletAccount, trace_id: null }],
    })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'untraced',
    })
  })

  it('ignores a transaction carrying the same body on another account', async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [{ account: otherAccount, trace_id: 'b3RoZXI=' }],
    })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'notFound',
    })
  })

  it("picks the wallet's own transaction among copies of its body", async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [
        { account: otherAccount, trace_id: 'b3RoZXI=' },
        { account: walletAccount, trace_id: traceIdBase64 },
      ],
    })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'found',
      traceId: traceIdHex,
    })
    expect(queryUrlMock.mock.calls[0][0]).toContain('limit=100')
  })

  it('takes the match for an external message hash on any account', async () => {
    queryUrlMock.mockResolvedValue({
      transactions: [{ account: otherAccount, trace_id: traceIdBase64 }],
    })

    await expect(
      lookupTonGaslessTraceId({ by: 'msg_hash', hash: 'message-hash' })
    ).resolves.toEqual({ status: 'found', traceId: traceIdHex })
    expect(queryUrlMock.mock.calls[0][0]).toContain('limit=1&')
  })

  it("pages past a full page of copies to the wallet's transaction", async () => {
    queryUrlMock
      .mockResolvedValueOnce({ transactions: copiesPage(100) })
      .mockResolvedValueOnce({
        transactions: [{ account: walletAccount, trace_id: traceIdBase64 }],
      })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'found',
      traceId: traceIdHex,
    })
    expect(queryUrlMock).toHaveBeenCalledTimes(2)
    expect(queryUrlMock.mock.calls[1][0]).toContain('offset=100')
  })

  it('reports no match once the pages run out without the wallet', async () => {
    queryUrlMock
      .mockResolvedValueOnce({ transactions: copiesPage(100) })
      .mockResolvedValueOnce({ transactions: copiesPage(3) })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'notFound',
    })
    expect(queryUrlMock).toHaveBeenCalledTimes(2)
  })

  it('reports an incomplete lookup when copies fill every page it reads', async () => {
    queryUrlMock.mockResolvedValue({ transactions: copiesPage(100) })

    await expect(lookupTonGaslessTraceId(bodyLookup)).resolves.toEqual({
      status: 'incomplete',
    })
    expect(queryUrlMock).toHaveBeenCalledTimes(5)
  })

  it('throws when the indexer cannot be reached', async () => {
    queryUrlMock.mockRejectedValue(new Error('network'))

    await expect(lookupTonGaslessTraceId(bodyLookup)).rejects.toThrow('network')
  })
})
