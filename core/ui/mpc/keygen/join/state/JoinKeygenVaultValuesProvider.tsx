import {
  KeygenVault,
  KeygenVaultProvider,
} from '@core/ui/mpc/keygen/state/keygenVault'
import { CurrentHexChainCodeProvider } from '@core/ui/mpc/state/currentHexChainCode'
import { MpcLocalPartyIdProvider } from '@core/ui/mpc/state/mpcLocalPartyId'
import { useCoreViewState } from '@core/ui/navigation/hooks/useCoreViewState'
import { ChildrenProp } from '@lib/ui/props'
import { generateLocalPartyId } from '@vultisig/core-mpc/devices/localPartyId'
import { generateHexChainCode } from '@vultisig/core-mpc/utils/generateHexChainCode'
import { Vault } from '@vultisig/core-mpc/vault/Vault'
import { matchRecordUnion } from '@vultisig/lib-utils/matchRecordUnion'
import { pick } from '@vultisig/lib-utils/record/pick'
import { useState } from 'react'

import { useCore } from '../../../../state/core'

type JoinKeygenVaultValuesProviderProps = ChildrenProp & {
  existingVault?: Vault
}

/**
 * Provides the keygen vault, local party id and chain code a joined keygen
 * runs with. `existingVault` is the vault on this device the session acts on,
 * already holding readable key shares; without one the session creates a
 * vault, and its party id and chain code are generated once per mount.
 */
export const JoinKeygenVaultValuesProvider = ({
  existingVault,
  children,
}: JoinKeygenVaultValuesProviderProps) => {
  const [{ keygenMsg, keygenOperation }] = useCoreViewState<'joinKeygen'>()

  const { mpcDevice } = useCore()

  const [generatedLocalPartyId] = useState(() =>
    generateLocalPartyId(mpcDevice)
  )
  const [generatedHexChainCode] = useState(generateHexChainCode)

  const keygenVault = ((): KeygenVault => {
    if (existingVault) {
      return { existingVault }
    }

    if ('singleKeygen' in keygenOperation) {
      throw new Error(
        'Post-quantum key generation requires the vault to exist on this device. Import the vault first, then scan the QR again.'
      )
    }

    const vault = {
      name: keygenMsg.vaultName,
    }

    if ('oldResharePrefix' in keygenMsg) {
      return {
        newReshareVault: {
          ...vault,
          ...pick(keygenMsg, [
            'oldResharePrefix',
            'oldParties',
            'publicKeyEcdsa',
            'hexChainCode',
          ]),
        },
      }
    }

    return {
      newVault: vault,
    }
  })()

  const localPartyId = existingVault
    ? existingVault.localPartyId
    : generatedLocalPartyId

  const hexChainCode = matchRecordUnion<KeygenVault, string>(keygenVault, {
    newVault: () => generatedHexChainCode,
    newReshareVault: vault => vault.hexChainCode,
    existingVault: vault => vault.hexChainCode,
  })

  return (
    <KeygenVaultProvider value={keygenVault}>
      <MpcLocalPartyIdProvider value={localPartyId}>
        <CurrentHexChainCodeProvider value={hexChainCode}>
          {children}
        </CurrentHexChainCodeProvider>
      </MpcLocalPartyIdProvider>
    </KeygenVaultProvider>
  )
}
