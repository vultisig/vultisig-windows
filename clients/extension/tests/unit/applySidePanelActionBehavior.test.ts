import {
  applySidePanelActionBehavior,
  extensionActionPopupPath,
} from '@clients/extension/src/components/side-panel/applySidePanelActionBehavior'
import { beforeEach, describe, expect, it, vi } from 'vitest'

describe('applySidePanelActionBehavior', () => {
  const setPanelBehavior = vi.fn(async () => undefined)
  const setPopup = vi.fn(async () => undefined)

  beforeEach(() => {
    setPanelBehavior.mockClear()
    setPopup.mockClear()
    ;(globalThis as { chrome: unknown }).chrome = {
      sidePanel: { setPanelBehavior },
      action: { setPopup },
    }
  })

  it('clears the action popup when the side panel owns icon clicks', async () => {
    await applySidePanelActionBehavior({ enabled: true })

    expect(setPanelBehavior).toHaveBeenCalledWith({
      openPanelOnActionClick: true,
    })
    expect(setPopup).toHaveBeenCalledWith({ popup: '' })
  })

  it('restores the action popup when switching back to popup mode', async () => {
    await applySidePanelActionBehavior({ enabled: false })

    expect(setPanelBehavior).toHaveBeenCalledWith({
      openPanelOnActionClick: false,
    })
    expect(setPopup).toHaveBeenCalledWith({
      popup: extensionActionPopupPath,
    })
  })

  it('no-ops when the side panel API is unavailable', async () => {
    ;(globalThis as { chrome: unknown }).chrome = {
      action: { setPopup },
    }

    await applySidePanelActionBehavior({ enabled: true })

    expect(setPanelBehavior).not.toHaveBeenCalled()
    expect(setPopup).not.toHaveBeenCalled()
  })

  it('no-ops when the action popup API is unavailable', async () => {
    ;(globalThis as { chrome: unknown }).chrome = {
      sidePanel: { setPanelBehavior },
    }

    await applySidePanelActionBehavior({ enabled: true })

    expect(setPanelBehavior).not.toHaveBeenCalled()
    expect(setPopup).not.toHaveBeenCalled()
  })

  it('clears the popup before the side panel opens so a dying popup cannot abort it', async () => {
    const order: string[] = []
    setPanelBehavior.mockImplementation(async () => {
      order.push('setPanelBehavior')
    })
    setPopup.mockImplementation(async () => {
      order.push('setPopup')
    })

    await applySidePanelActionBehavior({ enabled: true })

    expect(order).toEqual(['setPanelBehavior', 'setPopup'])
  })
})
