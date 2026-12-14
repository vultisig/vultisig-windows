// @vitest-environment happy-dom
/**
 * Regression tests for
 * https://github.com/vultisig/vultisig-windows/issues/4832: `RootCurrentVaultProvider`
 * wraps the whole app, so replacing its children with the startup splash while
 * a vault's shares are unproven unmounts every screen under it. The fast vault
 * setup flow saves its vault mid-flow — right after the email code is accepted
 * — so that teardown dropped the user back on the vault name step, in a loop
 * that created an orphan vault per pass.
 *
 * Also covers #5292: fresh storage records after saving a new vault and the
 * same-vault save performed by quantum keygen must not restart either device.
 *
 * The guarantees pinned down here:
 *
 * - a flow already running without a current vault survives the vault it just
 *   wrote becoming current
 * - the tree is still withheld before anything is on screen, so vault screens
 *   never render against unproven shares (the #4820 guarantee)
 * - a flow running with an existing vault survives a second vault being
 *   saved and becoming current, which is what a user with a vault already in
 *   storage actually hits
 * - that hold is limited to the views that write a vault: picking another
 *   existing vault anywhere else withholds the tree until it is proven, so no
 *   screen keeps showing the previous vault under the new id
 * - a vaults write that rebuilds the vault object neither blanks nor remounts
 *   the tree, while genuinely different shares — or a change to whether they
 *   are encrypted — still do
 * - a read is tagged with the inputs it was requested under, so shares
 *   replaced on the same object while it was in flight are never provided —
 *   and are re-read rather than leaving the tree withheld for good
 * - the tree stays mounted through the passcode lock and the re-read after
 *   unlocking, so an open sheet survives it (#5018) — but not when the shares
 *   change underneath it, nor when a different passcode comes back, and never
 *   for a tree that opens locked
 * - while locked the tree is given only the stored shares, and the proven ones
 *   come back with the passcode — also through a second lock that lands before
 *   the re-read settles, and for a step that mounts while the lock is up
 * - a failed re-read after unlocking surfaces as an error instead of leaving
 *   the tree on the shares proven before the lock
 */
import {
  RootCurrentVaultProvider,
  useCurrentVault,
} from '@core/ui/vault/state/currentVault'
import { ValueTransfer } from '@lib/ui/base/ValueTransfer'
import { ErrorBoundary } from '@lib/ui/errors/ErrorBoundary'
import { act, render, screen } from '@testing-library/react'
import type { Vault, VaultAllKeyShares } from '@vultisig/core-mpc/vault/Vault'
import {
  VAULT_BACKUP_BLOB_MAGIC,
  VAULT_BACKUP_PBKDF2_HEADER_LEN,
} from '@vultisig/lib-utils/encryption/vaultBackup/vaultBackupConstants'
import { useEffect, useState } from 'react'
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'

const storage: {
  vaults: Vault[]
  currentVaultId: string | null
  hasPasscodeEncryption: boolean
  passcode: string | null
} = {
  vaults: [],
  currentVaultId: null,
  hasPasscodeEncryption: false,
  passcode: null,
}

// The view on top of the navigation history: a vault setup flow by default,
// the vault page for the ordinary vault switching cases.
let currentViewId = 'setupFastVault'
let singleKeygen: boolean | undefined
let reshare: 'regular' | 'migrate' | 'plugin' | undefined
let validateLegacyVaultKeyShares = async () => {}

let readCalls: {
  input: VaultAllKeyShares
  resolve: (shares: VaultAllKeyShares) => void
  reject: (error: unknown) => void
}[] = []

vi.mock('@core/ui/product/ProductLogoBlock', () => ({
  ProductLogoBlock: () => <div data-testid="splash" />,
}))

vi.mock('@core/ui/vault/state/UnreadableVaultRecovery', () => ({
  UnreadableVaultRecovery: () => <div data-testid="unreadable-recovery" />,
}))

// The provider only reads `validateLegacyVaultKeyShares` off the core state and
// passes it through to the share reader, which is stubbed below.
vi.mock('@core/ui/state/core', () => ({
  useCore: () => ({ validateLegacyVaultKeyShares }),
}))

vi.mock('@lib/ui/navigation/state', () => ({
  useOptionalNavigationHistory: () => [
    {
      id: currentViewId,
      state: {
        keygenOperation: reshare !== undefined ? { reshare } : { singleKeygen },
      },
    },
  ],
}))

// Imported at module scope by `currentVault.tsx` for hooks this test does not
// exercise; loading it would pull in the WalletCore WASM.
vi.mock('@core/ui/chain/providers/WalletCoreProvider', () => ({
  useAssertWalletCore: () => ({}),
}))

vi.mock('@core/ui/passcodeEncryption/state/passcode', () => ({
  usePasscode: () => [storage.passcode],
}))

vi.mock('@core/ui/passcodeEncryption/state/useIsPasscodeRequired', () => ({
  useIsPasscodeRequired: () => storage.hasPasscodeEncryption,
}))

vi.mock('@core/ui/storage/vaults', () => ({
  useVaults: () => storage.vaults,
}))

vi.mock('@core/ui/storage/currentVaultId', () => ({
  useCurrentVaultId: () => storage.currentVaultId,
}))

// Readability is resolved by hand so the window between "the vault is current"
// and "its shares are proven" can be held open across renders.
vi.mock('@core/ui/passcodeEncryption/core/vaultKeyShares', async () => {
  const actual = await vi.importActual<
    typeof import('@core/ui/passcodeEncryption/core/vaultKeyShares')
  >('@core/ui/passcodeEncryption/core/vaultKeyShares')

  return {
    ...actual,
    UnreadableVaultKeySharesError: class extends Error {},
    readVaultAllKeyShares: ({
      keyShares,
      chainKeyShares,
      keyShareMldsa,
    }: VaultAllKeyShares) =>
      new Promise<VaultAllKeyShares>((resolve, reject) => {
        readCalls.push({
          input: { keyShares, chainKeyShares, keyShareMldsa },
          resolve,
          reject,
        })
      }),
  }
})

const vaultId = 'ecdsa-public-key'
const secondVaultId = 'second-ecdsa-public-key'

const makeVault = (overrides: Partial<Vault> = {}): Vault => ({
  name: 'Vault #1',
  publicKeys: { ecdsa: vaultId, eddsa: 'eddsa-public-key' },
  signers: ['Server-1234', 'Mac-6001'],
  localPartyId: 'Mac-6001',
  hexChainCode: '0x123',
  keyShares: { ecdsa: 'stored-ecdsa', eddsa: 'stored-eddsa' },
  libType: 'DKLS',
  isBackedUp: false,
  order: 0,
  ...overrides,
})

const provenShares: VaultAllKeyShares = {
  keyShares: { ecdsa: 'proven-ecdsa', eddsa: 'proven-eddsa' },
}

const makePbkdf2Blob = (label: string) =>
  Buffer.concat([
    VAULT_BACKUP_BLOB_MAGIC,
    Buffer.alloc(
      VAULT_BACKUP_PBKDF2_HEADER_LEN - VAULT_BACKUP_BLOB_MAGIC.length + 16
    ),
    Buffer.from(label, 'utf8'),
  ]).toString('base64')

let mountCount = 0

// Stands in for a setup flow: `CreateFastVaultFlow` holds the name, email and
// password the user typed in a `ValueTransfer`, so a remount restarts it at the
// vault name step.
const SetupFlow = () => {
  useEffect(() => {
    mountCount += 1
  }, [])

  return (
    <ValueTransfer<string>
      from={({ onFinish }) => (
        <button onClick={() => onFinish('Vault #1')}>name your vault</button>
      )}
      to={({ value }) => <div>keygen for {value}</div>}
    />
  )
}

const renderTree = (children = <SetupFlow />) =>
  render(<RootCurrentVaultProvider>{children}</RootCurrentVaultProvider>)

const settle = () =>
  act(async () => {
    await Promise.resolve()
  })

const resolveReadAt = async (index: number, shares = provenShares) => {
  const call = readCalls[index]
  expect(call).toBeDefined()
  await act(async () => {
    call.resolve(shares)
  })
}

const resolveRead = (shares = provenShares) =>
  resolveReadAt(readCalls.length - 1, shares)

describe('RootCurrentVaultProvider tree continuity', () => {
  beforeEach(() => {
    storage.vaults = []
    storage.currentVaultId = null
    storage.hasPasscodeEncryption = false
    storage.passcode = null
    currentViewId = 'setupFastVault'
    singleKeygen = undefined
    reshare = undefined
    validateLegacyVaultKeyShares = async () => {}
    readCalls = []
    mountCount = 0
  })

  it('keeps a running setup flow mounted when the vault it wrote becomes current', async () => {
    const { rerender } = renderTree()

    await act(async () => {
      screen.getByText('name your vault').click()
    })
    expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    expect(mountCount).toBe(1)

    // `SaveVaultStep` succeeded: the vault is in storage and is now current,
    // while its shares are still being proven.
    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(screen.queryByTestId('splash')).toBeNull()
    expect(screen.getByText('keygen for Vault #1')).toBeDefined()

    await resolveRead()

    expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    expect(mountCount).toBe(1)
  })

  it.each([
    { viewId: 'setupFastVault', hasExistingVault: false },
    { viewId: 'setupFastVault', hasExistingVault: true },
    { viewId: 'setupSecureVault', hasExistingVault: false },
    { viewId: 'setupSecureVault', hasExistingVault: true },
    { viewId: 'joinKeygen', hasExistingVault: false },
    { viewId: 'joinKeygen', hasExistingVault: true },
  ])(
    'preserves $viewId progress after saving and refreshing records (existing vault: $hasExistingVault)',
    async ({ viewId, hasExistingVault }) => {
      currentViewId = viewId
      if (hasExistingVault) {
        storage.vaults = [makeVault()]
        storage.currentVaultId = vaultId
      }
      const { rerender } = renderTree()
      await settle()
      if (hasExistingVault) await resolveRead()
      await act(async () => screen.getByText('name your vault').click())

      const savedVault = makeVault({
        publicKeys: { ecdsa: secondVaultId, eddsa: 'second-eddsa' },
      })
      storage.vaults = [...storage.vaults, savedVault]
      storage.currentVaultId = secondVaultId
      rerender(
        <RootCurrentVaultProvider>
          <SetupFlow />
        </RootCurrentVaultProvider>
      )
      await settle()
      await resolveRead()
      const readsAfterSave = readCalls.length

      // Storage reloads reconstruct the records even when every byte is unchanged.
      storage.vaults = storage.vaults.map(vault => ({
        ...vault,
        keyShares: { ...vault.keyShares },
        publicKeys: { ...vault.publicKeys },
      }))
      rerender(
        <RootCurrentVaultProvider>
          <SetupFlow />
        </RootCurrentVaultProvider>
      )
      await settle()

      expect(readCalls).toHaveLength(readsAfterSave)
      expect(screen.getByText('keygen for Vault #1')).toBeDefined()
      expect(mountCount).toBe(1)
    }
  )

  it.each(
    ['singleKeygenFast', 'singleKeygenSecure', 'joinKeygen'].flatMap(viewId =>
      [false, true].map(encrypted => ({ viewId, encrypted }))
    )
  )(
    'keeps the validated snapshot while $viewId saves quantum keys (encrypted: $encrypted)',
    async ({ viewId, encrypted }) => {
      currentViewId = viewId
      singleKeygen = true
      storage.hasPasscodeEncryption = encrypted
      storage.passcode = encrypted ? 'passcode' : null
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      const VaultSnapshot = () => {
        const vault = useCurrentVault()
        return (
          <span>
            {vault.name}: {vault.publicKeyMldsa ?? 'no quantum key'}
          </span>
        )
      }
      const children = (
        <>
          <SetupFlow />
          <VaultSnapshot />
        </>
      )
      const { rerender } = renderTree(children)
      await settle()
      await resolveRead()
      await act(async () => screen.getByText('name your vault').click())

      storage.vaults = [
        {
          ...storage.vaults[0],
          name: 'Updated vault',
          keyShares: encrypted
            ? { ecdsa: 'resealed-ecdsa', eddsa: 'resealed-eddsa' }
            : storage.vaults[0].keyShares,
          publicKeyMldsa: 'new-quantum-public-key',
          keyShareMldsa: 'stored-quantum-share',
        },
      ]
      rerender(<RootCurrentVaultProvider>{children}</RootCurrentVaultProvider>)
      await settle()

      expect(readCalls).toHaveLength(2)
      expect(screen.getByText('keygen for Vault #1')).toBeDefined()
      expect(screen.getByText('Vault #1: no quantum key')).toBeDefined()
      expect(screen.queryByText(/Updated vault/)).toBeNull()
      await resolveRead({
        ...provenShares,
        keyShareMldsa: 'proven-quantum-share',
      })
      expect(
        screen.getByText('Updated vault: new-quantum-public-key')
      ).toBeDefined()
      expect(screen.getByText('keygen for Vault #1')).toBeDefined()
      expect(mountCount).toBe(1)
    }
  )

  it.each([
    'vault',
    'library',
    'passcode',
    'encryption',
    'lock',
    'validator',
    'regular join',
  ])(
    'withholds a quantum ceremony when its %s context changes',
    async context => {
      currentViewId = 'singleKeygenSecure'
      singleKeygen = true
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true
      storage.passcode = 'passcode'
      const { rerender } = renderTree()
      await settle()
      await resolveRead()
      await act(async () => screen.getByText('name your vault').click())
      storage.vaults = [
        { ...storage.vaults[0], keyShareMldsa: 'new-quantum-share' },
      ]

      if (context === 'vault') {
        storage.vaults[0].publicKeys = {
          ecdsa: secondVaultId,
          eddsa: 'second-eddsa',
        }
        storage.currentVaultId = secondVaultId
      }
      if (context === 'library') storage.vaults[0].libType = 'GG20'
      if (context === 'passcode') storage.passcode = 'different-passcode'
      if (context === 'encryption') storage.hasPasscodeEncryption = false
      if (context === 'lock') storage.passcode = null
      if (context === 'validator') validateLegacyVaultKeyShares = async () => {}
      if (context === 'regular join') {
        currentViewId = 'joinKeygen'
        singleKeygen = false
      }
      rerender(
        <RootCurrentVaultProvider>
          <SetupFlow />
        </RootCurrentVaultProvider>
      )
      await settle()
      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByText('keygen for Vault #1')).toBeNull()
    }
  )

  it('surfaces a failed quantum-key read instead of keeping the held snapshot', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => consoleError.mockRestore())
    currentViewId = 'singleKeygenSecure'
    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId
    const tree = () => (
      <ErrorBoundary fallback={() => <div data-testid="read-error" />}>
        <RootCurrentVaultProvider>
          <SetupFlow />
        </RootCurrentVaultProvider>
      </ErrorBoundary>
    )
    const { rerender } = render(tree())
    await settle()
    await resolveRead()
    await act(async () => screen.getByText('name your vault').click())
    storage.vaults = [
      { ...storage.vaults[0], keyShareMldsa: 'new-quantum-share' },
    ]
    rerender(tree())
    await settle()
    expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    await act(async () =>
      readCalls[1].reject(new Error('failed to read quantum share'))
    )
    expect(screen.getByTestId('read-error')).toBeDefined()
    expect(screen.queryByText('keygen for Vault #1')).toBeNull()
  })

  it('withholds the tree until a vault present from the first render is proven', async () => {
    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId

    renderTree()
    await settle()

    expect(screen.getByTestId('splash')).toBeDefined()
    expect(screen.queryByText('name your vault')).toBeNull()
    expect(mountCount).toBe(0)

    await resolveRead()

    expect(screen.queryByTestId('splash')).toBeNull()
    expect(screen.getByText('name your vault')).toBeDefined()
    expect(mountCount).toBe(1)
  })

  it('survives a vaults write that rebuilds the vault object', async () => {
    const vault = makeVault()
    storage.vaults = [vault]
    storage.currentVaultId = vaultId

    const { rerender } = renderTree()
    await settle()
    await resolveRead()
    expect(mountCount).toBe(1)

    // What a rename actually hands the provider. `useUpdateVaultMutation`
    // refetches `[StorageKey.vaults]`, and storage builds fresh objects on
    // every read — but React Query's structural sharing replaces only what
    // changed, and `mergeVaultsWithCoins` then spreads each vault into
    // `{...vault, coins}`. So the outer object is new while the share records
    // it was read from are the same ones.
    storage.vaults = [{ ...vault, name: 'Renamed' }]
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(screen.queryByTestId('splash')).toBeNull()
    expect(mountCount).toBe(1)
    // Nothing readability depends on moved, so the shares are not read again.
    expect(readCalls).toHaveLength(1)
  })

  it('withholds the tree when the shares themselves change', async () => {
    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId

    const { rerender } = renderTree()
    await settle()
    await resolveRead()
    expect(screen.getByText('name your vault')).toBeDefined()

    // A reshare keeps the vault id and replaces the share material.
    storage.vaults = [
      makeVault({
        keyShares: { ecdsa: 'reshared-ecdsa', eddsa: 'reshared-eddsa' },
      }),
    ]
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(screen.getByTestId('splash')).toBeDefined()
    expect(screen.queryByText('name your vault')).toBeNull()
  })

  it('holds the tree through re-renders while the saved vault is still unresolved', async () => {
    const { rerender } = renderTree()

    await act(async () => {
      screen.getByText('name your vault').click()
    })

    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId

    // The save fans out several storage writes, so the provider re-renders
    // more than once before the read it kicked off settles.
    for (let attempt = 0; attempt < 3; attempt++) {
      rerender(
        <RootCurrentVaultProvider>
          <SetupFlow />
        </RootCurrentVaultProvider>
      )
      await settle()

      expect(screen.queryByTestId('splash')).toBeNull()
      expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    }

    await resolveRead()

    expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    expect(mountCount).toBe(1)
  })

  it('withholds the tree when encryption is switched on over the same shares', async () => {
    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId

    const { rerender } = renderTree()
    await settle()
    await resolveRead()
    expect(screen.getByText('name your vault')).toBeDefined()

    // Same stored bytes, but they now have to be decrypted before they can be
    // provided, so the plaintext result proven a moment ago no longer applies.
    storage.hasPasscodeEncryption = true
    storage.passcode = 'passcode'
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(screen.getByTestId('splash')).toBeDefined()
    expect(screen.queryByText('name your vault')).toBeNull()
  })

  it('keeps a running setup flow mounted when a second vault becomes current', async () => {
    // The common case: the user already has a vault, so the flow runs with one
    // current and the save switches the current vault rather than creating the
    // first one.
    storage.vaults = [makeVault()]
    storage.currentVaultId = vaultId

    const { rerender } = renderTree()
    await settle()
    await resolveRead()

    await act(async () => {
      screen.getByText('name your vault').click()
    })
    expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    expect(mountCount).toBe(1)

    storage.vaults = [
      makeVault(),
      makeVault({
        name: 'Fast Vault #2',
        publicKeys: { ecdsa: secondVaultId, eddsa: 'second-eddsa-public-key' },
        keyShares: { ecdsa: 'second-ecdsa', eddsa: 'second-eddsa' },
      }),
    ]
    storage.currentVaultId = secondVaultId
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(screen.queryByTestId('splash')).toBeNull()
    expect(screen.getByText('keygen for Vault #1')).toBeDefined()

    await resolveRead({
      keyShares: { ecdsa: 'proven-second-ecdsa', eddsa: 'proven-second-eddsa' },
    })

    expect(screen.getByText('keygen for Vault #1')).toBeDefined()
    expect(mountCount).toBe(1)
  })

  it('withholds the tree when another existing vault is picked outside a setup flow', async () => {
    // The vault list switches the current vault and goes home. The vault page
    // must not keep rendering vault #1's data and actions under vault #2's id
    // while vault #2's shares are still being read.
    currentViewId = 'vault'
    const secondVault = makeVault({
      name: 'Vault #2',
      publicKeys: { ecdsa: secondVaultId, eddsa: 'second-eddsa-public-key' },
      keyShares: { ecdsa: 'second-ecdsa', eddsa: 'second-eddsa' },
    })
    storage.vaults = [makeVault(), secondVault]
    storage.currentVaultId = vaultId

    const { rerender } = renderTree()
    await settle()
    await resolveRead()
    expect(screen.getByText('name your vault')).toBeDefined()
    expect(mountCount).toBe(1)

    storage.currentVaultId = secondVaultId
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(screen.getByTestId('splash')).toBeDefined()
    expect(screen.queryByText('name your vault')).toBeNull()

    await resolveRead({
      keyShares: { ecdsa: 'proven-second-ecdsa', eddsa: 'proven-second-eddsa' },
    })

    expect(screen.queryByTestId('splash')).toBeNull()
    expect(screen.getByText('name your vault')).toBeDefined()
    expect(mountCount).toBe(2)
  })

  it('never provides a read whose shares were replaced on the same object while it was in flight', async () => {
    const vault = makeVault()
    storage.vaults = [vault]
    storage.currentVaultId = vaultId

    const { rerender } = renderTree()
    await settle()
    expect(readCalls).toHaveLength(1)
    expect(screen.getByTestId('splash')).toBeDefined()

    // The share material changes without the object identity changing, so the
    // result of the first read describes shares the vault no longer holds.
    // Observing the vault by reference alone would neither re-read nor ever
    // accept the in-flight result, leaving the app on the splash for good.
    vault.keyShares = { ecdsa: 'reshared-ecdsa', eddsa: 'reshared-eddsa' }
    rerender(
      <RootCurrentVaultProvider>
        <SetupFlow />
      </RootCurrentVaultProvider>
    )
    await settle()

    expect(readCalls).toHaveLength(2)
    expect(readCalls[1].input.keyShares).toEqual(vault.keyShares)

    await resolveReadAt(0)

    expect(screen.getByTestId('splash')).toBeDefined()
    expect(screen.queryByText('name your vault')).toBeNull()

    await resolveReadAt(1, {
      keyShares: {
        ecdsa: 'proven-reshared-ecdsa',
        eddsa: 'proven-reshared-eddsa',
      },
    })

    expect(screen.queryByTestId('splash')).toBeNull()
    expect(screen.getByText('name your vault')).toBeDefined()
  })

  describe('passcode lock', () => {
    const passcode = 'passcode'

    // Stands in for a vault screen with something open on it — the Receive
    // chain picker in the report — and shows which shares it was given.
    const VaultScreen = () => {
      const { keyShares } = useCurrentVault()

      useEffect(() => {
        mountCount += 1
      }, [])

      return (
        <>
          <ValueTransfer<string>
            from={({ onFinish }) => (
              <button onClick={() => onFinish('Select chain')}>receive</button>
            )}
            to={({ value }) => <div>{value}</div>}
          />
          <div data-testid="shares">{keyShares.ecdsa}</div>
        </>
      )
    }

    const rerenderTree = (rerender: ReturnType<typeof render>['rerender']) =>
      act(async () => {
        rerender(
          <RootCurrentVaultProvider>
            <VaultScreen />
          </RootCurrentVaultProvider>
        )
      })

    const renderUnlocked = async () => {
      currentViewId = 'vault'
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true
      storage.passcode = passcode

      const view = renderTree(<VaultScreen />)
      await settle()
      await resolveRead()

      await act(async () => {
        screen.getByText('receive').click()
      })
      expect(screen.getByText('Select chain')).toBeDefined()
      expect(mountCount).toBe(1)

      return view
    }

    it('keeps an open screen mounted through the lock and the re-read after unlocking', async () => {
      const { rerender } = await renderUnlocked()

      storage.passcode = null
      await rerenderTree(rerender)

      expect(screen.queryByTestId('splash')).toBeNull()
      expect(screen.getByText('Select chain')).toBeDefined()
      // The lock withholds every credential: whatever keeps running under it
      // sees only the stored, still-encrypted shares.
      expect(screen.getByTestId('shares').textContent).toBe('stored-ecdsa')
      // Nothing can be read without the passcode.
      expect(readCalls).toHaveLength(1)

      storage.passcode = passcode
      await rerenderTree(rerender)

      expect(readCalls).toHaveLength(2)
      expect(screen.queryByTestId('splash')).toBeNull()
      expect(screen.getByText('Select chain')).toBeDefined()
      // The proven shares are back with the passcode, before the read settles.
      expect(screen.getByTestId('shares').textContent).toBe('proven-ecdsa')

      await resolveRead()

      expect(screen.getByText('Select chain')).toBeDefined()
      expect(screen.getByTestId('shares').textContent).toBe('proven-ecdsa')
      expect(mountCount).toBe(1)
    })

    it('withholds the tree when the shares change while locked', async () => {
      const { rerender } = await renderUnlocked()

      storage.passcode = null
      storage.vaults = [
        makeVault({
          keyShares: { ecdsa: 'reshared-ecdsa', eddsa: 'reshared-eddsa' },
        }),
      ]
      await rerenderTree(rerender)

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByText('Select chain')).toBeNull()
    })

    it('withholds the tree until a different passcode proves the shares again', async () => {
      const { rerender } = await renderUnlocked()

      storage.passcode = null
      await rerenderTree(rerender)
      expect(screen.getByText('Select chain')).toBeDefined()

      storage.passcode = 'another passcode'
      await rerenderTree(rerender)

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByText('Select chain')).toBeNull()

      await resolveRead()

      expect(screen.queryByTestId('splash')).toBeNull()
      expect(mountCount).toBe(2)
    })

    it('keeps the screen through a second lock that lands before the re-read settles', async () => {
      const { rerender } = await renderUnlocked()

      storage.passcode = null
      await rerenderTree(rerender)

      storage.passcode = passcode
      await rerenderTree(rerender)
      expect(readCalls).toHaveLength(2)

      storage.passcode = null
      await rerenderTree(rerender)
      expect(screen.getByTestId('shares').textContent).toBe('stored-ecdsa')

      // The read started under the first unlock answers for a passcode that
      // has been withdrawn again, so it must not hand the proven shares over.
      await resolveReadAt(1)

      expect(screen.getByText('Select chain')).toBeDefined()
      expect(screen.getByTestId('shares').textContent).toBe('stored-ecdsa')

      storage.passcode = passcode
      await rerenderTree(rerender)

      expect(readCalls).toHaveLength(3)
      expect(screen.getByTestId('shares').textContent).toBe('proven-ecdsa')

      await resolveRead()

      expect(screen.getByText('Select chain')).toBeDefined()
      expect(screen.getByTestId('shares').textContent).toBe('proven-ecdsa')
      expect(mountCount).toBe(1)
    })

    it('withholds the tree when passcode encryption is turned off while locked', async () => {
      const { rerender } = await renderUnlocked()

      storage.passcode = null
      await rerenderTree(rerender)
      expect(screen.getByText('Select chain')).toBeDefined()

      // The same bytes, but they are no longer read through the passcode, so
      // the proof taken under it does not vouch for them.
      storage.hasPasscodeEncryption = false
      await rerenderTree(rerender)

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByText('Select chain')).toBeNull()

      await resolveRead()

      expect(screen.queryByTestId('splash')).toBeNull()
      expect(mountCount).toBe(2)
    })

    it('throws when the re-read after unlocking fails, rather than keep the held shares', async () => {
      // React reports the caught error on the console; that is expected here.
      const consoleError = vi
        .spyOn(console, 'error')
        .mockImplementation(() => {})
      onTestFinished(() => consoleError.mockRestore())

      currentViewId = 'vault'
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true
      storage.passcode = passcode

      const tree = () => (
        <ErrorBoundary fallback={() => <div data-testid="read-error" />}>
          <RootCurrentVaultProvider>
            <VaultScreen />
          </RootCurrentVaultProvider>
        </ErrorBoundary>
      )

      const { rerender } = render(tree())
      await settle()
      await resolveRead()
      expect(screen.getByTestId('shares').textContent).toBe('proven-ecdsa')

      storage.passcode = null
      await act(async () => {
        rerender(tree())
      })
      storage.passcode = passcode
      await act(async () => {
        rerender(tree())
      })

      await act(async () => {
        readCalls[1].reject(new Error('failed to read the shares'))
      })

      expect(screen.getByTestId('read-error')).toBeDefined()
      expect(screen.queryByTestId('shares')).toBeNull()
    })

    it('gives a step that mounts under the lock only the stored shares', async () => {
      // Stands in for a step that starts on its own, as keysign's signing
      // step does once the co-signers are in: whatever it captures when it
      // mounts is what it works with. The lock must never let that be the
      // proven shares, which is why ceremonies hold the auto-lock instead.
      const SelfStartingStep = () => {
        const { keyShares } = useCurrentVault()
        const [sharesAtMount] = useState(keyShares.ecdsa)

        return <div data-testid="shares-at-mount">{sharesAtMount}</div>
      }

      const { rerender } = await renderUnlocked()

      storage.passcode = null
      await act(async () => {
        rerender(
          <RootCurrentVaultProvider>
            <VaultScreen />
            <SelfStartingStep />
          </RootCurrentVaultProvider>
        )
      })

      expect(screen.getByTestId('shares-at-mount').textContent).toBe(
        'stored-ecdsa'
      )
      expect(screen.getByText('Select chain')).toBeDefined()
    })

    it('withholds the tree when it opens locked', async () => {
      currentViewId = 'vault'
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true

      renderTree(<VaultScreen />)
      await settle()

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(readCalls).toHaveLength(0)
      expect(mountCount).toBe(0)
    })

    it.each(['joinKeysign', 'vault'] as const)(
      'keeps %s mounted through a legacy-to-PBKDF2 re-encryption upgrade with unchanged shares',
      async viewId => {
        currentViewId = viewId
        storage.vaults = [makeVault()]
        storage.currentVaultId = vaultId
        storage.hasPasscodeEncryption = true
        storage.passcode = passcode

        const { rerender } = renderTree(<VaultScreen />)
        await settle()
        await resolveRead()
        await act(async () => {
          screen.getByText('receive').click()
        })
        expect(screen.getByText('Select chain')).toBeDefined()
        expect(mountCount).toBe(1)

        // Legacy blobs (headerless) are rewritten in-place to PBKDF2 blobs.
        storage.vaults = [
          makeVault({
            keyShares: {
              ecdsa: makePbkdf2Blob('upgraded-ecdsa'),
              eddsa: makePbkdf2Blob('upgraded-eddsa'),
            },
          }),
        ]
        await rerenderTree(rerender)

        expect(readCalls).toHaveLength(2)
        expect(screen.queryByTestId('splash')).toBeNull()
        expect(screen.getByText('Select chain')).toBeDefined()
        expect(screen.getByTestId('shares').textContent).toBe('proven-ecdsa')

        await resolveRead(provenShares)

        expect(screen.queryByTestId('splash')).toBeNull()
        expect(screen.getByText('Select chain')).toBeDefined()
        expect(mountCount).toBe(1)
      }
    )

    it('remounts without exposing differing shares when a legacy-to-PBKDF2 rewrite changes decrypted shares', async () => {
      currentViewId = 'joinKeysign'
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true
      storage.passcode = passcode

      const seenPerMount: string[][] = []
      const Observer = () => {
        const { keyShares } = useCurrentVault()
        const [mountIndex] = useState(() => {
          const idx = seenPerMount.length
          seenPerMount.push([])
          return idx
        })
        seenPerMount[mountIndex].push(keyShares.ecdsa)
        return <VaultScreen />
      }

      const { rerender } = renderTree(<Observer />)
      await settle()
      await resolveRead()
      await act(async () => {
        screen.getByText('receive').click()
      })
      expect(mountCount).toBe(1)

      storage.vaults = [
        makeVault({
          keyShares: {
            ecdsa: makePbkdf2Blob('replaced-ecdsa'),
            eddsa: makePbkdf2Blob('replaced-eddsa'),
          },
        }),
      ]
      await act(async () => {
        rerender(
          <RootCurrentVaultProvider>
            <Observer />
          </RootCurrentVaultProvider>
        )
      })
      expect(screen.getByText('Select chain')).toBeDefined()

      await resolveRead({
        keyShares: {
          ecdsa: 'different-proven-ecdsa',
          eddsa: 'different-proven-eddsa',
        },
      })

      expect(mountCount).toBe(2)
      expect(seenPerMount[0]).not.toContain('different-proven-ecdsa')
      expect(screen.getByTestId('shares').textContent).toBe(
        'different-proven-ecdsa'
      )
      expect(screen.queryByText('Select chain')).toBeNull()
    })

    it('withholds immediately on a real share replacement of already-PBKDF2 shares outside a writing view', async () => {
      currentViewId = 'vault'
      storage.vaults = [
        makeVault({
          keyShares: {
            ecdsa: makePbkdf2Blob('initial-ecdsa'),
            eddsa: makePbkdf2Blob('initial-eddsa'),
          },
        }),
      ]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true
      storage.passcode = passcode

      const { rerender } = renderTree(<VaultScreen />)
      await settle()
      await resolveRead()
      expect(mountCount).toBe(1)

      storage.vaults = [
        makeVault({
          keyShares: {
            ecdsa: makePbkdf2Blob('replaced-ecdsa'),
            eddsa: makePbkdf2Blob('replaced-eddsa'),
          },
        }),
      ]
      await rerenderTree(rerender)

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByTestId('shares')).toBeNull()
    })

    it('withholds immediately when a legacy-to-PBKDF2 rewrite also changes public keys', async () => {
      currentViewId = 'vault'
      storage.vaults = [makeVault()]
      storage.currentVaultId = vaultId
      storage.hasPasscodeEncryption = true
      storage.passcode = passcode

      const { rerender } = renderTree(<VaultScreen />)
      await settle()
      await resolveRead()

      storage.vaults = [
        makeVault({
          publicKeys: { ecdsa: vaultId, eddsa: 'changed-eddsa-public-key' },
          keyShares: {
            ecdsa: makePbkdf2Blob('upgraded-ecdsa'),
            eddsa: makePbkdf2Blob('upgraded-eddsa'),
          },
        }),
      ]
      await rerenderTree(rerender)

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByTestId('shares')).toBeNull()
    })
  })

  describe('reshare and GG20 upgrade same-vault saves', () => {
    it.each(
      [
        { viewId: 'reshareVaultFast', reshareOp: undefined },
        { viewId: 'reshareVaultSecure', reshareOp: undefined },
        { viewId: 'joinKeygen', reshareOp: 'regular' as const },
      ].flatMap(entry =>
        [false, true].map(encrypted => ({ ...entry, encrypted }))
      )
    )(
      'keeps $viewId (reshare: $reshareOp, encrypted: $encrypted) mounted through a same-vault save',
      async ({ viewId, reshareOp, encrypted }) => {
        currentViewId = viewId
        reshare = reshareOp
        storage.hasPasscodeEncryption = encrypted
        storage.passcode = encrypted ? 'passcode' : null
        storage.vaults = [makeVault()]
        storage.currentVaultId = vaultId

        const VaultSnapshot = () => {
          const vault = useCurrentVault()
          return (
            <span data-testid="snapshot">
              {vault.name}:{vault.keyShares.ecdsa}
            </span>
          )
        }
        const children = (
          <>
            <SetupFlow />
            <VaultSnapshot />
          </>
        )
        const { rerender } = renderTree(children)
        await settle()
        await resolveRead()
        await act(async () => screen.getByText('name your vault').click())

        storage.vaults = [
          makeVault({
            name: 'Reshared vault',
            keyShares: { ecdsa: 'reshared-ecdsa', eddsa: 'reshared-eddsa' },
          }),
        ]
        rerender(
          <RootCurrentVaultProvider>{children}</RootCurrentVaultProvider>
        )
        await settle()

        expect(readCalls).toHaveLength(2)
        expect(screen.queryByTestId('splash')).toBeNull()
        expect(screen.getByText('keygen for Vault #1')).toBeDefined()
        // Never pairs new metadata with old proven shares while unsettled.
        expect(screen.getByTestId('snapshot').textContent).toBe(
          'Vault #1:proven-ecdsa'
        )

        await resolveRead({
          keyShares: {
            ecdsa: 'proven-reshared-ecdsa',
            eddsa: 'proven-reshared-eddsa',
          },
        })

        expect(screen.getByTestId('snapshot').textContent).toBe(
          'Reshared vault:proven-reshared-ecdsa'
        )
        expect(screen.getByText('keygen for Vault #1')).toBeDefined()
        expect(mountCount).toBe(1)
      }
    )

    it.each([
      { viewId: 'migrateVault', reshareOp: undefined },
      { viewId: 'joinKeygen', reshareOp: 'migrate' as const },
    ])(
      'keeps $viewId (reshare: $reshareOp) mounted across a GG20-to-DKLS upgrade save',
      async ({ viewId, reshareOp }) => {
        currentViewId = viewId
        reshare = reshareOp
        storage.vaults = [makeVault({ libType: 'GG20' })]
        storage.currentVaultId = vaultId

        const { rerender } = renderTree()
        await settle()
        await resolveRead()
        await act(async () => screen.getByText('name your vault').click())

        storage.vaults = [
          makeVault({
            libType: 'DKLS',
            keyShares: { ecdsa: 'dkls-ecdsa', eddsa: 'dkls-eddsa' },
          }),
        ]
        rerender(
          <RootCurrentVaultProvider>
            <SetupFlow />
          </RootCurrentVaultProvider>
        )
        await settle()

        expect(screen.queryByTestId('splash')).toBeNull()
        expect(screen.getByText('keygen for Vault #1')).toBeDefined()

        await resolveRead({
          keyShares: { ecdsa: 'proven-dkls-ecdsa', eddsa: 'proven-dkls-eddsa' },
        })
        expect(screen.getByText('keygen for Vault #1')).toBeDefined()
        expect(mountCount).toBe(1)
      }
    )

    it('withholds a non-migrate reshare view when libType changes from GG20 to DKLS', async () => {
      currentViewId = 'reshareVaultSecure'
      storage.vaults = [makeVault({ libType: 'GG20' })]
      storage.currentVaultId = vaultId

      const { rerender } = renderTree()
      await settle()
      await resolveRead()
      await act(async () => screen.getByText('name your vault').click())

      storage.vaults = [
        makeVault({
          libType: 'DKLS',
          keyShares: { ecdsa: 'dkls-ecdsa', eddsa: 'dkls-eddsa' },
        }),
      ]
      rerender(
        <RootCurrentVaultProvider>
          <SetupFlow />
        </RootCurrentVaultProvider>
      )
      await settle()

      expect(screen.getByTestId('splash')).toBeDefined()
      expect(screen.queryByText('keygen for Vault #1')).toBeNull()
    })
  })
})
