// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { cleanup, render, screen } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { JoinKeysignTxOverview } from './JoinKeysignTxOverview'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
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
  KeysignFeeAmount: () => <div>fee</div>,
}))
vi.mock('@core/ui/mpc/keysign/verify/VerifyTransactionOverview', () => ({
  VerifyTransactionOverview: () => (
    <div data-testid="scalar-summary">scalar summary</div>
  ),
}))

afterEach(cleanup)

describe('Bitcoin co-signer envelope metadata', () => {
  it('does not render a scalar amount or recipient for a signed output list', () => {
    const value = create(KeysignPayloadSchema, {
      coin: {
        chain: Chain.Bitcoin,
        ticker: 'BTC',
        address: 'sender',
        decimals: 8,
        isNativeToken: true,
      },
      toAddress: 'untrusted summary recipient',
      toAmount: 'not-an-amount',
      signData: {
        case: 'signBitcoin',
        value: {
          outputs: [{ amount: 1000n, scriptPubKey: `0014${'11'.repeat(20)}` }],
        },
      },
    })
    render(
      <ThemeProvider theme={darkTheme}>
        <JoinKeysignTxOverview value={value} />
      </ThemeProvider>
    )
    expect(screen.getByText('sender')).toBeDefined()
    expect(screen.getByText('fee')).toBeDefined()
    expect(screen.queryByTestId('scalar-summary')).toBeNull()
    expect(screen.queryByText('untrusted summary recipient')).toBeNull()
  })
})
