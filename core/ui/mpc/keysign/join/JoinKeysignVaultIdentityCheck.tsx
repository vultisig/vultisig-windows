import { Button } from '@lib/ui/buttons/Button'
import { ChildrenProp } from '@lib/ui/props'
import { getVaultId, Vault } from '@vultisig/core-mpc/vault/Vault'
import { useTranslation } from 'react-i18next'

import { FullPageFlowErrorState } from '../../../flow/FullPageFlowErrorState'
import { useCoreNavigate } from '../../../navigation/hooks/useCoreNavigate'
import { useCoreViewState } from '../../../navigation/hooks/useCoreViewState'
import { useVaults } from '../../../storage/vaults'
import { useCurrentVault } from '../../../vault/state/currentVault'

type HasSameSigningIdentityInput = {
  opened: Vault
  stored: Vault
}

/**
 * Whether the stored vault still signs as the one the flow opened with. Shares
 * re-encrypted into new bytes keep the identity; an import or reshare that
 * changes the party id, the signers or the library does not.
 */
const hasSameSigningIdentity = ({
  opened,
  stored,
}: HasSameSigningIdentityInput) =>
  opened.localPartyId === stored.localPartyId &&
  opened.libType === stored.libType &&
  opened.signers.length === stored.signers.length &&
  opened.signers.every((signer, index) => signer === stored.signers[index])

/**
 * Stops a joined keysign before the session is joined when the vault stored on
 * this device no longer signs as the one the flow opened with: deleted, or
 * replaced with another party's share, other signers or another library. Mount
 * it only around steps that come before joining; once the ceremony runs it
 * cannot be called back from here, and saying otherwise would hide a signature
 * still being made.
 */
export const JoinKeysignVaultIdentityCheck = ({ children }: ChildrenProp) => {
  const { t } = useTranslation()
  const navigate = useCoreNavigate()
  const [{ vaultId }] = useCoreViewState<'joinKeysign'>()
  const openedVault = useCurrentVault()
  const storedVault = useVaults().find(vault => getVaultId(vault) === vaultId)

  if (
    storedVault &&
    hasSameSigningIdentity({ opened: openedVault, stored: storedVault })
  ) {
    return children
  }

  return (
    <FullPageFlowErrorState
      variant="warning"
      title={t('vault_changed_during_keysign')}
      action={
        <Button onClick={() => navigate({ id: 'vault' })}>{t('back')}</Button>
      }
    />
  )
}
