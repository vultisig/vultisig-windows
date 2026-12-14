// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import * as kaminoReview from '@core/ui/defi/chain/solana/kamino/verify/readKaminoKeysignTransaction'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import {
  AuthorityType,
  createRevokeInstruction,
  createSetAuthorityInstruction,
  createSyncNativeInstruction,
  createTransferCheckedInstruction,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from '@solana/spl-token'
import {
  AddressLookupTableAccount,
  Connection,
  PublicKey,
  SystemProgram,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { initWasm } from '@trustwallet/wallet-core'
import { kaminoVaultRegistry } from '@vultisig/core-chain/chains/solana/kamino/registry'
import { buildUnsignedStakingTx } from '@vultisig/core-chain/chains/solana/staking/tx/buildUnsignedStakingTx'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ReactNode } from 'react'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { SignSolanaDisplay } from '../../tx/components/SignSolanaDisplay'
import { useSolanaReview } from '../../tx/solana/useSolanaReview'
import { JoinKeysignTransactionVerify } from './JoinKeysignTransactionVerify'

vi.mock('lottie-react', () => ({ default: () => null }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { count?: number }) =>
      options?.count === undefined ? key : `${key} (${options.count})`,
  }),
}))
vi.mock(
  '@core/ui/defi/chain/solana/kamino/verify/KaminoTransactionSummary',
  () => ({
    KaminoTransactionSummary: () => <div>verified Kamino summary</div>,
  })
)
vi.mock('@core/ui/dapp/DappRequestBanner', () => ({
  DappRequestBanner: () => null,
}))
vi.mock('@core/ui/chain/security/blockaid/tx/BlockaidTxScan', () => ({
  BlockaidTxScan: () => null,
}))
vi.mock('@core/ui/vault/hooks/useAddressBookNameForAddress', () => ({
  useAddressBookNameForAddress: () => undefined,
}))
vi.mock('@core/ui/vault/hooks/useVaultNameForAddress', () => ({
  useVaultNameForAddress: () => undefined,
}))
vi.mock('@core/ui/vault/state/currentVault', () => ({
  useCurrentVault: () => ({ name: 'Test vault' }),
}))
vi.mock('@core/ui/chain/tx/utils/useDecodedContractCall', () => ({
  useDecodedContractCall: () => null,
}))
vi.mock(
  '@core/ui/mpc/keysign/transaction-decoding/useThorchainInboundAddresses',
  () => ({ useThorchainInboundAddresses: () => [] })
)
vi.mock('../../tx/FeeAmount', () => ({
  KeysignFeeAmount: () => <span>fee</span>,
}))
vi.mock(
  '@core/ui/mpc/keysign/verify/components/TransactionOverviewFiatAmount',
  () => ({ TransactionOverviewFiatAmount: () => null })
)
vi.mock('@core/ui/chain/coin/icon/CoinIcon', () => ({ CoinIcon: () => null }))
vi.mock('@core/ui/chain/coin/icon/ChainEntityIcon', () => ({
  ChainEntityIcon: () => null,
}))
vi.mock('@core/ui/chain/coin/verification/TokenVerificationBadge', () => ({
  TokenVerificationBadge: () => null,
}))
vi.mock('./JoinKeysignSwapVerify', () => ({
  JoinKeysignSwapVerify: () => <div>swap summary</div>,
}))
vi.mock('./JoinKeysignLpVerify', () => ({ JoinKeysignLpVerify: () => null }))
vi.mock('./JoinKeysignLimitOrderVerify', () => ({
  JoinKeysignLimitOrderVerify: () => null,
}))
vi.mock('./JoinKeysignLimitOrderCancelVerify', () => ({
  JoinKeysignLimitOrderCancelVerify: () => null,
}))

const sender = new PublicKey(new Uint8Array(32).fill(1))
const a = new PublicKey(new Uint8Array(32).fill(2))
const b = new PublicKey(new Uint8Array(32).fill(3))
const transfer = (lamports: bigint) =>
  SystemProgram.transfer({ fromPubkey: sender, toPubkey: a, lamports })
const raw = (
  instructions: TransactionInstruction[],
  tables: AddressLookupTableAccount[] = []
) =>
  Buffer.from(
    new VersionedTransaction(
      new TransactionMessage({
        payerKey: sender,
        recentBlockhash: PublicKey.default.toBase58(),
        instructions,
      }).compileToV0Message(tables)
    ).serialize()
  ).toString('base64')
const coin = {
  chain: 'Solana',
  address: sender.toBase58(),
  ticker: 'SOL',
  decimals: 9,
  isNativeToken: true,
}
const payload = (transactions: string[], swap = false) =>
  create(KeysignPayloadSchema, {
    coin,
    toAddress: '',
    toAmount: '0',
    signData: { case: 'signSolana', value: { rawTransactions: transactions } },
    swapPayload: swap
      ? {
          case: 'oneinchSwapPayload',
          value: {
            fromCoin: coin,
            toCoin: {
              ...coin,
              isNativeToken: false,
              contractAddress: b.toBase58(),
            },
            fromAmount: '1000000000',
            toAmountDecimal: '100',
          },
        }
      : undefined,
  })
const show = (element: ReactNode) => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: 1, retryDelay: 0 } },
  })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ThemeProvider theme={darkTheme}>{children}</ThemeProvider>
    </QueryClientProvider>
  )
  return { ...render(element, { wrapper }), client }
}
const ReviewHarness = ({ transactions }: { transactions: string[] }) => {
  const value = useSolanaReview({ signData: payload(transactions).signData })
  return (
    <>
      <SignSolanaDisplay value={value} />
      <button disabled={!!value.disabledMessage}>approve</button>
      <span data-testid="reason">{value.disabledMessage}</span>
    </>
  )
}
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Solana review on both approval routes', () => {
  it.each([
    [AuthorityType.MintTokens, 'solana_review_permission_mint_tokens'],
    [AuthorityType.FreezeAccount, 'solana_review_permission_freeze_account'],
  ])(
    'names the permission changed by an authority instruction: %s',
    (type, label) => {
      show(
        <ReviewHarness
          transactions={[
            raw([createSetAuthorityInstruction(a, sender, type, b)]),
          ]}
        />
      )
      expect(screen.getByText(label)).toBeDefined()
      expect(screen.getByText(a.toBase58())).toBeDefined()
      expect(screen.getByText(b.toBase58())).toBeDefined()
    }
  )

  it.each([TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID])(
    'reviews a delegate revocation without asking for an acknowledgement (%s)',
    program => {
      show(
        <ReviewHarness
          transactions={[
            raw([createRevokeInstruction(a, sender, [], program)]),
          ]}
        />
      )
      expect(screen.getByText('revoke_approval')).toBeDefined()
      expect(screen.getByText(a.toBase58())).toBeDefined()
      expect(screen.queryByRole('checkbox')).toBeNull()
      expect(
        screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
      ).toBe(false)
    }
  )

  it.each([
    { op: 'delegate', votePubkey: b.toBase58(), lamports: 2_000_000_000n },
    { op: 'unstake', stakeAccount: a.toBase58() },
    { op: 'withdraw', stakeAccount: a.toBase58(), lamports: 5_000_000_000n },
  ] as const)(
    'preserves the signed staking overview for $op',
    async stakingPayload => {
      const walletCore = await initWasm()
      const senderBytes = sender.toBytes()
      const stakingTx = buildUnsignedStakingTx({
        walletCore,
        payload: stakingPayload,
        sender: sender.toBase58(),
        hexPublicKey: Buffer.from(senderBytes).toString('hex'),
        recentBlockHash: PublicKey.default.toBase58(),
        priorityFeePrice: 100_000n,
        priorityFeeLimit: 200_000,
      })
      const value = payload([stakingTx])
      value.toAmount = 'untrusted summary amount'
      value.toAddress = 'untrusted summary recipient'
      show(
        <JoinKeysignTransactionVerify
          value={value}
          onFinish={() => undefined}
        />
      )
      if (stakingPayload.op === 'delegate') {
        expect(screen.getByText('you_are_staking')).toBeDefined()
        expect(screen.getAllByText('validator_address')).toHaveLength(2)
        expect(screen.getAllByText(b.toBase58())).toHaveLength(2)
      } else {
        expect(
          screen.getAllByText('solana_staking_stake_account')
        ).toHaveLength(2)
        expect(screen.getAllByText(a.toBase58())).toHaveLength(2)
        if (stakingPayload.op === 'withdraw') {
          expect(screen.getAllByText('5.0 SOL')).toHaveLength(2)
          expect(screen.getByText('destination_address')).toBeDefined()
        } else {
          expect(screen.getByText('you_are_unstaking')).toBeDefined()
        }
      }
      expect(screen.queryByText('untrusted summary recipient')).toBeNull()
      expect(screen.queryByText('solana_review_unknown_action')).toBeNull()
      expect(screen.queryByLabelText('solana_review_acknowledge')).toBeNull()
    }
  )

  it('fetches a newer lookup snapshot when a request uses a newly appended index', async () => {
    const table = new AddressLookupTableAccount({
      key: b,
      state: {
        deactivationSlot: 18446744073709551615n,
        lastExtendedSlot: 0,
        lastExtendedSlotStartIndex: 0,
        addresses: [a],
      },
    })
    const added = new PublicKey(new Uint8Array(32).fill(4))
    const extended = new AddressLookupTableAccount({
      key: b,
      state: { ...table.state, addresses: [a, added] },
    })
    const fetchTable = vi
      .spyOn(Connection.prototype, 'getAddressLookupTable')
      .mockResolvedValueOnce({ context: { slot: 1 }, value: table })
      .mockResolvedValueOnce({ context: { slot: 2 }, value: extended })
    const result = show(
      <ReviewHarness transactions={[raw([transfer(1n)], [table])]} />
    )
    await waitFor(() => expect(screen.getByText(a.toBase58())).toBeDefined())
    result.rerender(
      <ReviewHarness transactions={[raw([transfer(2n)], [table])]} />
    )
    expect(fetchTable).toHaveBeenCalledTimes(1)
    result.rerender(
      <ReviewHarness
        transactions={[
          raw(
            [
              SystemProgram.transfer({
                fromPubkey: sender,
                toPubkey: added,
                lamports: 3n,
              }),
            ],
            [extended]
          ),
        ]}
      />
    )
    expect(
      screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
    ).toBe(true)
    await waitFor(() =>
      expect(screen.getByText(added.toBase58())).toBeDefined()
    )
    expect(fetchTable).toHaveBeenCalledTimes(2)
    expect(
      screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
    ).toBe(false)
  })
  it.each([81, 255])(
    'renders exact token amounts with %s decimals',
    decimals => {
      show(
        <ReviewHarness
          transactions={[
            raw([
              createTransferCheckedInstruction(
                sender,
                b,
                a,
                sender,
                1n,
                decimals
              ),
            ]),
          ]}
        />
      )
      expect(
        screen.getByText(`0.${'0'.repeat(decimals - 1)}1 solana_review_tokens`)
      ).toBeDefined()
      expect(screen.getByText(a.toBase58())).toBeDefined()
      expect(
        screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
      ).toBe(false)
    }
  )

  it.each([false, true])(
    'shows every transfer alongside swap context: %s',
    swap => {
      const value = payload(
        [
          raw([transfer(1_000_000_000n)]),
          raw([
            SystemProgram.transfer({
              fromPubkey: sender,
              toPubkey: b,
              lamports: 9_000_000_000n,
            }),
          ]),
        ],
        swap
      )
      value.toAmount = 'not-an-amount'
      value.toAddress = 'untrusted summary recipient'
      show(
        <JoinKeysignTransactionVerify
          value={value}
          onFinish={() => undefined}
        />
      )
      expect(screen.getByText('1.0 SOL')).toBeDefined()
      expect(screen.getByText('9.0 SOL')).toBeDefined()
      expect(screen.getByText(a.toBase58())).toBeDefined()
      expect(screen.getByText(b.toBase58())).toBeDefined()
      expect(screen.queryByText('untrusted summary recipient')).toBeNull()
      expect(screen.queryByTestId('transaction-overview-amount')).toBeNull()
      if (swap) expect(screen.getByText('swap summary')).toBeDefined()
      screen
        .queryAllByRole('checkbox')
        .forEach(checkbox => fireEvent.click(checkbox))
      expect(
        screen
          .getByRole('button', { name: 'join_keysign' })
          .hasAttribute('disabled')
      ).toBe(false)
    }
  )

  it('requires a separate acknowledgement for an opaque swap plus a direct send', () => {
    const opaque = new TransactionInstruction({
      programId: b,
      keys: [],
      data: Buffer.from([8]),
    })
    show(
      <JoinKeysignTransactionVerify
        value={payload([raw([opaque, transfer(9_000_000_000n)])], true)}
        onFinish={() => undefined}
      />
    )
    expect(screen.getByText('9.0 SOL')).toBeDefined()
    expect(
      screen
        .getByRole('button', { name: 'join_keysign' })
        .hasAttribute('disabled')
    ).toBe(true)
    fireEvent.click(screen.getByLabelText('solana_review_acknowledge'))
    expect(
      screen
        .getByRole('button', { name: 'join_keysign' })
        .hasAttribute('disabled')
    ).toBe(false)
  })

  it('binds opaque-action acknowledgement to the exact transaction bytes', () => {
    const opaque = new TransactionInstruction({
      programId: b,
      keys: [],
      data: Buffer.from([8]),
    })
    const result = show(
      <ReviewHarness transactions={[raw([opaque, transfer(1n)])]} />
    )
    expect(
      screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
    ).toBe(true)
    fireEvent.click(screen.getByLabelText('solana_review_acknowledge'))
    expect(
      screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
    ).toBe(false)
    result.rerender(
      <ReviewHarness transactions={[raw([opaque, transfer(9n)])]} />
    )
    expect(
      screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
    ).toBe(true)
  })

  it('shows a zero instruction count for a decoded empty message', () => {
    show(<ReviewHarness transactions={[raw([])]} />)
    expect(
      screen.getByText('transaction #1 · solana_review_instructions (0)')
    ).toBeDefined()
  })

  it('blocks malformed bytes without offering an opaque-action bypass', () => {
    show(<ReviewHarness transactions={['not-a-transaction']} />)
    expect(screen.getByText('transaction #1 · failed_to_load')).toBeDefined()
    expect(
      screen.getByRole('button', { name: 'approve' }).hasAttribute('disabled')
    ).toBe(true)
    expect(screen.queryByRole('checkbox')).toBeNull()
    expect(screen.getByTestId('reason').textContent).toBe(
      'solana_review_unavailable'
    )
  })

  const reviewTable = new AddressLookupTableAccount({
    key: b,
    state: {
      deactivationSlot: 18446744073709551615n,
      lastExtendedSlot: 0,
      lastExtendedSlotStartIndex: 0,
      addresses: [a],
    },
  })

  it('keeps approval disabled after a lookup failure and recovers on Retry', async () => {
    const fetchTable = vi
      .spyOn(Connection.prototype, 'getAddressLookupTable')
      .mockRejectedValue(new Error('RPC unavailable'))
    show(
      <ReviewHarness
        transactions={[raw([transfer(1_000_000_000n)], [reviewTable])]}
      />
    )
    const approval = screen.getByRole('button', { name: 'approve' })
    expect(approval.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('transaction #1 · loading')).toBeDefined()
    const retry = await screen.findByRole('button', { name: 'retry' })
    expect(screen.getByText('transaction #1 · failed_to_load')).toBeDefined()
    expect(
      screen.getByText(/failed_to_load solana_review_lookup_description/)
    ).toBeDefined()
    expect(fetchTable).toHaveBeenCalledTimes(2)
    expect(approval.hasAttribute('disabled')).toBe(true)

    fetchTable.mockResolvedValue({ context: { slot: 2 }, value: reviewTable })
    fireEvent.click(retry)
    expect(await screen.findByText(a.toBase58())).toBeDefined()
    expect(approval.hasAttribute('disabled')).toBe(false)
    expect(screen.queryByRole('button', { name: 'retry' })).toBeNull()
  })

  it('drops a cached lookup table after RPC confirms it is absent', async () => {
    const fetchTable = vi
      .spyOn(Connection.prototype, 'getAddressLookupTable')
      .mockResolvedValue({ context: { slot: 1 }, value: reviewTable })
    const { client } = show(
      <ReviewHarness
        transactions={[raw([transfer(1_000_000_000n)], [reviewTable])]}
      />
    )
    const approval = screen.getByRole('button', { name: 'approve' })
    expect(await screen.findByText(a.toBase58())).toBeDefined()
    expect(approval.hasAttribute('disabled')).toBe(false)

    const refetch = () =>
      act(() =>
        client.refetchQueries({ queryKey: ['solana-review-lookup-tables'] })
      )
    fetchTable.mockRejectedValue(new Error('RPC unavailable'))
    await refetch()
    expect(screen.getByText(a.toBase58())).toBeDefined()
    expect(approval.hasAttribute('disabled')).toBe(false)

    fetchTable.mockResolvedValue({ context: { slot: 2 }, value: null })
    await refetch()
    const retry = await screen.findByRole('button', { name: 'retry' })
    expect(screen.queryByText(a.toBase58())).toBeNull()
    expect(approval.hasAttribute('disabled')).toBe(true)

    fetchTable.mockResolvedValue({ context: { slot: 3 }, value: reviewTable })
    fireEvent.click(retry)
    expect(await screen.findByText(a.toBase58())).toBeDefined()
    expect(approval.hasAttribute('disabled')).toBe(false)
  })

  it('allows an independently verified Kamino review to join offline', async () => {
    vi.spyOn(kaminoReview, 'readKaminoKeysignTransaction').mockReturnValue({
      decoded: {
        operation: 'deposit',
        amountBaseUnits: 1_000_000n,
        descriptor: kaminoVaultRegistry[0],
        signer: sender.toBase58(),
        strandsWrappedSolRent: false,
      },
    })
    const fetchTable = vi
      .spyOn(Connection.prototype, 'getAddressLookupTable')
      .mockResolvedValue({ context: { slot: 1 }, value: null })
    const value = payload([
      raw([createSyncNativeInstruction(a)], [reviewTable]),
    ])
    show(
      <JoinKeysignTransactionVerify value={value} onFinish={() => undefined} />
    )
    const join = screen.getByRole('button', { name: 'join_keysign' })
    expect(join.hasAttribute('disabled')).toBe(false)
    expect(screen.getByText('verified Kamino summary')).toBeDefined()
    expect(screen.queryByLabelText('solana_review_acknowledge')).toBeNull()
    expect(await screen.findByText('failed_to_load')).toBeDefined()
    expect(join.hasAttribute('disabled')).toBe(false)

    fetchTable.mockResolvedValue({ context: { slot: 2 }, value: reviewTable })
    fireEvent.click(screen.getByRole('button', { name: 'retry' }))
    expect(
      await screen.findByText('solana_review_unknown_action')
    ).toBeDefined()
    expect(screen.queryByLabelText('solana_review_acknowledge')).toBeNull()
    expect(join.hasAttribute('disabled')).toBe(false)
  })
})
