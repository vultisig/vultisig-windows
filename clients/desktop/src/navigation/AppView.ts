import { CoreView } from '@core/ui/navigation/CoreView'

export type AppView =
  | CoreView
  | { id: 'addressBook' }
  | { id: 'checkUpdate' }
  | { id: 'createVaultFolder' }
  | {
      id: 'deeplink'
      state: { url: string; requiresJoinConfirmation?: boolean }
    }
  | { id: 'importVaultFromFile'; state: { filePath: string } }
  | { id: 'migrateVault' }
  | { id: 'onboarding' }
  | { id: 'vaultFolder'; state: { id: string } }

export type AppViewId = AppView['id']
