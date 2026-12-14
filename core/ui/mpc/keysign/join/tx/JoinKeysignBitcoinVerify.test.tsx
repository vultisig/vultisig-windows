// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen } from '@testing-library/react'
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
vi.mock('./JoinKeysignTxOverview', () => ({
  JoinKeysignTxOverview: () => <div>sender and network</div>,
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
vi.mock('../../tx/swap/getSwapPayloadRefusalMessage', () => ({
  getSwapPayloadRefusalMessage: () => undefined,
}))
vi.mock(
  '@core/ui/defi/chain/solana/kamino/verify/readKaminoKeysignTransaction',
  () => ({
    readKaminoKeysignTransaction: () => ({ unrelated: true }),
  })
)
vi.mock(
  '@core/ui/defi/chain/solana/kamino/verify/KaminoTransactionSummary',
  () => ({ KaminoTransactionSummary: () => null })
)
vi.mock(
  '@core/ui/defi/chain/solana/kamino/verify/KaminoUnreadableTransaction',
  () => ({ KaminoUnreadableTransaction: () => null })
)

afterEach(cleanup)

describe('Bitcoin co-signer approval', () => {
  it.each([false, true])(
    'always includes the signed outputs (swap summary: %s)',
    withSwap => {
      const value = create(KeysignPayloadSchema, {
        coin: {
          chain: Chain.Bitcoin,
          ticker: 'BTC',
          decimals: 8,
          isNativeToken: true,
        },
        toAddress: 'misleading envelope address',
        toAmount: '10000',
        signData: {
          case: 'signBitcoin',
          value: {
            outputs: [
              { scriptPubKey: `0014${'11'.repeat(20)}`, amount: 1000n },
              {
                scriptPubKey: `0014${'22'.repeat(20)}`,
                amount: 9000n,
                isChange: true,
              },
            ],
          },
        },
        swapPayload: withSwap
          ? { case: 'swapkitSwapPayload', value: {} }
          : undefined,
      })
      render(
        <QueryClientProvider client={new QueryClient()}>
          <ThemeProvider theme={darkTheme}>
            <JoinKeysignTransactionVerify
              value={value}
              onFinish={() => undefined}
            />
          </ThemeProvider>
        </QueryClientProvider>
      )
      expect(
        screen.getByText('bc1qzyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3h8ffkz')
      ).toBeDefined()
      expect(
        screen.getByText('bc1qyg3zyg3zyg3zyg3zyg3zyg3zyg3zyg3zc6v074')
      ).toBeDefined()
      expect(screen.getByText('0.00001 BTC')).toBeDefined()
      expect(screen.getByText('0.00009 BTC')).toBeDefined()
      expect(screen.queryByText('misleading envelope address')).toBeNull()
      if (withSwap) expect(screen.getByText('swap summary')).toBeDefined()
    }
  )
})
