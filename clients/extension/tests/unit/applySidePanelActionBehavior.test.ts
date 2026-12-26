import { applySidePanelActionBehavior } from '@clients/extension/src/components/side-panel/applySidePanelActionBehavior'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

describe('applySidePanelActionBehavior', () => {
  const setPanelBehavior = vi.fn(async () => undefined)

  beforeEach(() => {
    setPanelBehavior.mockClear()
    vi.stubGlobal('chrome', {
      sidePanel: { setPanelBehavior },
    })
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('opens the side panel on icon click when enabled', async () => {
    await applySidePanelActionBehavior({ enabled: true })

    expect(setPanelBehavior).toHaveBeenCalledWith({
      openPanelOnActionClick: true,
    })
  })

  it('restores popup-on-click when switching back to popup mode', async () => {
    await applySidePanelActionBehavior({ enabled: false })

    expect(setPanelBehavior).toHaveBeenCalledWith({
      openPanelOnActionClick: false,
    })
  })

  it('no-ops when the side panel API is unavailable', async () => {
    vi.stubGlobal('chrome', {})

    await applySidePanelActionBehavior({ enabled: true })

    expect(setPanelBehavior).not.toHaveBeenCalled()
  })
})
