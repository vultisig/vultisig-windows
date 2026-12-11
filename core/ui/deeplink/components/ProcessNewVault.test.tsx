// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { ThemeProvider } from '@lib/ui/theme/ThemeProvider'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { KeygenMessageSchema } from '@vultisig/core-mpc/types/vultisig/keygen/v1/keygen_message_pb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { CoreView } from '../../navigation/CoreView'
import { NewVaultData } from '../core'

type DeeplinkViewState = Extract<CoreView, { id: 'deeplink' }>['state']

const url = 'vultisig://vultisig.com?type=NewVault'

const mocks = vi.hoisted(() => {
  const viewState: DeeplinkViewState = { url: '' }

  return { mutate: vi.fn(), goHome: vi.fn(), viewState }
})

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('@lib/ui/loaders/Spinner', () => ({ Spinner: () => null }))
vi.mock('@lib/ui/flow/FlowPendingPageContent', () => ({
  FlowPendingPageContent: () => null,
}))
vi.mock('@core/ui/flow/FlowPageHeader', () => ({ FlowPageHeader: () => null }))
vi.mock('@core/ui/state/core', () => ({
  useCore: () => ({ goHome: mocks.goHome }),
}))
vi.mock('@core/ui/navigation/hooks/useCoreViewState', () => ({
  useCoreViewState: () => [mocks.viewState],
}))
vi.mock('../mutations/useProcessNewVaultMutation', () => ({
  useProcessNewVaultMutation: () => ({
    mutate: mocks.mutate,
    isIdle: true,
    isPending: false,
    data: undefined,
    error: null,
  }),
}))

import { ProcessNewVault } from './ProcessNewVault'

const value: NewVaultData = {
  keygenMsg: create(KeygenMessageSchema, { sessionId: 'session' }),
  tssType: 'Keygen',
}

const renderStep = () =>
  render(
    <ThemeProvider theme={darkTheme}>
      <ProcessNewVault value={value} />
    </ThemeProvider>
  )

describe('ProcessNewVault', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.viewState = { url }
  })

  afterEach(cleanup)

  it('joins on mount when the link needs no confirmation', () => {
    renderStep()

    expect(mocks.mutate).toHaveBeenCalledWith(value)
    expect(screen.queryByText('join_keygen_link_title')).toBeNull()
  })

  describe('when the link requires join confirmation', () => {
    beforeEach(() => {
      mocks.viewState = { url, requiresJoinConfirmation: true }
    })

    it('asks before joining', () => {
      renderStep()

      expect(screen.getByText('join_keygen_link_title')).toBeTruthy()
      expect(screen.getByText('join_keygen_link_message')).toBeTruthy()
      expect(mocks.mutate).not.toHaveBeenCalled()
    })

    it('joins after Join is clicked', () => {
      renderStep()
      fireEvent.click(
        screen.getByRole('button', { name: 'join_keygen_link_confirm' })
      )

      expect(mocks.mutate).toHaveBeenCalledWith(value)
      expect(mocks.goHome).not.toHaveBeenCalled()
    })

    it('goes home without joining when Cancel is clicked', () => {
      renderStep()
      fireEvent.click(screen.getByRole('button', { name: 'cancel' }))

      expect(mocks.goHome).toHaveBeenCalledOnce()
      expect(mocks.mutate).not.toHaveBeenCalled()
    })
  })
})
