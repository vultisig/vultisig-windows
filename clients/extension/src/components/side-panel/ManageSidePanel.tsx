import {
  useIsSidePanelEnabledQuery,
  useSetIsSidePanelEnabledMutation,
} from '@clients/extension/src/storage/isSidePanelEnabled'
import { quickSettingsIconWidth } from '@core/ui/settings/constants'
import { SettingsItem } from '@core/ui/settings/SettingsItem'
import { SidebarLeftIcon } from '@lib/ui/icons/SidebarLeftIcon'
import { Switch } from '@lib/ui/inputs/switch'
import { attempt } from '@vultisig/lib-utils/attempt'
import { useTranslation } from 'react-i18next'

import { applySidePanelActionBehavior } from './applySidePanelActionBehavior'

const switchToSidePanel = async () => {
  if (!chrome.sidePanel) return false

  const currentWindow = await chrome.windows.getCurrent()
  if (currentWindow.id == null) return false

  // Apply toolbar behavior before open(): opening the side panel tears the
  // popup down, and an in-flight setPanelBehavior from that dying page can be
  // aborted — leaving the next toolbar click on the popup path. The background
  // storage listener also applies this, but doing it here covers the current
  // gesture before open() runs.
  await applySidePanelActionBehavior({ enabled: true })

  // A non-throwing open() is our success signal: real failures (missing user
  // gesture, unsupported API) reject and are caught by the attempt() wrapper in
  // handleToggle. We intentionally do not gate on chrome.runtime.getContexts —
  // Chromium forks like Vivaldi open the panel but never report the SIDE_PANEL
  // context, which previously reverted the toggle despite a successful open.
  await chrome.sidePanel.open({ windowId: currentWindow.id })

  return true
}

const switchToPopup = async () => {
  await applySidePanelActionBehavior({ enabled: false })
}

/**
 * Settings toggle that switches the extension between popup and side panel modes.
 * Returns null when the side panel API is unavailable (e.g. on Firefox).
 */
export const ManageSidePanel = () => {
  const { t } = useTranslation()
  const { data: isSidePanelEnabled } = useIsSidePanelEnabledQuery()
  const { mutateAsync: setSidePanelEnabled } =
    useSetIsSidePanelEnabledMutation()

  if (typeof chrome === 'undefined' || !chrome.sidePanel) return null

  const handleToggle = async () => {
    if (!isSidePanelEnabled) {
      await setSidePanelEnabled(true)
      const result = await attempt(switchToSidePanel)
      const opened = 'data' in result && result.data
      if (!opened) {
        await setSidePanelEnabled(false)
        return
      }
      window.close()
    } else {
      await attempt(switchToPopup)
      await setSidePanelEnabled(false)
      window.close()
    }
  }

  return (
    <SettingsItem
      icon={<SidebarLeftIcon />}
      iconWidth={quickSettingsIconWidth}
      control={<Switch checked={isSidePanelEnabled} size="large" />}
      onClick={handleToggle}
      title={t('open_as_side_panel')}
      description={t('open_as_side_panel_description')}
    />
  )
}
