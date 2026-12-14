import { Vault, VaultAllKeyShares } from '@vultisig/core-mpc/vault/Vault'
import { recordMap } from '@vultisig/lib-utils/record/recordMap'
import { useEffect, useState } from 'react'

import { readVaultAllKeyShares } from '../../passcodeEncryption/core/vaultKeyShares'
import { usePasscode } from '../../passcodeEncryption/state/passcode'
import { useIsPasscodeRequired } from '../../passcodeEncryption/state/useIsPasscodeRequired'
import { useCore } from '../../state/core'
import { useStableReadabilityInputs } from './useStableReadabilityInputs'
import {
  canHoldProvenSharesAcrossLock,
  getVaultReadabilityInputs,
  hasSameReadabilityInputs,
  VaultReadabilityInputs,
} from './vaultReadability'

type VaultSharesRead = {
  source: VaultReadabilityInputs
} & (
  | { status: 'ready'; shares: VaultAllKeyShares }
  | { status: 'error'; error: unknown }
)

/**
 * Where a stored vault's key-share read stands. A ready vault carries the
 * shares a ceremony can use, except under the lock, where it carries none (see
 * {@link useReadableVault}).
 */
type ReadableVaultState<T extends Vault> =
  | { status: 'pending' }
  | { status: 'ready'; vault: T }
  | { status: 'error'; error: unknown }

/**
 * The vault with every share emptied: what the tree gets while the lock holds
 * the passcode, whatever form the stored shares are in.
 */
const withoutKeyShares = <T extends Vault>(vault: T): T =>
  Object.assign({}, vault, {
    keyShares: recordMap(vault.keyShares, () => ''),
    chainKeyShares: undefined,
    keyShareMldsa: undefined,
  })

/**
 * Reads a stored vault's key shares the way the current vault reads them, for
 * flows that act on a vault taken from storage rather than on the current
 * vault: with App Lock on, the stored shares are ciphertext.
 *
 * While the app is locked nothing is read, and the state stays pending until
 * unlock. A lock that comes after a successful read keeps the state ready with
 * the vault stripped of every share, so the tree stays mounted under the lock
 * screen without being handed share material (not even stored shares, which an
 * interrupted passcode removal can leave in plaintext), and the proven shares
 * come back with the passcode. The hook itself keeps the proven read in memory
 * across the lock so that the flow does not unmount.
 *
 * Any change to the share bytes passed in is read again, and the tree is
 * withheld until it settles, so a caller whose flow must survive a storage
 * rewrite passes the bytes it opened with.
 */
export const useReadableVault = <T extends Vault>(
  vault: T
): ReadableVaultState<T> => {
  const { validateLegacyVaultKeyShares } = useCore()
  const [passcode] = usePasscode()
  const hasPasscodeEncryption = useIsPasscodeRequired()
  const isLocked = hasPasscodeEncryption && !passcode

  const currentInputs = getVaultReadabilityInputs({
    vault,
    hasPasscodeEncryption,
    passcode,
    validateLegacyVaultKeyShares,
  })

  const readabilityInputs = useStableReadabilityInputs(
    isLocked ? null : currentInputs
  )

  const [read, setRead] = useState<VaultSharesRead | null>(null)

  useEffect(() => {
    if (!readabilityInputs) {
      return
    }

    const source = readabilityInputs
    let cancelled = false

    const readShares = async (): Promise<VaultSharesRead> => {
      try {
        const shares = await readVaultAllKeyShares({
          keyShares: source.keyShares,
          chainKeyShares: source.chainKeyShares,
          keyShareMldsa: source.keyShareMldsa,
          libType: source.libType,
          publicKeys: source.publicKeys,
          chainPublicKeys: source.chainPublicKeys,
          publicKeyMldsa: source.publicKeyMldsa,
          validateLegacyVaultKeyShares: source.validateLegacyVaultKeyShares,
          hasPasscodeEncryption: source.hasPasscodeEncryption,
          key: source.passcode,
        })

        return { source, status: 'ready', shares }
      } catch (error) {
        return { source, status: 'error', error }
      }
    }

    readShares().then(result => {
      if (!cancelled) {
        setRead(result)
      }
    })

    return () => {
      cancelled = true
    }
  }, [readabilityInputs])

  if (
    read &&
    readabilityInputs &&
    hasSameReadabilityInputs({
      resolved: read.source,
      current: readabilityInputs,
    })
  ) {
    return read.status === 'ready'
      ? { status: 'ready', vault: { ...vault, ...read.shares } }
      : { status: 'error', error: read.error }
  }

  if (
    read?.status === 'ready' &&
    canHoldProvenSharesAcrossLock({
      resolved: read.source,
      current: currentInputs,
    })
  ) {
    return {
      status: 'ready',
      vault: isLocked ? withoutKeyShares(vault) : { ...vault, ...read.shares },
    }
  }

  return { status: 'pending' }
}
