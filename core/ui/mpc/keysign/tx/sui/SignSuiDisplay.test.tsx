// @vitest-environment happy-dom
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { cleanup, render, screen } from '@testing-library/react'
import { ReactNode } from 'react'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('@lib/ui/layout/Collapse', () => ({
  Collapse: ({ children }: { children: ReactNode }) => children,
}))
vi.mock('./useSuiPtbMetadata', () => ({
  useSuiPtbMetadataQuery: () => ({ data: undefined }),
}))
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: { amount?: string }) =>
      options?.amount ? `${key}(${options.amount})` : key,
  }),
}))

import { SignSuiDisplay } from './SignSuiDisplay'
import { SuiFundsWithdrawalSource, SuiTxData } from './types'

const sender =
  '0x000000000000000000000000000000000000000000000000000000000000000a'
const framework =
  '0x0000000000000000000000000000000000000000000000000000000000000002'

const addressBalanceSend = (
  coinType: string,
  maxAmount: string,
  withdrawFrom: SuiFundsWithdrawalSource
): SuiTxData => ({
  sender,
  gasData: { payment: [], owner: sender, price: '100', budget: '3000000' },
  inputs: [
    { kind: 'fundsWithdrawal', maxAmount, coinType, withdrawFrom },
    { kind: 'pure', bytes: Buffer.alloc(32, 1).toString('base64') },
  ],
  commands: [
    {
      kind: 'MoveCall',
      package: framework,
      module: 'coin',
      function: 'redeem_funds',
      typeArguments: [coinType],
      arguments: [{ kind: 'Input', index: 0 }],
    },
    {
      kind: 'TransferObjects',
      objects: [{ kind: 'Result', index: 0 }],
      address: { kind: 'Input', index: 1 },
    },
  ],
})

const show = (data: SuiTxData) => {
  render(
    <ThemeProvider theme={darkTheme}>
      <SignSuiDisplay data={data} />
    </ThemeProvider>
  )
}

describe('SignSuiDisplay address-balance send', () => {
  afterEach(cleanup)

  it('shows a SUI withdrawal in SUI with the redeem_funds label', () => {
    show(
      addressBalanceSend(`${framework}::sui::SUI`, '1000000000', {
        kind: 'Sender',
      })
    )

    expect(
      screen.getByText('[0] sui_input_funds_withdrawal · SUI')
    ).toBeTruthy()
    expect(
      screen.getByText('sui_funds_withdrawal_from_sender(1 SUI)')
    ).toBeTruthy()
    expect(screen.getByText('0. sui_call_coin_redeem_funds')).toBeTruthy()
    expect(screen.getByText('sui_type_arguments: SUI')).toBeTruthy()
    expect(
      screen.getByText('sui_arguments: sui_param_withdrawal=Input 0')
    ).toBeTruthy()
    expect(screen.getByText('0.003 SUI')).toBeTruthy()
  })

  it('shows a token withdrawal in base units with canonical coinType', () => {
    const usdcType =
      '0xdba34672e30cb065b1f93e3ab55318768fd6fef66c15942c9f7cb846e2f900e7::usdc::USDC'
    show(addressBalanceSend(usdcType, '1000000', { kind: 'Sponsor' }))

    expect(
      screen.getByText('[0] sui_input_funds_withdrawal · USDC')
    ).toBeTruthy()
    expect(
      screen.getByText(
        'sui_funds_withdrawal_from_sponsor(sui_base_units(1000000))'
      )
    ).toBeTruthy()
    expect(screen.getByText(usdcType)).toBeTruthy()
  })

  it('shows the funder for a SenderAllowance withdrawal', () => {
    const funder =
      '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const allowance =
      '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'
    show(
      addressBalanceSend(`${framework}::sui::SUI`, '1000000000', {
        kind: 'SenderAllowance',
        funder,
        allowance,
      })
    )

    expect(
      screen.getByText('sui_funds_withdrawal_from_allowance(1 SUI)')
    ).toBeTruthy()
    expect(screen.getByText(funder)).toBeTruthy()
  })

  it('renders a withdrawal typed as a primitive instead of crashing', () => {
    show(addressBalanceSend('u64', '5', { kind: 'Sender' }))

    expect(
      screen.getByText('sui_funds_withdrawal_from_sender(sui_base_units(5))')
    ).toBeTruthy()
  })
})
