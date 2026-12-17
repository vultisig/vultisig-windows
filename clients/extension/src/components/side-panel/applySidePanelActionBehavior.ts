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
 *
 * No-ops when the side panel or action popup APIs are missing (Firefox).
 */
export const applySidePanelActionBehavior = async ({
  enabled,
}: ApplySidePanelActionBehaviorInput): Promise<void> => {
  if (
    typeof chrome === 'undefined' ||
    !chrome.sidePanel?.setPanelBehavior ||
    !chrome.action?.setPopup
  ) {
    return
  }

  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: enabled })
  await chrome.action.setPopup({
    popup: enabled ? '' : extensionActionPopupPath,
  })
}
