// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { JoinKeysignTransactionVerify } from './JoinKeysignTransactionVerify'

vi.mock('lottie-react', () => ({ default: () => null }))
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

vi.mock('../../tx/sui/useSuiPtbMetadata', () => ({
  useSuiPtbMetadataQuery: () => ({}),
}))

const unsignedTxMsg =
  'AAACAgAAypo7AAAAAAAHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIDc3VpA1NVSQAAACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIEY29pbgxyZWRlZW1fZnVuZHMBBwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACA3N1aQNTVUkAAQEAAAEBAgAAAQEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAoAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAApkAAAAAAAAAMDGLQAAAAAAAgE0BQAAAAAAAAE1BQAAAAAAAAAAIDWDSorBfKSPsUrI+ZwXyYdH6V3QcpSuQaRrOCJGpEmbTmG8AA=='

const sender = `0x${'a'.padStart(64, '0')}`
const recipient = `0x${'1'.padStart(64, '0')}`

const payload = (bytes = unsignedTxMsg) =>
  create(KeysignPayloadSchema, {
    coin: {
      chain: Chain.Sui,
      address: sender,
      ticker: 'SUI',
      decimals: 9,
      isNativeToken: true,
    },
    blockchainSpecific: { case: 'suicheSpecific', value: {} },
    swapPayload: {
      case: 'swapkitSwapPayload',
      value: { txPayload: Buffer.from(bytes, 'base64') },
    },
    signData: { case: 'signSui', value: { unsignedTxMsg: bytes } },
  })

const show = (value = payload()) => {
  const onFinish = vi.fn()
  const client = new QueryClient()
  const view = (value: ReturnType<typeof payload>) => (
    <ThemeProvider theme={darkTheme}>
      <QueryClientProvider client={client}>
        <JoinKeysignTransactionVerify value={value} onFinish={onFinish} />
      </QueryClientProvider>
    </ThemeProvider>
  )
  const result = render(view(value))
  return {
    onFinish,
    rerender: (value: ReturnType<typeof payload>) =>
      result.rerender(view(value)),
  }
}

afterEach(cleanup)

describe('Sui co-signer approval', () => {
  it('displays the commands and actual destination after the swap summary', () => {
    const { onFinish } = show()
    expect(screen.getByText(recipient)).toBeDefined()
    expect(screen.getByText('0. sui_call_coin_redeem_funds')).toBeDefined()
    expect(screen.getByText('1. sui_transfer_objects')).toBeDefined()
    expect(
      screen
        .getByText('swap summary')
        .compareDocumentPosition(screen.getByText(recipient))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
    const button = screen.getByRole('button', { name: 'join_keysign' })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.click(screen.getByRole('checkbox'))
    const enabledButton = screen.getByRole('button', { name: 'join_keysign' })
    expect(enabledButton.hasAttribute('disabled')).toBe(false)
    fireEvent.click(enabledButton)
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it('refuses an unreadable request even after the earlier request was accepted', () => {
    const { rerender, onFinish } = show()
    fireEvent.click(screen.getByRole('checkbox'))
    rerender(payload('invalid'))
    expect(screen.getByText('failed_to_process_transaction')).toBeDefined()
    const button = screen.getByRole('button', { name: 'join_keysign' })
    expect(button.hasAttribute('disabled')).toBe(true)
    fireEvent.click(button)
    expect(onFinish).not.toHaveBeenCalled()
  })
})
