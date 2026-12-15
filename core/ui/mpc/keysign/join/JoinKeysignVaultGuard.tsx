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
import { getVaultId } from '@vultisig/core-mpc/vault/Vault'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { areLowerCaseEqual } from '@vultisig/lib-utils/string/areLowerCaseEqual'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * Checks that the vault a joined keysign names is on this device and can
 * co-sign it, then provides it as the current vault with its key shares read,
 * since storage holds them encrypted while App Lock is on.
 *
 * The vault is the one the flow opened with, and nothing written to storage
 * afterwards unmounts the flow: once the session is joined, the ceremony and
 * its broadcast run on whatever happens to the tree, so taking it down would
 * only hide a signature still being made. Storage changes that should stop
 * the flow are checked on the verify step, before joining, by
 * `JoinKeysignVaultIdentityCheck`.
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
  // the coins stay live, while the vault is still stored. A vault missing when
  // the flow opens stays missing for it: one that shows up later was never
  // checked here, so the request has to be opened again.
  const [openedVault] = useState(() => storedVault)

  const vault = openedVault && {
    ...openedVault,
    coins: (storedVault ?? openedVault).coins,
  }

  const payload = keysignMsg.keysignPayload

  const error = (() => {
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
      // A co-sign never writes shares, so App Lock switching off under the
      // same bytes cannot downgrade how anything is stored.
      keepsReadWhenAppLockTurnsOff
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
