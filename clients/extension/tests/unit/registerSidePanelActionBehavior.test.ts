import { beforeEach, describe, expect, it, vi } from 'vitest'

const applySidePanelActionBehavior = vi.fn(async () => undefined)
const getIsSidePanelEnabled = vi.fn(async () => false)

vi.mock(
  '@clients/extension/src/components/side-panel/applySidePanelActionBehavior',
  () => ({
    applySidePanelActionBehavior,
  })
)
vi.mock('@clients/extension/src/storage/isSidePanelEnabled', () => ({
  getIsSidePanelEnabled,
  isSidePanelEnabledStorageKey: 'isSidePanelEnabled',
}))

describe('registerSidePanelActionBehavior', () => {
  beforeEach(() => {
    vi.resetModules()
    applySidePanelActionBehavior.mockClear()
    getIsSidePanelEnabled.mockClear()
    getIsSidePanelEnabled.mockResolvedValue(false)
  })

  it('no-ops without chrome.sidePanel so Firefox and unit tests stay safe', async () => {
    ;(globalThis as { chrome: unknown }).chrome = {
      storage: { onChanged: { addListener: vi.fn() } },
    }

    const { registerSidePanelActionBehavior } =
      await import('@clients/extension/src/background/registerSidePanelActionBehavior')

    registerSidePanelActionBehavior()

    expect(getIsSidePanelEnabled).not.toHaveBeenCalled()
    expect(applySidePanelActionBehavior).not.toHaveBeenCalled()
  })

  it('applies persisted Chromium side-panel behavior and listens for changes', async () => {
    const addListener = vi.fn()
    getIsSidePanelEnabled.mockResolvedValue(true)
    ;(globalThis as { chrome: unknown }).chrome = {
      sidePanel: {},
      storage: { onChanged: { addListener } },
    }

    const { registerSidePanelActionBehavior } =
      await import('@clients/extension/src/background/registerSidePanelActionBehavior')

    registerSidePanelActionBehavior()
    await Promise.resolve()

    expect(applySidePanelActionBehavior).toHaveBeenCalledWith({ enabled: true })
    expect(addListener).toHaveBeenCalledTimes(1)

    const onChanged = addListener.mock.calls[0]?.[0] as (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string
    ) => void

    onChanged({ isSidePanelEnabled: { newValue: false } }, 'local')
    await Promise.resolve()

    expect(applySidePanelActionBehavior).toHaveBeenCalledWith({
      enabled: false,
    })
  })

  it('skips a stale startup read after a newer preference change', async () => {
    const addListener = vi.fn()
    let resolveStartup: ((enabled: boolean) => void) | undefined
    getIsSidePanelEnabled.mockImplementation(
      () =>
        new Promise<boolean>(resolve => {
          resolveStartup = resolve
        })
    )
    ;(globalThis as { chrome: unknown }).chrome = {
      sidePanel: {},
      storage: { onChanged: { addListener } },
    }

    const { registerSidePanelActionBehavior } =
      await import('@clients/extension/src/background/registerSidePanelActionBehavior')

    registerSidePanelActionBehavior()

    const onChanged = addListener.mock.calls[0]?.[0] as (
      changes: Record<string, { newValue?: unknown }>,
      areaName: string
    ) => void

    onChanged({ isSidePanelEnabled: { newValue: true } }, 'local')
    await Promise.resolve()

    expect(applySidePanelActionBehavior).toHaveBeenCalledTimes(1)
    expect(applySidePanelActionBehavior).toHaveBeenCalledWith({ enabled: true })

    resolveStartup?.(false)
    await Promise.resolve()

    expect(applySidePanelActionBehavior).toHaveBeenCalledTimes(1)
  })
})
