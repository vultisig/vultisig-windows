// @vitest-environment happy-dom
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import {
  QbtcClaimSnapshot,
  QbtcClaimUtxo,
} from '@vultisig/core-chain/chains/cosmos/qbtc/claim/ClaimableUtxo'
import { getQbtcClaimUtxos } from '@vultisig/core-chain/chains/cosmos/qbtc/claim/getClaimableUtxos'
import { ReactNode } from 'react'
import { ThemeProvider } from 'styled-components'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { QbtcClaimPage } from './QbtcClaimPage'

const { claimRunner } = vi.hoisted(() => ({ claimRunner: vi.fn() }))

vi.mock(
  '@vultisig/core-chain/chains/cosmos/qbtc/claim/getClaimableUtxos',
  () => ({ getQbtcClaimUtxos: vi.fn() })
)
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string) => key,
    i18n: { language: 'en' },
  }),
}))
vi.mock('@core/ui/vault/state/currentVault', () => ({
  useCurrentVaultSecurityType: () => 'fast',
}))
vi.mock('@core/ui/vault/state/currentVaultCoins', () => ({
  useCurrentVaultAddress: () => 'bc1qvault',
}))
vi.mock('@lib/ui/navigation/hooks/useNavigateBack', () => ({
  useNavigateBack: () => vi.fn(),
}))
vi.mock('@lib/ui/layout/ScreenLayout/ScreenLayout', () => ({
  ScreenLayout: ({ children }: { children: ReactNode }) => <>{children}</>,
}))
vi.mock('@core/ui/mpc/fast/FastVaultPasswordModal', () => ({
  FastVaultPasswordModal: ({
    showModal,
    onFinish,
  }: {
    showModal: boolean
    onFinish: (value: { password: string }) => void
  }) =>
    showModal ? (
      <button onClick={() => onFinish({ password: 'secret' })}>password</button>
    ) : null,
}))
vi.mock('./ClaimRunner', () => ({
  ClaimRunner: (props: { onError: (error: Error) => void }) => {
    claimRunner(props)
    return (
      <button onClick={() => props.onError(new Error('claim failed'))}>
        fail
      </button>
    )
  },
}))

const claimable: QbtcClaimUtxo = {
  txid: 'aa'.repeat(32),
  vout: 0,
  amount: 365,
  bitcoinAmount: 365,
  blockHeight: 949302,
  state: 'claimable',
}

const snapshot = (
  overrides: Partial<QbtcClaimSnapshot> = {}
): QbtcClaimSnapshot => ({
  utxos: [claimable],
  lastProcessedBlock: '981994',
  bitcoinTip: 982000,
  claimsDisabled: false,
  snapshotLoaded: true,
  ...overrides,
})

const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms))

// The extra tick lets React Query deliver the refreshed result.
const waitForRefresh = () => flush(60_001)

const renderPage = async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <ThemeProvider theme={darkTheme}>
        <QbtcClaimPage />
      </ThemeProvider>
    </QueryClientProvider>
  )
  await flush()
}

const isClaimButtonDisabled = () => {
  fireEvent.click(screen.getByRole('button', { name: 'qbtc_claim_all' }))
  const isDialogOpen = screen.queryByText('password') !== null
  return !isDialogOpen
}

const openPasswordDialog = () => {
  fireEvent.click(screen.getByRole('checkbox'))
  fireEvent.click(screen.getByRole('button', { name: 'qbtc_claim_all' }))
}

describe('QbtcClaimPage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.mocked(getQbtcClaimUtxos).mockReset().mockResolvedValue(snapshot())
    claimRunner.mockClear()
  })

  afterEach(() => {
    cleanup()
    vi.useRealTimers()
  })

  it('claims the selected outputs after the password is entered', async () => {
    await renderPage()
    openPasswordDialog()
    fireEvent.click(screen.getByText('password'))

    expect(claimRunner).toHaveBeenCalledWith(
      expect.objectContaining({ utxos: [claimable], password: 'secret' })
    )
  })

  it.each<[string, QbtcClaimUtxo[]]>([
    ['stops being claimable', [{ ...claimable, state: 'not-entitled' }]],
    ['is spent', []],
    ['changes its claimable amount', [{ ...claimable, amount: 100 }]],
  ])(
    'does not submit an output that %s while the password dialog is open',
    async (_, utxos) => {
      await renderPage()
      openPasswordDialog()

      vi.mocked(getQbtcClaimUtxos).mockResolvedValue(snapshot({ utxos }))
      await waitForRefresh()
      fireEvent.click(screen.getByText('password'))

      expect(claimRunner).not.toHaveBeenCalled()
      expect(screen.getByText('qbtc_claim_selection_changed')).toBeTruthy()
    }
  )

  it('keeps the claim button disabled after a refresh fails, until one succeeds', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('checkbox'))

    vi.mocked(getQbtcClaimUtxos).mockRejectedValueOnce(new Error('offline'))
    await waitForRefresh()
    expect(screen.getByText('qbtc_claim_failed_to_load')).toBeTruthy()
    expect(isClaimButtonDisabled()).toBe(true)

    await waitForRefresh()
    expect(screen.queryByText('qbtc_claim_failed_to_load')).toBeNull()
    expect(isClaimButtonDisabled()).toBe(false)
  })

  it('keeps the claim button disabled while claims are disabled', async () => {
    await renderPage()
    fireEvent.click(screen.getByRole('checkbox'))

    vi.mocked(getQbtcClaimUtxos).mockResolvedValue(
      snapshot({ claimsDisabled: true })
    )
    await waitForRefresh()
    expect(screen.getByText('qbtc_claim_disabled_notice')).toBeTruthy()
    expect(isClaimButtonDisabled()).toBe(true)
  })

  it('keeps the claim button disabled after a failed claim until statuses refresh', async () => {
    await renderPage()
    openPasswordDialog()
    fireEvent.click(screen.getByText('password'))

    let finishRefresh = (_: QbtcClaimSnapshot) => {}
    vi.mocked(getQbtcClaimUtxos).mockImplementationOnce(
      () => new Promise(resolve => (finishRefresh = resolve))
    )
    fireEvent.click(screen.getByText('fail'))
    await flush()
    expect(screen.getByText('claim failed')).toBeTruthy()
    expect(isClaimButtonDisabled()).toBe(true)

    finishRefresh(snapshot())
    await flush()
    expect(isClaimButtonDisabled()).toBe(false)
  })
})
