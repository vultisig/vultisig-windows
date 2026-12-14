import { CoreViewId } from '@core/ui/navigation/CoreView'
import { StartupPlaceholder } from '@core/ui/product/StartupPlaceholder'
import { useCore } from '@core/ui/state/core'
import { VaultSecurityType } from '@core/ui/vault/VaultSecurityType'
import { useOptionalNavigationHistory } from '@lib/ui/navigation/state'
import { ChildrenProp } from '@lib/ui/props'
import { setupValueProvider } from '@lib/ui/state/setupValueProvider'
import { Chain } from '@vultisig/core-chain/Chain'
import { AccountCoin } from '@vultisig/core-chain/coin/AccountCoin'
import { getPublicKey } from '@vultisig/core-chain/publicKey/getPublicKey'
import { getSignatureAlgorithm } from '@vultisig/core-chain/signing/SignatureAlgorithm'
import { hasServer, isServer } from '@vultisig/core-mpc/devices/localPartyId'
import {
  getVaultId,
  Vault,
  VaultAllKeyShares,
} from '@vultisig/core-mpc/vault/Vault'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createContext, useContext } from 'react'

import { useAssertWalletCore } from '../../chain/providers/WalletCoreProvider'
import {
  readVaultAllKeyShares,
  UnreadableVaultKeySharesError,
  vaultKeySharesNeedPasscodeUpgrade,
} from '../../passcodeEncryption/core/vaultKeyShares'
import { usePasscode } from '../../passcodeEncryption/state/passcode'
import { useIsPasscodeRequired } from '../../passcodeEncryption/state/useIsPasscodeRequired'
import { useCurrentVaultId } from '../../storage/currentVaultId'
import { useVaults } from '../../storage/vaults'
import { UnreadableVaultRecovery } from './UnreadableVaultRecovery'
import {
  canHoldProvenSharesAcrossLock,
  getVaultReadabilityInputs,
  hasSameReadabilityInputs,
  VaultReadabilityInputs,
} from './vaultReadability'

const UnreadableVaultRecoveryContext = createContext<string | null>(null)

export const useUnreadableVaultRecoveryId = () =>
  useContext(UnreadableVaultRecoveryContext)

export const currentVaultContextId = 'CurrentVault'

export const [CurrentVaultProvider, useCurrentVault, CurrentVaultContext] =
  setupValueProvider<Vault & Partial<{ coins: AccountCoin[] }>>(
    currentVaultContextId
  )

type CurrentVaultValue = (Vault & Partial<{ coins: AccountCoin[] }>) | undefined

/**
 * The outcome of a key-share read, tagged with the exact inputs it was
 * requested under.
 */
type VaultSharesRead = {
  source: VaultReadabilityInputs
} & (
  | { status: 'ready'; shares: VaultAllKeyShares }
  | { status: 'unreadable'; error: UnreadableVaultKeySharesError }
  | { status: 'error'; error: Error }
)

/**
 * A value handed to the tree, with the read that proved its shares when it
 * carries any — which is what lets the tree stay mounted across a lock.
 */
type ProvidedVault = {
  value: CurrentVaultValue
  proof?: Extract<VaultSharesRead, { status: 'ready' }>
}

export const useCurrentVaultSecurityType = (): VaultSecurityType => {
  const { signers, localPartyId } = useCurrentVault()

  if (hasServer(signers)) {
    if (isServer(localPartyId)) {
      return 'secure'
    }

    const nonServerSignerCount = signers.filter(
      signer => !isServer(signer)
    ).length

    return nonServerSignerCount < 2 ? 'fast' : 'secure'
  }

  return 'secure'
}

/**
 * Views whose flow writes a new vault and keeps running past the save: the
 * setup flows continue into backup steps held in component state, so the tree
 * has to survive the vault they wrote becoming current. Anywhere else a
 * current vault switch is the user picking another existing vault, and the
 * tree is withheld until that vault's shares are proven so no screen keeps
 * showing or acting on the previous vault under the new id.
 */
const vaultWritingViews: ReadonlySet<string> = new Set<CoreViewId>([
  'setupFastVault',
  'setupSecureVault',
  'joinKeygen',
  'importVault',
])

const areEqualStringRecords = (
  a: Record<string, string>,
  b: Record<string, string>
): boolean => {
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  return keys.every(
    key => Object.prototype.hasOwnProperty.call(b, key) && a[key] === b[key]
  )
}

const areEqualOptionalStringRecords = (
  a: Record<string, string> | undefined,
  b: Record<string, string> | undefined
): boolean => {
  if (a === b) return true
  if (!a || !b) return false
  return areEqualStringRecords(a, b)
}

const areEqualVaultAllKeyShares = (
  a: VaultAllKeyShares,
  b: VaultAllKeyShares
): boolean =>
  areEqualStringRecords(a.keyShares, b.keyShares) &&
  areEqualOptionalStringRecords(a.chainKeyShares, b.chainKeyShares) &&
  a.keyShareMldsa === b.keyShareMldsa

type SecurityContextMatchInput = {
  resolved: VaultReadabilityInputs
  current: VaultReadabilityInputs
  allowMigrateLibType?: boolean
}

const hasSameSecurityContext = ({
  resolved,
  current,
  allowMigrateLibType = false,
}: SecurityContextMatchInput): boolean =>
  resolved.vaultId === current.vaultId &&
  (resolved.libType === current.libType ||
    (allowMigrateLibType &&
      resolved.libType === 'GG20' &&
      current.libType === 'DKLS')) &&
  resolved.passcode === current.passcode &&
  resolved.hasPasscodeEncryption === current.hasPasscodeEncryption &&
  resolved.validateLegacyVaultKeyShares === current.validateLegacyVaultKeyShares

const isPasscodeUpgradeRewrite = ({
  resolved,
  current,
}: Omit<SecurityContextMatchInput, 'allowMigrateLibType'>): boolean =>
  hasSameSecurityContext({ resolved, current }) &&
  current.hasPasscodeEncryption &&
  current.passcode !== null &&
  areEqualStringRecords(resolved.publicKeys, current.publicKeys) &&
  areEqualOptionalStringRecords(
    resolved.chainPublicKeys,
    current.chainPublicKeys
  ) &&
  resolved.publicKeyMldsa === current.publicKeyMldsa &&
  vaultKeySharesNeedPasscodeUpgrade(resolved) &&
  !vaultKeySharesNeedPasscodeUpgrade(current)

/**
 * Holds on to the previous snapshot for as long as `hasSameReadabilityInputs`
 * still accepts it, so the read effect can take a single dependency that
 * changes exactly when a re-read is owed — including share material replaced
 * under a vault object that kept its identity, which observing the vault by
 * reference alone would miss. One predicate then drives both the re-read and
 * whether a settled result still applies, so an input added to
 * {@link VaultReadabilityInputs} is honoured by both without being listed in
 * either.
 */
const useStableReadabilityInputs = (inputs: VaultReadabilityInputs | null) => {
  const stable = useRef<VaultReadabilityInputs | null>(null)

  if (
    !inputs ||
    !stable.current ||
    !hasSameReadabilityInputs({ resolved: stable.current, current: inputs })
  ) {
    stable.current = inputs
  }

  return stable.current
}

/**
 * Resolves the current vault's key shares and provides the vault to the tree.
 * Also mounted by hosts without a navigation stack (the extension's dApp
 * popup), where the backup import flow is unreachable, so an unreadable vault
 * there always lands on the recovery page.
 */
export const RootCurrentVaultProvider = ({ children }: ChildrenProp) => {
  const { validateLegacyVaultKeyShares } = useCore()
  const navigationHistory = useOptionalNavigationHistory()
  const id = useCurrentVaultId()
  const vaults = useVaults()
  const [passcode] = usePasscode()
  const hasPasscodeEncryption = useIsPasscodeRequired()

  const vault = vaults.find(vault => getVaultId(vault) === id)
  const isLocked = hasPasscodeEncryption && !passcode

  // Snapshotted once per render, before any read is started, so a result can
  // never be attributed to inputs it was not read under. The read is keyed on
  // it while unlocked, and a held proof is checked against it under the lock.
  const currentInputs = vault
    ? getVaultReadabilityInputs({
        vault,
        hasPasscodeEncryption,
        passcode,
        validateLegacyVaultKeyShares,
      })
    : null

  // Stable while nothing it carries changes, so it can be the read's only
  // dependency.
  const readabilityInputs = useStableReadabilityInputs(
    isLocked ? null : currentInputs
  )

  // A reshare keeps the same id but changes the shares, and a passcode change
  // re-reads the same bytes, so id-only state could expose a stale result.
  // Stored shares are never provided while readability is unresolved.
  const [shareState, setShareState] = useState<VaultSharesRead | null>(null)
  const [, setResetCount] = useState(0)

  useEffect(() => {
    if (!readabilityInputs) {
      setShareState(null)
      return
    }

    const source = readabilityInputs
    let cancelled = false

    readVaultAllKeyShares({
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
      .then(shares => {
        if (!cancelled) {
          setShareState({ source, status: 'ready', shares })
        }
      })
      .catch(error => {
        if (!cancelled) {
          setShareState(
            error instanceof UnreadableVaultKeySharesError
              ? { source, status: 'unreadable', error }
              : {
                  source,
                  status: 'error',
                  error:
                    error instanceof Error
                      ? error
                      : new Error('Failed to read vault key shares'),
                }
          )
        }
      })

    return () => {
      cancelled = true
    }
  }, [readabilityInputs])

  const settled =
    shareState &&
    readabilityInputs &&
    hasSameReadabilityInputs({
      resolved: shareState.source,
      current: readabilityInputs,
    })
      ? shareState
      : null

  const view = navigationHistory?.[navigationHistory.length - 1]
  const viewId = view?.id
  const keygenOperation =
    viewId === 'joinKeygen' ? view?.state?.keygenOperation : undefined
  const isPostQuantumKeygenView =
    viewId === 'singleKeygenFast' ||
    viewId === 'singleKeygenSecure' ||
    (keygenOperation !== undefined &&
      'singleKeygen' in keygenOperation &&
      keygenOperation.singleKeygen === true)
  const isJoinReshare =
    keygenOperation !== undefined &&
    'reshare' in keygenOperation &&
    keygenOperation.reshare !== undefined
  const isMigrateView =
    viewId === 'migrateVault' ||
    (isJoinReshare && keygenOperation.reshare === 'migrate')
  const isSameVaultWritingView =
    isPostQuantumKeygenView ||
    viewId === 'reshareVaultFast' ||
    viewId === 'reshareVaultSecure' ||
    isMigrateView ||
    isJoinReshare
  const isImportView = viewId === 'importVault'
  const isVaultWritingView =
    viewId !== undefined && vaultWritingViews.has(viewId)

  // What the tree below was last given: either no vault at all, or a vault
  // whose shares were already proven. While the vault a setup flow just wrote
  // is unresolved, the tree holds that value instead of being torn down —
  // replacing it with a splash unmounts every screen under this provider and
  // discards their in-flight state, which is what dropped the fast vault setup
  // flow back on its first step when the vault it had just saved became
  // current (#4832). Holding never exposes unproven shares: the held value was
  // either absent or proven.
  const heldValue = useRef<ProvidedVault | null>(null)

  const provided = ((): ProvidedVault | null => {
    if (!vault) {
      return { value: undefined }
    }

    if (!settled) {
      const held = heldValue.current

      // Locking takes the passcode away and unlocking reads the shares again
      // under it, but neither changes what the stored shares decrypt to. While
      // they are the bytes the held proof was read from, the tree stays mounted
      // under the lock screen, which covers it and takes every click and
      // keystroke (#4596). Withholding it instead unmounts every screen, so an
      // open sheet or a half-filled form was gone after unlocking (#5018).
      //
      // The lock withholds every credential, so while it is up the tree gets
      // the stored shares, still encrypted: code that keeps running under it,
      // such as the agent, cannot sign with them. The proven shares come back
      // with the passcode, without waiting for the read to finish again.
      //
      // Work that starts under the lock reads those stored shares too, so an
      // MPC ceremony, which can advance on its own once its peers are in,
      // holds the auto-lock for as long as it is mounted instead.
      if (
        held?.proof &&
        currentInputs &&
        canHoldProvenSharesAcrossLock({
          resolved: held.proof.source,
          current: currentInputs,
        })
      ) {
        return {
          value: isLocked ? vault : { ...vault, ...held.proof.shares },
          proof: held.proof,
        }
      }

      if (isLocked) {
        return null
      }

      // A reshare keeps the vault id and replaces the shares, so holding here
      // would pair this vault with shares it no longer has. Nothing is held
      // for a tree that has not rendered yet either, which is what keeps vault
      // screens from mounting against shares that were never read.
      const isStaleSameVault =
        held?.value !== undefined &&
        getVaultId(held.value) === getVaultId(vault)

      // Same-vault writes (post-quantum keygen, reshare, GG20 upgrade) and
      // legacy-to-PBKDF2 re-encryption rewrites save under the same vault id.
      // Hold the entire previously proven snapshot until the read settles so
      // ceremonies and open screens stay mounted, never pairing new metadata
      // with old shares or carrying a proof across a changed security context.
      if (isStaleSameVault && held?.proof && readabilityInputs) {
        if (
          isSameVaultWritingView &&
          hasSameSecurityContext({
            resolved: held.proof.source,
            current: readabilityInputs,
            allowMigrateLibType: isMigrateView,
          })
        ) {
          return held
        }

        if (
          isPasscodeUpgradeRewrite({
            resolved: held.proof.source,
            current: readabilityInputs,
          })
        ) {
          return held
        }
      }

      return isVaultWritingView && !isStaleSameVault ? held : null
    }

    if (settled.status === 'error') {
      return null
    }

    if (settled.status === 'unreadable') {
      return isImportView ? { value: undefined } : null
    }

    const held = heldValue.current
    if (
      !isSameVaultWritingView &&
      held?.proof &&
      isPasscodeUpgradeRewrite({
        resolved: held.proof.source,
        current: settled.source,
      }) &&
      !areEqualVaultAllKeyShares(held.proof.shares, settled.shares)
    ) {
      return null
    }

    return {
      value: { ...vault, ...settled.shares },
      proof: settled,
    }
  })()

  const settledStatus = settled?.status

  // A value given under the lock carries the stored shares, so it is never
  // what a setup flow is held on once the lock is gone.
  useEffect(() => {
    if (provided && !isLocked) {
      heldValue.current = provided
    } else if (!provided && settledStatus === 'unreadable') {
      // The recovery page replaced the tree, so no setup flow is left to hold.
      heldValue.current = null
    }
  })

  useEffect(() => {
    if (!provided && settledStatus === 'ready' && heldValue.current) {
      heldValue.current = null
      setResetCount(count => count + 1)
    }
  }, [provided, settledStatus])

  if (settled?.status === 'error') {
    throw settled.error
  }

  const isUnreadable = settled?.status === 'unreadable'

  if (!provided) {
    return isUnreadable && vault ? (
      <UnreadableVaultRecovery name={vault.name} error={settled.error} />
    ) : (
      <StartupPlaceholder />
    )
  }

  const tree = (
    <CurrentVaultContext.Provider value={provided.value}>
      {children}
    </CurrentVaultContext.Provider>
  )

  return isUnreadable && vault ? (
    <UnreadableVaultRecoveryContext.Provider value={getVaultId(vault)}>
      {tree}
    </UnreadableVaultRecoveryContext.Provider>
  ) : (
    tree
  )
}

export const useCurrentVaultPublicKey = (chain: Chain) => {
  const walletCore = useAssertWalletCore()
  const { hexChainCode, publicKeys, chainPublicKeys } = useCurrentVault()

  return useMemo(
    () =>
      getPublicKey({
        chain,
        walletCore,
        hexChainCode,
        publicKeys,
        chainPublicKeys,
      }),
    [chain, hexChainCode, publicKeys, walletCore, chainPublicKeys]
  )
}

/** Returns the WalletCore PublicKey for the given chain, or null for MLDSA chains. */
export const useCurrentVaultNullablePublicKey = (chain: Chain) => {
  const walletCore = useAssertWalletCore()
  const { hexChainCode, publicKeys, chainPublicKeys } = useCurrentVault()

  return useMemo(() => {
    if (getSignatureAlgorithm(chain) === 'mldsa') {
      return null
    }

    return getPublicKey({
      chain,
      walletCore,
      hexChainCode,
      publicKeys,
      chainPublicKeys,
    })
  }, [chain, hexChainCode, publicKeys, walletCore, chainPublicKeys])
}
