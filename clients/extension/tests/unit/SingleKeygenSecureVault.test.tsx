// @vitest-environment happy-dom
import { SingleKeygenSecureVault } from '@clients/extension/src/components/settings/singleKeygen/SingleKeygenSecureVault'
import { fireEvent, render, screen } from '@testing-library/react'
import { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'

const goBack = vi.hoisted(() => vi.fn())

vi.mock('@core/ui/state/core', () => ({
  useCore: () => ({ goBack }),
}))

vi.mock('@core/ui/mpc/keygen/reshare/ReshareVaultFlowProviders', () => ({
  ReshareVaultFlowProviders: ({ children }: { children: ReactNode }) =>
    children,
}))

vi.mock('@core/ui/mpc/keygen/state/currentKeygenOperationType', () => ({
  KeygenOperationProvider: ({ children }: { children: ReactNode }) => children,
}))

vi.mock('@core/ui/mpc/keygen/singleKeygen/SingleKeygenActionProvider', () => ({
  SingleKeygenActionProvider: ({ children }: { children: ReactNode }) =>
    children,
}))

vi.mock('@core/ui/mpc/keygen/reshare/ReshareSecureVaultFlow', () => ({
  ReshareSecureVaultFlow: () => <div data-testid="device-count-picker" />,
}))

vi.mock('@core/ui/mpc/keygen/peers/KeygenPeerDiscoveryStep', () => ({
  KeygenPeerDiscoveryStep: ({
    onFinish,
    onBack,
  }: {
    onFinish: () => void
    onBack: () => void
  }) => (
    <div data-testid="peer-discovery">
      <button onClick={onFinish}>Continue</button>
      <button onClick={onBack}>Back</button>
    </div>
  ),
}))

vi.mock('@core/ui/mpc/session/StartMpcSessionFlow', () => ({
  StartMpcSessionFlow: ({ render }: { render: () => ReactNode }) => render(),
}))

vi.mock('@core/ui/mpc/keygen/flow/KeygenFlow', () => ({
  KeygenFlow: ({ onBack }: { onBack: () => void }) => (
    <div data-testid="keygen-flow">
      <button onClick={onBack}>Back to peers</button>
    </div>
  ),
}))

describe('SingleKeygenSecureVault', () => {
  it('starts at peer discovery and returns there from keygen', () => {
    render(<SingleKeygenSecureVault />)

    expect(screen.getByTestId('peer-discovery')).toBeTruthy()
    expect(screen.queryByTestId('device-count-picker')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Continue' }))
    expect(screen.getByTestId('keygen-flow')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Back to peers' }))
    expect(screen.getByTestId('peer-discovery')).toBeTruthy()
    expect(screen.queryByTestId('device-count-picker')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(goBack).toHaveBeenCalledOnce()
  })
})
