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
 *
 * The storage listener is registered before the startup read resolves. If a
 * preference change arrives while that read is in flight, skip the stale
 * startup value so it cannot overwrite the newer mode.
 */
export const registerSidePanelActionBehavior = (): void => {
  if (typeof chrome === 'undefined' || !chrome.sidePanel) return

  let hasSeenPreferenceChange = false

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return

    const change = changes[isSidePanelEnabledStorageKey]
    if (!change || !('newValue' in change)) return

    hasSeenPreferenceChange = true
    applySidePanelActionBehavior({
      enabled: change.newValue === true,
    }).catch(console.error)
  })

  getIsSidePanelEnabled()
    .then(enabled => {
      if (hasSeenPreferenceChange) return

      return applySidePanelActionBehavior({ enabled })
    })
    .catch(console.error)
}
