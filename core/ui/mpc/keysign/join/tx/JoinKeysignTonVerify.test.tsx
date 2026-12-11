// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { beginCell } from '@ton/core'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { SwapKitSwapPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/swapkit_swap_payload_pb'
import { ThemeProvider } from 'styled-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { JoinKeysignTransactionVerify } from './JoinKeysignTransactionVerify'

const simulation = vi.hoisted(() => vi.fn())
vi.mock('lottie-react', () => ({ default: () => null }))
vi.mock('@core/ui/chain/tx/utils/useTonSimulation', () => ({
  useTonSimulation: simulation,
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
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
vi.mock('@core/ui/vault/state/currentVaultCoins', () => ({
  useCurrentVaultCoins: () => [],
}))
vi.mock('@core/ui/chain/tx/utils/useDecodedContractCall', () => ({
  useDecodedContractCall: () => null,
}))
vi.mock(
  '@core/ui/mpc/keysign/transaction-decoding/useThorchainInboundAddresses',
  () => ({
    useThorchainInboundAddresses: () => [],
  })
)
vi.mock('@core/ui/chain/coin/icon/CoinIcon', () => ({ CoinIcon: () => null }))
vi.mock('@core/ui/chain/coin/verification/TokenVerificationBadge', () => ({
  TokenVerificationBadge: () => null,
}))
vi.mock('../../tx/FeeAmount', () => ({
  KeysignFeeAmount: () => <span>network fee</span>,
}))
vi.mock('./JoinKeysignSwapVerify', () => ({
  JoinKeysignSwapVerify: () => <div>swap summary</div>,
}))
vi.mock('../../tx/swap/getSwapPayloadRefusalMessage', () => ({
  getSwapPayloadRefusalMessage: () => undefined,
}))

const sender = `0:${'11'.repeat(32)}`
const recipient = `0:${'22'.repeat(32)}`
const otherRecipient = `0:${'33'.repeat(32)}`
const ticker = chainFeeCoin[Chain.Ton].ticker
const payload = () =>
  create(KeysignPayloadSchema, {
    coin: {
      chain: Chain.Ton,
      address: sender,
      ticker,
      decimals: 9,
      isNativeToken: true,
    },
    toAddress: 'untrusted summary recipient',
    toAmount: 'not an amount',
    blockchainSpecific: { case: 'tonSpecific', value: {} },
    signData: {
      case: 'signTon',
      value: {
        tonMessages: [
          { to: recipient, amount: '10000000' },
          { to: otherRecipient, amount: '990000000' },
          { to: otherRecipient, amount: '990000000' },
          { to: sender, amount: '1' },
        ],
      },
    },
  })

const show = (value = payload()) => {
  const onFinish = vi.fn()
  render(
    <ThemeProvider theme={darkTheme}>
      <QueryClientProvider client={new QueryClient()}>
        <JoinKeysignTransactionVerify value={value} onFinish={onFinish} />
      </QueryClientProvider>
    </ThemeProvider>
  )
  return onFinish
}

beforeEach(() => {
  simulation.mockReturnValue({ data: null, isFetching: false, isError: false })
})
afterEach(cleanup)

describe('TON co-signer approval', () => {
  it.each([false, true])(
    'reviews all messages below the summary (swap: %s)',
    withSwap => {
      const value = payload()
      value.swapPayload = withSwap
        ? {
            case: 'swapkitSwapPayload',
            value: create(SwapKitSwapPayloadSchema),
          }
        : { case: undefined }
      const original = structuredClone(value)
      const onFinish = show(value)

      expect(screen.getByText(recipient)).toBeDefined()
      expect(screen.getAllByText(otherRecipient)).toHaveLength(2)
      expect(screen.getByText(`0.01 ${ticker}`)).toBeDefined()
      expect(screen.getAllByText(`0.99 ${ticker}`)).toHaveLength(2)
      expect(screen.getByText(`0.000000001 ${ticker}`)).toBeDefined()
      expect(screen.queryByText('untrusted summary recipient')).toBeNull()
      expect(screen.queryByTestId('transaction-overview-amount')).toBeNull()
      if (withSwap) {
        expect(
          screen
            .getByText('swap summary')
            .compareDocumentPosition(screen.getByText('message 1 · transfer'))
        ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
      } else {
        expect(screen.getByText('network fee')).toBeDefined()
        expect(
          screen
            .getByRole('button', { name: 'join_keysign' })
            .hasAttribute('disabled')
        ).toBe(true)
      }
      screen.queryAllByRole('checkbox').forEach(input => fireEvent.click(input))
      fireEvent.click(screen.getByRole('button', { name: 'join_keysign' }))
      expect(onFinish).toHaveBeenCalledOnce()
      expect(value).toEqual(original)
    }
  )

  it.each(['pending', 'error', 'execution failure'])(
    'retains messages when simulation reports %s',
    status => {
      simulation.mockReturnValue({
        data:
          status === 'execution failure' ? { failure: { cause: null } } : null,
        isFetching: status === 'pending',
        isError: status === 'error',
      })
      show()
      expect(screen.getAllByText(otherRecipient)).toHaveLength(2)
      expect(
        screen.getByText(
          status === 'pending'
            ? 'blockaid_simulation_pending'
            : status === 'error'
              ? 'blockaid_simulation_failed'
              : 'ton_simulation_will_fail'
        )
      ).toBeDefined()
    }
  )

  it('exposes payload and StateInit for the corresponding message', async () => {
    const value = payload()
    if (value.signData.case !== 'signTon') throw new Error('Expected TON')
    const data = beginCell()
      .storeUint(123, 32)
      .endCell()
      .toBoc()
      .toString('base64')
    value.signData.value.tonMessages[1].payload = data
    value.signData.value.tonMessages[2].stateInit = data
    show(value)
    const buttons = screen.getAllByRole('button', {
      name: 'transaction_details',
    })
    expect(buttons).toHaveLength(2)
    buttons.forEach(button => fireEvent.click(button))
    expect(await screen.findByText(/"payload":/)).toHaveProperty(
      'textContent',
      expect.stringContaining(data)
    )
    expect(screen.getByText(/"stateInit":/)).toHaveProperty(
      'textContent',
      expect.stringContaining(data)
    )
  })

  it.each([false, true])(
    'blocks an unreadable list, even after accepting terms (swap: %s)',
    withSwap => {
      const value = payload()
      if (value.signData.case !== 'signTon') throw new Error('Expected TON')
      value.signData.value.tonMessages[1].amount = '-1'
      if (withSwap) {
        value.swapPayload = create(KeysignPayloadSchema, {
          swapPayload: { case: 'swapkitSwapPayload', value: {} },
        }).swapPayload
      }
      const onFinish = show(value)
      expect(screen.getByText('failed_to_process_transaction')).toBeDefined()
      screen.queryAllByRole('checkbox').forEach(input => fireEvent.click(input))
      const join = screen.getByRole('button', { name: 'join_keysign' })
      expect(join.hasAttribute('disabled')).toBe(true)
      fireEvent.click(join)
      expect(onFinish).not.toHaveBeenCalled()
    }
  )
})
