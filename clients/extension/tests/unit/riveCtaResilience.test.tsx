// @vitest-environment happy-dom
import { BackupOverviewScreen } from '@core/ui/vault/backup/BackupOverviewScreen'
import { VaultSetupOverviewContent } from '@core/ui/vault/create/setup-vault/vault-setup-overview/VaultSetupOverviewContent'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { fireEvent, render, screen } from '@testing-library/react'
import { ThemeProvider } from 'styled-components'
import { describe, expect, it, vi } from 'vitest'

vi.mock('@rive-app/react-webgl2', () => ({
  useRive: () => ({
    rive: null,
    RiveComponent: () => <canvas data-testid="rive-canvas" />,
  }),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey: string }) => <>{i18nKey}</>,
}))

describe('Rive CTA resilience', () => {
  it('keeps VaultSetupOverviewContent Get started enabled when Rive fails to initialize', () => {
    const onGetStarted = vi.fn()
    render(
      <ThemeProvider theme={darkTheme}>
        <VaultSetupOverviewContent
          selectedDeviceCount={1}
          onBack={vi.fn()}
          onGetStarted={onGetStarted}
        />
      </ThemeProvider>
    )

    fireEvent.click(screen.getByText('get_started'))
    expect(onGetStarted).toHaveBeenCalledTimes(1)
  })

  it('keeps BackupOverviewScreen Continue enabled when Rive fails to initialize', () => {
    const onFinish = vi.fn()
    render(
      <ThemeProvider theme={darkTheme}>
        <BackupOverviewScreen userDeviceCount={2} onFinish={onFinish} />
      </ThemeProvider>
    )

    fireEvent.click(screen.getByText('continue'))
    expect(onFinish).toHaveBeenCalledTimes(1)
  })
})
