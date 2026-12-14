// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { OtherChain } from '@vultisig/core-chain/Chain'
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
vi.mock('../../verify/components/TransactionOverviewFiatAmount', () => ({
  TransactionOverviewFiatAmount: () => null,
}))
vi.mock('../../tx/FeeAmount', () => ({ KeysignFeeAmount: () => null }))
vi.mock('./JoinKeysignSwapVerify', () => ({
  JoinKeysignSwapVerify: () => null,
}))
vi.mock('../../tx/swap/getSwapPayloadRefusalMessage', () => ({
  getSwapPayloadRefusalMessage: () => undefined,
}))

// transfer_keep_alive of 5 TAO to the account made of 0x11 bytes.
const method = `0x050300${'11'.repeat(32)}0700f2052a01`

const show = (extra: Record<string, unknown> = {}) => {
  const value = create(KeysignPayloadSchema, {
    coin: {
      chain: OtherChain.Bittensor,
      address: 'sender',
      ticker: 'TAO',
      decimals: 9,
      isNativeToken: true,
    },
    toAddress: 'untrusted recipient',
    toAmount: 'not an amount',
    memo: JSON.stringify({ method, genesisHash: '0x00' }),
    blockchainSpecific: { case: 'polkadotSpecific', value: {} },
    ...extra,
  })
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

const acceptTermsAndJoin = () => {
  screen.queryAllByRole('checkbox').forEach(input => fireEvent.click(input))
  fireEvent.click(screen.getByRole('button', { name: 'join_keysign' }))
}

afterEach(cleanup)

describe('Substrate dApp co-signer approval', () => {
  it('shows the signed call, not the wire summary', () => {
    const onFinish = show()

    expect(
      screen.getByTestId('transaction-overview-amount').textContent
    ).toContain('5TAO')
    expect(document.body.textContent).not.toContain('untrusted recipient')
    acceptTermsAndJoin()
    expect(onFinish).toHaveBeenCalledOnce()
  })

  it.each<Record<string, unknown>>([
    {
      contractPayload: {
        case: 'wasmExecuteContractPayload',
        value: { coins: [{ denom: 'USDC', amount: '1' }] },
      },
    },
    { swapPayload: { case: 'swapkitSwapPayload', value: {} } },
    {
      signData: {
        case: 'signRipple',
        value: { rawJson: '{"TransactionType":"AccountSet"}' },
      },
    },
  ])('blocks a call carrying %o', extra => {
    const onFinish = show(extra)

    acceptTermsAndJoin()
    expect(onFinish).not.toHaveBeenCalled()
  })
})
