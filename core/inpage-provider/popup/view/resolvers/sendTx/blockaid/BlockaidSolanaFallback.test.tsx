// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { ThemeProvider } from 'styled-components'
import { afterEach, expect, it, vi } from 'vitest'

import { BlockaidSimulationContent } from './BlockaidSimulationContent'

vi.mock('lottie-react', () => ({ default: () => null }))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@core/ui/mpc/keysign/fee/useKeysignFee', () => ({
  useKeysignFee: () => ({ data: 1100000n, isPending: false, error: null }),
}))
afterEach(cleanup)

it('keeps sender, network and fee visible without a simulation or scalar recipient', () => {
  const address = '11111111111111111111111111111111'
  const keysignPayload = create(KeysignPayloadSchema, {
    coin: { ...chainFeeCoin.Solana, address },
    toAmount: '0',
    signData: { case: 'signSolana', value: { rawTransactions: ['preview'] } },
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <ThemeProvider theme={darkTheme}>
        <BlockaidSimulationContent
          chain={Chain.Solana}
          keysignPayload={keysignPayload}
          address={address}
          getCoin={async () => chainFeeCoin.Solana}
          blockaidSimulationQuery={{
            data: undefined,
            isPending: false,
            error: new Error('Unavailable'),
          }}
          networkFeeProps={{
            keysignPayload,
            chain: Chain.Solana,
            transactionPayload: {
              serialized: {
                chain: Chain.Solana,
                data: ['preview'],
                skipBroadcast: true,
              },
            },
            feeSettings: null,
            setFeeSettings: () => undefined,
          }}
        />
      </ThemeProvider>
    </QueryClientProvider>
  )
  expect(screen.getByText(address)).toBeDefined()
  expect(screen.getByText('Solana')).toBeDefined()
  expect(screen.getByText('0.0011 SOL')).toBeDefined()
  expect(screen.queryByText('you_are_sending')).toBeNull()
})
