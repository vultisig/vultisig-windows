// @vitest-environment happy-dom
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QbtcClaimUtxo } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ClaimUtxoSelection } from './ClaimUtxoSelection'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: { count?: number; eta?: string }) =>
      key === 'qbtc_claim_waiting'
        ? `${key} ${values?.eta}`
        : key === 'qbtc_claim_blocks_remaining'
          ? `${key} ${values?.count}`
          : key,
    i18n: { language: 'en' },
  }),
}))

const pending: QbtcClaimUtxo = {
  txid: 'aa'.repeat(32),
  vout: 0,
  amount: 3716,
  bitcoinAmount: 3716,
  blockHeight: -1,
  state: 'not-indexed',
}

const confirmed: QbtcClaimUtxo = {
  txid: 'bb'.repeat(32),
  vout: 1,
  amount: 365,
  bitcoinAmount: 365,
  blockHeight: 949302,
  state: 'claimable',
}

const waiting: QbtcClaimUtxo = {
  ...pending,
  blockHeight: 950000,
  state: 'waiting',
  blocksRemaining: 44,
  etaSeconds: 26400,
}

describe('ClaimUtxoSelection', () => {
  afterEach(cleanup)

  it('displays the current pending value but only enables claimable outputs', () => {
    const onConfirm = vi.fn()
    render(
      <ThemeProvider theme={darkTheme}>
        <ClaimUtxoSelection
          utxos={[pending, confirmed]}
          selected={new Set([`${pending.txid}:0`, 'spent:1'])}
          onSelectedChange={vi.fn()}
          onConfirm={onConfirm}
        />
      </ThemeProvider>
    )

    expect(screen.getByText('aaaa...aaaa:0')).toBeTruthy()
    expect(screen.getByText('0.00003716 QBTC')).toBeTruthy()
    expect(screen.getByText('qbtc_claim_pending_confirmation')).toBeTruthy()
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
    expect(screen.getAllByText('0.00000365 QBTC')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'qbtc_claim_all' }))
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('submits only still-claimable selections after the UTXO list refreshes', () => {
    const onConfirm = vi.fn()
    render(
      <ThemeProvider theme={darkTheme}>
        <ClaimUtxoSelection
          utxos={[pending, confirmed]}
          selected={
            new Set([`${pending.txid}:0`, `${confirmed.txid}:1`, 'spent:1'])
          }
          onSelectedChange={vi.fn()}
          onConfirm={onConfirm}
        />
      </ThemeProvider>
    )

    fireEvent.click(screen.getByRole('button', { name: 'qbtc_claim_all' }))
    expect(onConfirm).toHaveBeenCalledWith([confirmed])
  })

  it('shows the RPC-based approximate wait and replaces it with a sync delay notice', () => {
    const props = {
      utxos: [waiting],
      selected: new Set<string>(),
      onSelectedChange: vi.fn(),
      onConfirm: vi.fn(),
    }
    const { rerender } = render(
      <ThemeProvider theme={darkTheme}>
        <ClaimUtxoSelection {...props} />
      </ThemeProvider>
    )
    expect(
      screen.getByText(/qbtc_claim_waiting.*7 hr.*20 min.*44/)
    ).toBeTruthy()
    expect(screen.queryByRole('checkbox')).toBeNull()
    rerender(
      <ThemeProvider theme={darkTheme}>
        <ClaimUtxoSelection {...props} syncDelayed />
      </ThemeProvider>
    )
    expect(screen.getByText('qbtc_claim_sync_delayed')).toBeTruthy()
    expect(screen.queryByText(/qbtc_claim_waiting/)).toBeNull()
  })
})
