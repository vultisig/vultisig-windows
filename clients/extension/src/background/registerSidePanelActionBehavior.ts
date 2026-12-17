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
 *
 * Gate on `chrome.sidePanel` only. Firefox builds strip that API and the
 * sidePanel permission, so this is a no-op there without reading the Vite
 * Firefox build flag (which unit tests do not define).
 */
export const registerSidePanelActionBehavior = (): void => {
  if (typeof chrome === 'undefined' || !chrome.sidePanel) return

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
