import { FullPageFlowErrorState } from '@core/ui/flow/FullPageFlowErrorState'
import { MpcLocalPartyIdProvider } from '@core/ui/mpc/state/mpcLocalPartyId'
import { useCoreNavigate } from '@core/ui/navigation/hooks/useCoreNavigate'
import { useCoreViewState } from '@core/ui/navigation/hooks/useCoreViewState'
import { useVaults } from '@core/ui/storage/vaults'
import { CurrentVaultProvider } from '@core/ui/vault/state/currentVault'
import { ReadableVaultGate } from '@core/ui/vault/state/ReadableVaultGate'
import { Button } from '@lib/ui/buttons/Button'
import { ChildrenProp } from '@lib/ui/props'
import { toKeysignLibType } from '@vultisig/core-mpc/types/utils/libType'
import { getVaultId, Vault } from '@vultisig/core-mpc/vault/Vault'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { areLowerCaseEqual } from '@vultisig/lib-utils/string/areLowerCaseEqual'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

type HasSameSigningIdentityInput = {
  opened: Vault
  stored: Vault
}

/**
 * Whether the stored vault still signs as the one the flow opened with. Shares
 * re-encrypted into new bytes keep the identity; an import or reshare that
 * changes the party id, the signers or the library does not, and the opened
 * credentials must not be used any more.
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
 * Checks that the vault a joined keysign names is on this device and can
 * co-sign it, then provides it as the current vault with its key shares read,
 * since storage holds them encrypted while App Lock is on. The vault is the one
 * the flow opened with, so the read survives an auto-lock on the verify step
 * and a re-encryption of the stored shares without unmounting the flow; a
 * stored vault that changed its party id, signers or library ends the session.
 */
export const JoinKeysignVaultGuard = ({ children }: ChildrenProp) => {
  const [{ vaultId, keysignMsg }] = useCoreViewState<'joinKeysign'>()
  const vaults = useVaults()

  const { t } = useTranslation()

  const navigate = useCoreNavigate()

  const storedVault = vaults.find(vault => getVaultId(vault) === vaultId)

  // The flow signs with the vault as it was when it opened. Unlocking can
  // rewrite the stored shares under the same passcode (the legacy-KDF upgrade
  // does), and a fresh read of them would unmount a session already joined.
  // Taking the whole vault, not just its shares, keeps the shares and the party
  // id and signers they belong to from ever coming from different writes. Only
  // the coins stay live. A stored vault that no longer signs as the opened one
  // ends the session instead (see `hasSameSigningIdentity`).
  const [openedVault] = useState(() => storedVault)

  const vault = storedVault && {
    ...(openedVault ?? storedVault),
    coins: storedVault.coins,
  }

  const payload = keysignMsg.keysignPayload

  const error = (() => {
    if (!storedVault || !vault) {
      return {
        title: t('vault_is_not_loaded'),
        description: t('vault_is_not_loaded_description'),
      }
    }

    if (
      openedVault &&
      !hasSameSigningIdentity({ opened: openedVault, stored: storedVault })
    ) {
      return { title: t('vault_changed_during_keysign') }
    }

    if (!payload) {
      return
    }

    const { vaultLocalPartyId, libType } = payload

    if (vaultLocalPartyId === vault.localPartyId) {
      return {
        title: t('same_vault_share'),
        description: t('same_vault_share_description'),
      }
    }

    if (libType && !areLowerCaseEqual(libType, toKeysignLibType(vault))) {
      return { title: t('vault_type_does_not_match') }
    }
  })()

  if (error) {
    return (
      <FullPageFlowErrorState
        variant="warning"
        title={error.title}
        description={error.description}
        action={
          <Button onClick={() => navigate({ id: 'vault' })}>{t('back')}</Button>
        }
      />
    )
  }

  return (
    <ReadableVaultGate
      value={shouldBePresent(vault)}
      render={readableVault => (
        <CurrentVaultProvider value={readableVault}>
          <MpcLocalPartyIdProvider value={readableVault.localPartyId}>
            {children}
          </MpcLocalPartyIdProvider>
        </CurrentVaultProvider>
      )}
    />
  )
}
