import { FullPageFlowErrorState } from '@core/ui/flow/FullPageFlowErrorState'
import { useCoreNavigate } from '@core/ui/navigation/hooks/useCoreNavigate'
import { Button } from '@lib/ui/buttons/Button'
import { FlowPendingPageContent } from '@lib/ui/flow/FlowPendingPageContent'
import { RenderProp, ValueProp } from '@lib/ui/props'
import { Vault } from '@vultisig/core-mpc/vault/Vault'
import { useTranslation } from 'react-i18next'

import { useReadableVault } from './useReadableVault'

type ReadableVaultGateProps<T extends Vault> = ValueProp<T> &
  RenderProp<T> & {
    /** See `useReadableVault`: only for flows that never write shares. */
    keepsReadWhenAppLockTurnsOff?: boolean
  }

/**
 * Renders a flow against a stored vault only once its key shares are read, so
 * a ceremony joined with a vault from storage never receives the ciphertext
 * App Lock keeps at rest. Until the read succeeds nothing below is mounted,
 * and a failed read ends on an error with a way back to the vault.
 */
export const ReadableVaultGate = <T extends Vault>({
  value,
  render,
  keepsReadWhenAppLockTurnsOff,
}: ReadableVaultGateProps<T>) => {
  const { t } = useTranslation()
  const navigate = useCoreNavigate()
  const state = useReadableVault({
    vault: value,
    keepsReadWhenAppLockTurnsOff,
  })

  if (state.status === 'pending') {
    return <FlowPendingPageContent title={t('opening_vault')} />
  }

  if (state.status === 'error') {
    return (
      <FullPageFlowErrorState
        title={t('vault_cannot_be_opened', { name: value.name })}
        description={t('vault_key_shares_unreadable_for_session')}
        error={state.error}
        action={
          <Button onClick={() => navigate({ id: 'vault' })}>{t('back')}</Button>
        }
      />
    )
  }

  return render(state.vault)
}
