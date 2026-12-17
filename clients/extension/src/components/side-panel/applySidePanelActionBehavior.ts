/** Matches `action.default_popup` in the Chromium extension manifest. */
export const extensionActionPopupPath = 'index.html?view=popup'

type ApplySidePanelActionBehaviorInput = {
  enabled: boolean
}

/**
 * Syncs toolbar-icon click behavior with the side-panel preference.
 *
 * Chrome still prefers `action.default_popup` when it is set, so
 * `openPanelOnActionClick` alone is not enough. Clear the popup while the
 * side panel owns the icon click, and restore it when switching back.
 */
export const applySidePanelActionBehavior = async ({
  enabled,
}: ApplySidePanelActionBehaviorInput): Promise<void> => {
  if (!chrome.sidePanel) return

  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: enabled })
  await chrome.action.setPopup({
    popup: enabled ? '' : extensionActionPopupPath,
  })
}
