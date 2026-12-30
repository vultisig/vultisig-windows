// @vitest-environment happy-dom
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { QbtcClaimUtxo } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { ClaimUtxoSelection } from './ClaimUtxoSelection'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      [key, ...Object.values(values ?? {})].join(' '),
    i18n: { language: 'en' },
  }),
}))

const claimable: QbtcClaimUtxo = {
  txid: 'bb'.repeat(32),
  vout: 1,
  amount: 365,
  bitcoinAmount: 365,
  blockHeight: 949302,
  state: 'claimable',
}

const otherClaimable: QbtcClaimUtxo = {
  ...claimable,
  txid: 'cc'.repeat(32),
  amount: 1000,
}

const wait = { blocksRemaining: 4320, etaSeconds: 4320 * 600 }

const waiting: QbtcClaimUtxo = {
  ...claimable,
  txid: 'aa'.repeat(32),
  amount: 3716,
  bitcoinAmount: 3716,
  state: 'waiting',
  ...wait,
}

const waitText =
  'qbtc_claim_estimated_wait 30 days · qbtc_claim_blocks_remaining 4320'

type RenderSelectionInput = {
  utxos: QbtcClaimUtxo[]
  selected?: QbtcClaimUtxo[]
  isSyncDelayed?: boolean
  disabled?: boolean
}

const renderSelection = ({
  utxos,
  selected = [],
  isSyncDelayed = false,
  disabled,
}: RenderSelectionInput) => {
  const onConfirm = vi.fn()
  const onSelectedChange = vi.fn()

  render(
    <ThemeProvider theme={darkTheme}>
      <ClaimUtxoSelection
        utxos={utxos}
        selected={new Set(selected.map(({ txid, vout }) => `${txid}:${vout}`))}
        onSelectedChange={onSelectedChange}
        isSyncDelayed={isSyncDelayed}
        disabled={disabled}
        onConfirm={onConfirm}
      />
    </ThemeProvider>
  )

  return { onConfirm, onSelectedChange }
}

describe('ClaimUtxoSelection', () => {
  afterEach(cleanup)

  it.each<[string, Partial<QbtcClaimUtxo>, string]>([
    ['claimable', { state: 'claimable' }, 'qbtc_claim_ready'],
    ['waiting', { state: 'waiting', ...wait }, waitText],
    [
      'not indexed and unconfirmed',
      { state: 'not-indexed', blockHeight: -1 },
      'qbtc_claim_pending_confirmation',
    ],
    [
      'not indexed and confirmed, with an estimate',
      { state: 'not-indexed', ...wait },
      waitText,
    ],
    [
      'not indexed and confirmed, without an estimate',
      { state: 'not-indexed' },
      'qbtc_claim_waiting_index',
    ],
    ['not entitled', { state: 'not-entitled' }, 'qbtc_claim_not_entitled'],
    [
      'on an unsupported address',
      { state: 'invalid-address' },
      'qbtc_claim_invalid_address',
    ],
    [
      'blocked by disabled claims',
      { state: 'claims-disabled' },
      'qbtc_claim_claims_disabled',
    ],
    [
      'blocked by a loading snapshot',
      { state: 'snapshot-loading' },
      'qbtc_claim_waiting_index',
    ],
  ])('explains an output that is %s', (_, overrides, status) => {
    const utxo = { ...claimable, ...overrides }
    renderSelection({ utxos: [utxo] })

    expect(screen.getByText(status)).toBeTruthy()
    expect(screen.queryAllByRole('checkbox')).toHaveLength(
      utxo.state === 'claimable' ? 1 : 0
    )
  })

  it.each<[string, QbtcClaimUtxo]>([
    ['waiting', waiting],
    ['confirmed but not indexed', { ...waiting, state: 'not-indexed' }],
  ])(
    'replaces the estimate of a %s output while sync is delayed',
    (_, utxo) => {
      renderSelection({ utxos: [utxo], isSyncDelayed: true })

      expect(screen.getByText('qbtc_claim_sync_delayed')).toBeTruthy()
      expect(screen.queryByText(waitText)).toBeNull()
    }
  )

  it('keeps other statuses while sync is delayed', () => {
    renderSelection({
      utxos: [claimable, { ...waiting, state: 'not-indexed', blockHeight: -1 }],
      isSyncDelayed: true,
    })

    expect(screen.getByText('qbtc_claim_ready')).toBeTruthy()
    expect(screen.getByText('qbtc_claim_pending_confirmation')).toBeTruthy()
    expect(screen.queryByText('qbtc_claim_sync_delayed')).toBeNull()
  })

  it('counts and submits only outputs that are still claimable', () => {
    const { onConfirm } = renderSelection({
      utxos: [waiting, claimable],
      // `waiting` and `otherClaimable` were selected before the list refreshed.
      selected: [waiting, claimable, otherClaimable],
    })

    // Once in the header total and once in its row.
    expect(screen.getAllByText('0.00000365 QBTC')).toHaveLength(2)
    fireEvent.click(screen.getByRole('button', { name: 'qbtc_claim_all' }))
    expect(onConfirm).toHaveBeenCalledWith([claimable])
  })

  it('labels a partial selection against the claimable outputs', () => {
    renderSelection({
      utxos: [waiting, claimable, otherClaimable],
      selected: [claimable],
    })

    expect(
      screen.getByRole('button', { name: 'qbtc_claim_count 1 2' })
    ).toBeTruthy()
  })

  it('drops outputs that stopped being claimable when the selection changes', () => {
    const { onSelectedChange } = renderSelection({
      utxos: [waiting, claimable],
      selected: [waiting],
    })

    fireEvent.click(screen.getByRole('checkbox'))
    expect(onSelectedChange).toHaveBeenCalledWith(
      new Set([`${claimable.txid}:${claimable.vout}`])
    )
  })

  it.each([
    ['only unclaimable outputs are selected', [waiting], false],
    ['the claim gate is closed', [claimable], true],
  ])('does not submit when %s', (_, selected, disabled) => {
    const { onConfirm } = renderSelection({
      utxos: [waiting, claimable],
      selected,
      disabled,
    })

    fireEvent.click(screen.getByRole('button', { name: 'qbtc_claim_all' }))
    expect(onConfirm).not.toHaveBeenCalled()
  })
})
