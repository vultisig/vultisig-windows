import { applySidePanelActionBehavior } from '../components/side-panel/applySidePanelActionBehavior'
import {
  getIsSidePanelEnabled,
  isSidePanelEnabledStorageKey,
} from '../storage/isSidePanelEnabled'

/**
 * Keeps toolbar-icon click behavior aligned with the side-panel preference.
 *
 * Clearing `action.default_popup` must happen in the service worker: enabling
 * the panel from the action popup closes that popup, which can abort in-page
 * `setPopup('')` work before the next icon click.
 */
export const registerSidePanelActionBehavior = (): void => {
  if (__IS_FIREFOX_EXTENSION_BUILD__ || !chrome.sidePanel) return

  getIsSidePanelEnabled()
    .then(enabled => applySidePanelActionBehavior({ enabled }))
    .catch(console.error)

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return

    const change = changes[isSidePanelEnabledStorageKey]
    if (!change || !('newValue' in change)) return

    applySidePanelActionBehavior({
      enabled: change.newValue === true,
    }).catch(console.error)
  })
}
