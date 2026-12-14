// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { StartKeysignPromptProps } from '@core/ui/mpc/keysign/prompt/StartKeysignPromptProps'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ThemeProvider } from 'styled-components'
import { afterEach, expect, it, vi } from 'vitest'

import { SendTxOverview } from './SendTxOverview'

const { usePayloadQuery, usePopupInput } = vi.hoisted(() => ({
  usePayloadQuery: vi.fn(),
  usePopupInput: vi.fn(),
}))

vi.mock('lottie-react', () => ({ default: () => null }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@core/inpage-provider/popup/view/state/input', () => ({
  usePopupInput,
}))
vi.mock('./keysignPayload/query', () => ({
  useSendTxKeysignPayloadQuery: usePayloadQuery,
}))
vi.mock('./components/DappRequestHeader', () => ({
  DappRequestHeader: () => null,
}))
vi.mock('./blockaid/useBlockaidSimulationQuery', () => ({
  useBlockaidSimulationQuery: () => ({ isPending: false, data: null }),
}))
vi.mock('@core/ui/chain/providers/WalletCoreProvider', () => ({
  useAssertWalletCore: () => ({}),
}))
vi.mock('@core/ui/chain/coin/queries/useBalanceQuery', () => ({
  useBalanceQuery: () => ({ isPending: false, data: 0n }),
}))
vi.mock('@core/ui/chain/coin/useGetCoin', () => ({
  useGetCoin: () => async () => chainFeeCoin.Solana,
}))
vi.mock('@core/ui/vault/state/currentVault', () => ({
  useCurrentVaultNullablePublicKey: () => undefined,
}))
vi.mock('@core/ui/state/core', () => ({
  useCore: () => ({ goBack: vi.fn() }),
}))
vi.mock('@core/ui/chain/security/blockaid/tx/BlockaidTxScan', () => ({
  BlockaidTxScan: () => null,
}))
vi.mock(
  '@core/ui/chain/security/blockaid/tx/queries/useBlockaidTxScanQuery',
  () => ({ useBlockaidTxScanQuery: () => ({ isScanning: false }) })
)
vi.mock('@core/ui/mpc/keysign/fee/useKeysignFee', () => ({
  useKeysignFee: () => ({ data: 5_000n, isPending: false, error: null }),
}))
vi.mock('@core/ui/mpc/keysign/prompt/StartKeysignPrompt', () => ({
  StartKeysignPrompt: ({
    disabledMessage,
    keysignPayload,
  }: StartKeysignPromptProps) => (
    <button disabled={!!disabledMessage || !keysignPayload}>
      sign_transaction
    </button>
  ),
}))

afterEach(cleanup)

it('shows each instruction and requires acknowledgement before enabling signing', () => {
  const payerKey = new PublicKey(new Uint8Array(32).fill(1))
  const recipient = new PublicKey(new Uint8Array(32).fill(2))
  const message = new TransactionMessage({
    payerKey,
    recentBlockhash: PublicKey.default.toBase58(),
    instructions: [
      ComputeBudgetProgram.requestHeapFrame({ bytes: 32_768 }),
      SystemProgram.transfer({
        fromPubkey: payerKey,
        toPubkey: recipient,
        lamports: 1_000_000n,
      }),
    ],
  }).compileToV0Message()
  const transactions = [
    Buffer.from(new VersionedTransaction(message).serialize()).toString(
      'base64'
    ),
  ]
  const inputCoin = chainFeeCoin.Solana
  const coin = { ...inputCoin, address: payerKey.toBase58() }
  usePopupInput.mockReturnValue({
    serialized: { chain: coin.chain, data: transactions, skipBroadcast: true },
  })
  usePayloadQuery.mockReturnValue({
    isPending: false,
    data: create(KeysignPayloadSchema, {
      coin,
      toAmount: '0',
      signData: {
        case: 'signSolana',
        value: { rawTransactions: transactions },
      },
    }),
    refetch: vi.fn(),
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider theme={darkTheme}>
        <SendTxOverview
          parsedTx={{
            coin,
            customTxData: {
              solana: { raw: { inputCoin, inAmount: '0', transactions } },
            },
          }}
        />
      </ThemeProvider>
    </QueryClientProvider>
  )

  expect(screen.getByText('0.001 SOL')).toBeDefined()
  expect(screen.getByText(recipient.toBase58())).toBeDefined()
  expect(screen.getByText('solana_review_unknown_action')).toBeDefined()

  const sign = screen.getByRole('button', { name: 'sign_transaction' })
  expect(sign.hasAttribute('disabled')).toBe(true)
  fireEvent.click(screen.getByLabelText('solana_review_acknowledge'))
  expect(sign.hasAttribute('disabled')).toBe(false)
})
