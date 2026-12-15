// @vitest-environment happy-dom
import { BackupOverviewScreen } from '@core/ui/vault/backup/BackupOverviewScreen'
import { DeviceCountPicker } from '@core/ui/vault/create/setup-vault/DeviceCountPicker'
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

describe('DeviceCountPicker', () => {
  it('steps through device counts with plus and minus buttons and submits the active index', () => {
    const onSubmit = vi.fn()
    render(
      <ThemeProvider theme={darkTheme}>
        <DeviceCountPicker onBack={vi.fn()} onSubmit={onSubmit} />
      </ThemeProvider>
    )

    const picker = screen.getByTestId('device-count-picker')
    const minus = screen.getByTestId('device-count-minus')
    const plus = screen.getByTestId('device-count-plus')

    expect(picker.getAttribute('data-selection-ready')).toBe('true')
    expect(picker.getAttribute('data-selection-index')).toBe('0')
    expect(screen.getByRole('status').textContent).toBe('1')
    expect(minus).toHaveProperty('disabled', true)

    fireEvent.click(plus)
    fireEvent.click(plus)
    fireEvent.click(plus)
    expect(picker.getAttribute('data-selection-index')).toBe('3')
    expect(screen.getByRole('status').textContent).toBe('4+')
    expect(plus).toHaveProperty('disabled', true)

    fireEvent.click(minus)
    expect(picker.getAttribute('data-selection-index')).toBe('2')

    fireEvent.click(screen.getByText('get_started'))
    expect(onSubmit).toHaveBeenCalledWith(2)
  })

  it('updates selection on slider pointer drag and keyboard navigation', () => {
    render(
      <ThemeProvider theme={darkTheme}>
        <DeviceCountPicker onBack={vi.fn()} onSubmit={vi.fn()} />
      </ThemeProvider>
    )

    const picker = screen.getByTestId('device-count-picker')
    const slider = screen.getByTestId('device-count-slider')
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 300,
      bottom: 28,
      width: 300,
      height: 28,
      toJSON: () => ({}),
    })

    // Secondary mouse button must not start a drag or mutate selection.
    fireEvent.pointerDown(slider, { clientX: 290, pointerId: 1, button: 2 })
    expect(picker.getAttribute('data-selection-index')).toBe('0')

    fireEvent.pointerDown(slider, { clientX: 14, pointerId: 1, button: 0 })
    // A second concurrent pointer must not hijack an active drag.
    fireEvent.pointerMove(slider, { clientX: 290, pointerId: 2 })
    expect(picker.getAttribute('data-selection-index')).toBe('0')

    fireEvent.pointerMove(slider, { clientX: 290, pointerId: 1 })
    fireEvent.lostPointerCapture(slider, { pointerId: 1 })
    // Hover moves after lost pointer capture must not mutate selection.
    fireEvent.pointerMove(slider, { clientX: 14, pointerId: 1 })
    expect(picker.getAttribute('data-selection-index')).toBe('3')

    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(picker.getAttribute('data-selection-index')).toBe('2')

    fireEvent.keyDown(slider, { key: 'Home' })
    expect(picker.getAttribute('data-selection-index')).toBe('0')

    fireEvent.keyDown(slider, { key: 'End' })
    expect(picker.getAttribute('data-selection-index')).toBe('3')
  })

  it('disables submit and shows renderBelowMin below minSelectableIndex while keeping controls interactive', () => {
    const onSubmit = vi.fn()
    render(
      <ThemeProvider theme={darkTheme}>
        <DeviceCountPicker
          onBack={vi.fn()}
          onSubmit={onSubmit}
          initialIndex={1}
          minSelectableIndex={1}
          submitText="next"
          belowMinSubmitText="min_devices_required"
          renderBelowMin={index => (
            <div data-testid="below-min">below:{index}</div>
          )}
        />
      </ThemeProvider>
    )

    fireEvent.click(screen.getByTestId('device-count-minus'))
    expect(screen.getByTestId('below-min').textContent).toBe('below:0')
    const disabledButton = screen
      .getByText('min_devices_required')
      .closest('button')
    expect(disabledButton).toHaveProperty('disabled', true)

    fireEvent.click(screen.getByTestId('device-count-plus'))
    expect(screen.queryByTestId('below-min')).toBeNull()

    fireEvent.click(screen.getByText('next'))
    expect(onSubmit).toHaveBeenCalledWith(1)
  })

  it('hides the 3-device recommendation marker when minSelectableIndex requires 4+ devices', () => {
    render(
      <ThemeProvider theme={darkTheme}>
        <DeviceCountPicker
          onBack={vi.fn()}
          onSubmit={vi.fn()}
          initialIndex={3}
          minSelectableIndex={3}
        />
      </ThemeProvider>
    )

    expect(screen.queryByTestId('device-count-recommended-dot')).toBeNull()
    expect(screen.queryByText('deviceCountPicker.recommended')).toBeNull()
  })
})
