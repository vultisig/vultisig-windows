// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import {
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, renderHook, waitFor } from '@testing-library/react'
import {
  KeysignPayload,
  KeysignPayloadSchema,
} from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ReactNode } from 'react'
import { afterEach, expect, it, vi } from 'vitest'

import { getKeysignFeeAmount } from './tronMemoFee'
import { useKeysignFee } from './useKeysignFee'

vi.mock('../../../chain/providers/WalletCoreProvider', () => ({
  useAssertWalletCore: () => ({}),
}))
vi.mock('../../../vault/state/currentVault', () => ({
  useCurrentVaultNullablePublicKey: () => 'fixture-public-key',
}))
vi.mock('./tronMemoFee', () => ({ getKeysignFeeAmount: vi.fn(async () => 7n) }))
afterEach(() => {
  cleanup()
  vi.clearAllMocks()
})
const show = (value: KeysignPayload) => {
  const client = new QueryClient()
  return renderHook(() => useKeysignFee(value), {
    wrapper: ({ children }: { children: ReactNode }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  })
}
it('uses message fees on the common hook used by initiating and joining screens', async () => {
  const sender = new PublicKey(new Uint8Array(32).fill(1))
  const raw = Buffer.from(
    new VersionedTransaction(
      new TransactionMessage({
        payerKey: sender,
        recentBlockhash: PublicKey.default.toBase58(),
        instructions: [
          SystemProgram.transfer({
            fromPubkey: sender,
            toPubkey: PublicKey.default,
            lamports: 1n,
          }),
        ],
      }).compileToV0Message()
    ).serialize()
  ).toString('base64')
  const value = create(KeysignPayloadSchema, {
    coin: { chain: 'Solana' },
    signData: { case: 'signSolana', value: { rawTransactions: [raw, raw] } },
  })
  const { result } = show(value)
  await waitFor(() => expect(result.current.data).toBe(10_000n))
  expect(getKeysignFeeAmount).not.toHaveBeenCalled()
})
it('preserves the existing SDK estimate for generated transactions', async () => {
  const value = create(KeysignPayloadSchema, { coin: { chain: 'Solana' } })
  const { result } = show(value)
  await waitFor(() => expect(result.current.data).toBe(7n))
  expect(getKeysignFeeAmount).toHaveBeenCalledTimes(1)
})
