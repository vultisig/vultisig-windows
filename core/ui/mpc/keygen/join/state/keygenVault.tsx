import { useCoreViewState } from '@core/ui/navigation/hooks/useCoreViewState'
import { useVaults } from '@core/ui/storage/vaults'
import { ReadableVaultGate } from '@core/ui/vault/state/ReadableVaultGate'
import { ChildrenProp } from '@lib/ui/props'
import { useState } from 'react'

import { JoinKeygenVaultValuesProvider } from './JoinKeygenVaultValuesProvider'

/**
 * Provides the vault a joined keygen session acts on. When the session targets
 * a vault already on this device (reshare, upgrade, post-quantum keygen), its
 * key shares are read before the session is joined, since storage holds them
 * encrypted while App Lock is on.
 *
 * The stored vault is taken once, when the flow opens: saving the session's
 * result writes that vault (or, for a reshare joined as a new party, adds it),
 * and the flow keeps running past the save into its backup steps, which a
 * fresh read against the new shares would unmount.
 */
export const JoinKeygenVaultProvider = ({ children }: ChildrenProp) => {
  const [{ keygenMsg }] = useCoreViewState<'joinKeygen'>()

  const vaults = useVaults()

  const [storedVault] = useState(() =>
    'publicKeyEcdsa' in keygenMsg
      ? vaults.find(
          vault => vault.publicKeys.ecdsa === keygenMsg.publicKeyEcdsa
        )
      : undefined
  )

  if (!storedVault) {
    return (
      <JoinKeygenVaultValuesProvider>{children}</JoinKeygenVaultValuesProvider>
    )
  }

  return (
    <ReadableVaultGate
      value={storedVault}
      render={existingVault => (
        <JoinKeygenVaultValuesProvider existingVault={existingVault}>
          {children}
        </JoinKeygenVaultValuesProvider>
      )}
    />
  )
}
