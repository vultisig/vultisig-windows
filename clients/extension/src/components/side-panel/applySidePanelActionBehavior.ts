type ApplySidePanelActionBehaviorInput = {
  enabled: boolean
}

/**
 * Syncs toolbar-icon click behavior with the side-panel preference.
 *
 * Chromium checks `openPanelOnActionClick` before `default_popup`, so keeping
 * the manifest popup does not block the side panel. Restoring popup mode only
 * needs this flag turned off.
 *
 * No-ops when the side panel API is missing (Firefox).
 */
export const applySidePanelActionBehavior = async ({
  enabled,
}: ApplySidePanelActionBehaviorInput): Promise<void> => {
  if (typeof chrome === 'undefined' || !chrome.sidePanel?.setPanelBehavior) {
    return
  }

  await chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: enabled })
}
