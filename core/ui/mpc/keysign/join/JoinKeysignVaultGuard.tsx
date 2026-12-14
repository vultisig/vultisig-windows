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
import { pick } from '@vultisig/lib-utils/record/pick'
import { areLowerCaseEqual } from '@vultisig/lib-utils/string/areLowerCaseEqual'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

const pickKeyShares = (vault: Vault) =>
  pick(vault, ['keyShares', 'chainKeyShares', 'keyShareMldsa'])

/**
 * Checks that the vault a joined keysign names is on this device and can
 * co-sign it, then provides it as the current vault with its key shares read,
 * since storage holds them encrypted while App Lock is on. The read survives
 * an auto-lock on the verify step, and a rewrite of the stored shares, without
 * unmounting the flow.
 */
export const JoinKeysignVaultGuard = ({ children }: ChildrenProp) => {
  const [{ vaultId, keysignMsg }] = useCoreViewState<'joinKeysign'>()
  const vaults = useVaults()

  const { t } = useTranslation()

  const navigate = useCoreNavigate()

  const vault = vaults.find(vault => getVaultId(vault) === vaultId)

  // Unlocking can rewrite the stored shares under the same passcode (the
  // legacy-KDF upgrade does), which would make the gate read them again and
  // unmount a session already joined. The bytes taken when the flow opened
  // still decrypt to the same shares, so those are what the gate reads.
  const [openedKeyShares] = useState(() =>
    vault ? pickKeyShares(vault) : null
  )

  const payload = keysignMsg.keysignPayload

  const error = useMemo(() => {
    if (!vault) {
      return {
        title: t('vault_is_not_loaded'),
        description: t('vault_is_not_loaded_description'),
      }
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
  }, [payload, t, vault])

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
      value={{
        ...shouldBePresent(vault),
        ...(openedKeyShares ?? pickKeyShares(shouldBePresent(vault))),
      }}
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
