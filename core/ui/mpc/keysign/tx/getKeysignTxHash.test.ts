import { TW } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { Tx } from '@vultisig/core-chain/tx'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const findTonGaslessTraceIdMock = vi.hoisted(() => vi.fn())

vi.mock('@vultisig/core-chain/chains/ton/gasless/request', () => ({
  isTonGaslessRequest: (boc: string) => boc === 'gasless-boc',
}))

vi.mock('./findTonGaslessTraceId', () => ({
  findTonGaslessTraceId: (input: unknown) => findTonGaslessTraceIdMock(input),
}))

vi.mock('./getTonRelayMessageHash', () => ({
  getTonRelayMessageHash: (external: string) =>
    external === 'external-boc' ? 'external-message-hash' : undefined,
}))

import { getKeysignTxHash } from './getKeysignTxHash'

const tonTx = (encoded: string): Tx<typeof Chain.Ton> => ({
  hash: 'body-hash',
  data: TW.TheOpenNetwork.Proto.SigningOutput.create({ encoded }),
})

describe('getKeysignTxHash', () => {
  beforeEach(() => {
    findTonGaslessTraceIdMock.mockReset()
  })

  it('looks up the trace from the external message the relay reported', async () => {
    findTonGaslessTraceIdMock.mockResolvedValue('trace-id')

    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('gasless-boc'),
        broadcastTxHash: 'external-boc',
      })
    ).resolves.toBe('trace-id')
    expect(findTonGaslessTraceIdMock).toHaveBeenCalledWith({
      by: 'msg_hash',
      hash: 'external-message-hash',
    })
  })

  it('keeps the external message hash when the trace is not indexed', async () => {
    findTonGaslessTraceIdMock.mockResolvedValue(undefined)

    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('gasless-boc'),
        broadcastTxHash: 'external-boc',
      })
    ).resolves.toBe('external-message-hash')
  })

  it('falls back to the body when the relay reply is unreadable', async () => {
    findTonGaslessTraceIdMock.mockResolvedValue('trace-id')

    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('gasless-boc'),
        broadcastTxHash: 'garbage',
        walletAddress: 'wallet',
      })
    ).resolves.toBe('trace-id')
    expect(findTonGaslessTraceIdMock).toHaveBeenCalledWith({
      by: 'body_hash',
      hash: 'body-hash',
      walletAddress: 'wallet',
    })
  })

  it('looks up the trace when a gasless broadcast fell back to the body hash', async () => {
    findTonGaslessTraceIdMock.mockResolvedValue('trace-id')

    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('gasless-boc'),
        broadcastTxHash: 'body-hash',
        walletAddress: 'wallet',
      })
    ).resolves.toBe('trace-id')
    expect(findTonGaslessTraceIdMock).toHaveBeenCalledWith({
      by: 'body_hash',
      hash: 'body-hash',
      walletAddress: 'wallet',
    })
  })

  it('looks up the trace when a gasless broadcast reported no hash', async () => {
    findTonGaslessTraceIdMock.mockResolvedValue('trace-id')

    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('gasless-boc'),
        walletAddress: 'wallet',
      })
    ).resolves.toBe('trace-id')
  })

  it('keeps the body hash when the trace is not indexed', async () => {
    findTonGaslessTraceIdMock.mockResolvedValue(undefined)

    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('gasless-boc'),
        broadcastTxHash: 'body-hash',
        walletAddress: 'wallet',
      })
    ).resolves.toBe('body-hash')
  })

  it('keeps the compiled hash for a direct TON send', async () => {
    await expect(
      getKeysignTxHash({
        chain: Chain.Ton,
        tx: tonTx('direct-boc'),
        broadcastTxHash: 'network-hash',
      })
    ).resolves.toBe('body-hash')
    expect(findTonGaslessTraceIdMock).not.toHaveBeenCalled()
  })

  it('keeps the compiled hash on other chains', async () => {
    await expect(
      getKeysignTxHash({
        chain: Chain.Solana,
        tx: {
          hash: 'compiled-signature',
          data: TW.Solana.Proto.SigningOutput.create({
            encoded: 'gasless-boc',
          }),
        },
        broadcastTxHash: 'network-signature',
      })
    ).resolves.toBe('compiled-signature')
    expect(findTonGaslessTraceIdMock).not.toHaveBeenCalled()
  })
})
