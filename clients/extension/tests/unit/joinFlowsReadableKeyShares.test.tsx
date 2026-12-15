// @vitest-environment happy-dom
/**
 * Regression tests for
 * https://github.com/vultisig/vultisig-windows/issues/5371: with App Lock on,
 * the key shares in storage are sealed under the passcode. Joining a session
 * another device started took the vault straight from storage, so a reshare,
 * upgrade, post-quantum keygen or co-sign ran on the ciphertext.
 *
 * Both join providers must now hand their flow the shares read the way the
 * current vault reads them:
 *
 * - shares sealed under the passcode in memory reach the flow as plaintext
 * - with App Lock off, the stored plaintext passes through as before
 * - shares that cannot be read never reach the flow, which ends on an error
 * - a flow opened while locked waits for unlock instead of failing
 * - a co-sign locked on its verify step stays mounted, is given no share
 *   material under the lock (not even plaintext left by an interrupted
 *   passcode removal), and gets the plaintext back on unlock
 * - neither provider re-reads or unmounts its flow when the stored vault is
 *   rewritten underneath it (the co-sign by the legacy-KDF upgrade after
 *   unlock, the keygen by saving its own result), and a co-sign never pairs
 *   the shares it opened with with a replaced vault's party id
 * - a co-sign stops before joining when the stored vault was deleted or
 *   changed its party id, signers or library, but once joined it is never
 *   taken down by a storage change, since its ceremony and broadcast would
 *   carry on unseen: not by deleting the vault, not by App Lock switching off
 *   when that deletion removes the last sealed shares, and a vault missing
 *   when the flow opened stays missing for it
 * - a keygen join, which saves a vault, does stop when App Lock switches off
 *   that way, rather than go on to store the result unencrypted
 * - a keygen join holds the auto-lock only once the shares are read, not on
 *   the error screen of a join that cannot proceed
 *
 * The passcode cipher is real; only the MPC library's share parser is stubbed,
 * so that it accepts the labeled plaintext shares and rejects ciphertext the
 * way the native parser does.
 */
import { JoinKeygenProviders } from '@core/ui/mpc/keygen/join/JoinKeygenProviders'
import { JoinKeygenVaultProvider } from '@core/ui/mpc/keygen/join/state/keygenVault'
import { useKeygenVault } from '@core/ui/mpc/keygen/state/keygenVault'
import { JoinKeysignVaultGuard } from '@core/ui/mpc/keysign/join/JoinKeysignVaultGuard'
import { JoinKeysignVaultIdentityCheck } from '@core/ui/mpc/keysign/join/JoinKeysignVaultIdentityCheck'
import {
  PasscodeAutoLockHoldsProvider,
  usePasscodeAutoLockHolds,
} from '@core/ui/passcodeEncryption/autoLock/passcodeAutoLockHolds'
import { encryptSample } from '@core/ui/passcodeEncryption/core/sample'
import { encryptVaultAllKeyShares } from '@core/ui/passcodeEncryption/core/vaultKeyShares'
import {
  PasscodeProvider,
  usePasscode,
} from '@core/ui/passcodeEncryption/state/passcode'
import { StorageKey } from '@core/ui/storage/StorageKey'
import { VaultsProvider } from '@core/ui/storage/vaults'
import { useCurrentVault } from '@core/ui/vault/state/currentVault'
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { ThemeProvider } from '@lib/ui/theme/ThemeProvider'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { Chain } from '@vultisig/core-chain/Chain'
import type { Vault } from '@vultisig/core-mpc/vault/Vault'
import { getRecordUnionValue } from '@vultisig/lib-utils/record/union/getRecordUnionValue'
import { ReactNode, useEffect } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The Spinner in the pending state reaches the Lottie player (needs a real
// canvas) and the Rive runtime (fetches WASM from a CDN at import time).
vi.mock('lottie-react', () => ({ default: () => null }))
vi.mock('@lib/ui/animations/Animation', () => ({ Animation: () => null }))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ children }: { children?: ReactNode }) => children ?? null,
}))

vi.mock('@core/ui/mpc/bootstrapMpcEngine', () => ({
  loadMpcEngine: async () => undefined,
}))

vi.mock('@vultisig/core-mpc/lib/initialize', () => ({
  initializeMpcLib: async () => undefined,
}))

// Plaintext shares are labeled `*-share`; anything else, ciphertext included,
// fails to parse, as it does in the native library.
vi.mock('@vultisig/core-mpc/lib/keyshare', () => ({
  toMpcLibKeyshare: ({
    keyShare,
    signatureAlgorithm,
  }: {
    keyShare: string
    signatureAlgorithm: string
  }) => {
    if (!keyShare.endsWith('-share')) {
      throw new Error('Invalid MPC keyshare')
    }

    return {
      publicKey: () =>
        Buffer.from(signatureAlgorithm === 'ecdsa' ? 'aa' : 'bb', 'hex'),
      free: () => undefined,
    }
  },
}))

vi.mock('@vultisig/core-mpc/mldsa/initializeMldsa', () => ({
  initializeMldsaLib: async () => undefined,
}))

// The ML-DSA share is base64; only the labeled plaintext parses.
vi.mock('@vultisig/lib-mldsa/vs_wasm', () => ({
  Keyshare: {
    fromBytes: (value: Uint8Array) => {
      if (Buffer.from(value).toString() !== 'mldsa-share') {
        throw new Error('Invalid MLDSA keyshare')
      }

      return {
        publicKey: () => Buffer.from('cc', 'hex'),
        free: () => undefined,
      }
    },
  },
}))

const viewStateHolder: { value: unknown } = vi.hoisted(() => ({
  value: undefined,
}))

vi.mock('@core/ui/navigation/hooks/useCoreViewState', () => ({
  useCoreViewState: () => [viewStateHolder.value],
}))

const navigate = vi.hoisted(() => vi.fn())

vi.mock('@core/ui/navigation/hooks/useCoreNavigate', () => ({
  useCoreNavigate: () => navigate,
}))

const passcodeEncryptionHolder: { value: { encryptedSample: string } | null } =
  vi.hoisted(() => ({ value: null }))

vi.mock('@core/ui/state/core', () => ({
  useCore: () => ({
    mpcDevice: 'extension',
    goBack: () => {},
    openUrl: () => {},
    version: 'test',
    getPasscodeEncryption: async () => passcodeEncryptionHolder.value,
  }),
}))

const passcode = '135790'

const plainKeyShares = { ecdsa: 'ecdsa-share', eddsa: 'eddsa-share' }

const plainOptionalShares = {
  chainKeyShares: { [Chain.Bitcoin]: 'bitcoin-share' },
  keyShareMldsa: Buffer.from('mldsa-share').toString('base64'),
}

const baseVault: Vault = {
  name: 'Test Vault',
  publicKeys: { ecdsa: 'aa', eddsa: 'bb' },
  signers: ['extension-1', 'iphone-2'],
  hexChainCode: 'chain-code',
  localPartyId: 'extension-1',
  libType: 'DKLS',
  keyShares: plainKeyShares,
  ...plainOptionalShares,
  publicKeyMldsa: 'cc',
  isBackedUp: true,
  order: 0,
}

type StoredState = {
  vault: Vault
  encryptedSample: string | null
}

const sealKeyShares = (key: string) =>
  encryptVaultAllKeyShares({
    keyShares: plainKeyShares,
    ...plainOptionalShares,
    key,
  })

// Each sealing is a real PBKDF2 derivation. Sealing once per passcode keeps the
// file from starving the derivation-heavy tests running beside it.
const sealedStates = new Map<string, Promise<StoredState>>()
let encryptedSample: Promise<string> | undefined

/** Seeds the vault the way storage holds it with App Lock on. */
const seedSealedVault = (sealedUnder = passcode): Promise<StoredState> => {
  const cached = sealedStates.get(sealedUnder)
  if (cached) {
    return cached
  }

  encryptedSample ??= encryptSample({ key: passcode, value: 'sample' })
  const sample = encryptedSample

  const state = (async () => ({
    vault: { ...baseVault, ...(await sealKeyShares(sealedUnder)) },
    encryptedSample: await sample,
  }))()
  sealedStates.set(sealedUnder, state)

  return state
}

const seedPlainVault = (): StoredState => ({
  vault: baseVault,
  encryptedSample: null,
})

/** Locks and unlocks the in-memory passcode, the way the lock screen does. */
const PasscodeControls = () => {
  const [, setPasscode] = usePasscode()

  return (
    <>
      <button data-testid="lock" onClick={() => setPasscode(null)} />
      <button data-testid="unlock" onClick={() => setPasscode(passcode)} />
    </>
  )
}

let mounts = 0

const CurrentVaultProbe = () => {
  const { keyShares, chainKeyShares, keyShareMldsa, localPartyId } =
    useCurrentVault()

  useEffect(() => {
    mounts++
  }, [])

  return (
    <>
      <span data-testid="shares">{JSON.stringify(keyShares)}</span>
      <span data-testid="optional-shares">
        {JSON.stringify({ chainKeyShares, keyShareMldsa })}
      </span>
      <span data-testid="party">{localPartyId}</span>
    </>
  )
}

const KeygenVaultProbe = () => {
  const { keyShares } = getRecordUnionValue(useKeygenVault(), 'existingVault')

  useEffect(() => {
    mounts++
  }, [])

  return <span data-testid="shares">{JSON.stringify(keyShares)}</span>
}

const AutoLockHoldsProbe = () => {
  const [holds] = usePasscodeAutoLockHolds()

  return <span data-testid="holds">{holds}</span>
}

const noKeyShares = { ecdsa: '', eddsa: '' }

const renderWithStorage = (
  { vault, encryptedSample }: StoredState,
  passcodeInMemory: string | null,
  children: ReactNode
) => {
  passcodeEncryptionHolder.value = encryptedSample ? { encryptedSample } : null

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  queryClient.setQueryData(
    [StorageKey.passcodeEncryption],
    passcodeEncryptionHolder.value
  )

  const tree = (storedVault: Vault | null) => (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider theme={darkTheme}>
        <PasscodeProvider initialValue={passcodeInMemory}>
          <VaultsProvider
            value={storedVault ? [{ ...storedVault, coins: [] }] : []}
          >
            <PasscodeControls />
            {children}
          </VaultsProvider>
        </PasscodeProvider>
      </ThemeProvider>
    </QueryClientProvider>
  )

  const view = render(tree(vault))

  /**
   * Replaces the vault in storage, the way a write to the vaults does; `null`
   * deletes it.
   */
  const rewriteStoredVault = (storedVault: Vault | null) =>
    view.rerender(tree(storedVault))

  return { ...view, rewriteStoredVault }
}

// Every read runs a real PBKDF2 derivation, which is slow while the rest of the
// suite runs beside it in other workers.
const asyncTimeout = { timeout: 15_000 }

const readOptionalShares = () =>
  JSON.parse(shouldHaveText(screen.getByTestId('optional-shares')))

const readShares = async () =>
  JSON.parse(
    shouldHaveText(await screen.findByTestId('shares', {}, asyncTimeout))
  )

const shouldHaveText = (element: HTMLElement) => {
  const text = element.textContent
  if (text === null) {
    throw new Error('Expected text content')
  }
  return text
}

afterEach(() => {
  cleanup()
})

beforeEach(() => {
  mounts = 0
  navigate.mockReset()
})

describe('JoinKeysignVaultGuard', () => {
  beforeEach(() => {
    viewStateHolder.value = {
      vaultId: baseVault.publicKeys.ecdsa,
      keysignMsg: {},
    }
  })

  /**
   * `verify` stands in for the step before joining, which checks the stored
   * vault; `signing` for the joined session, which no storage change stops.
   */
  type RenderGuardInput = {
    stored: StoredState
    passcodeInMemory: string | null
    step?: 'verify' | 'signing'
  }

  const renderGuard = ({
    stored,
    passcodeInMemory,
    step = 'signing',
  }: RenderGuardInput) =>
    renderWithStorage(
      stored,
      passcodeInMemory,
      <JoinKeysignVaultGuard>
        {step === 'verify' ? (
          <JoinKeysignVaultIdentityCheck>
            <CurrentVaultProbe />
          </JoinKeysignVaultIdentityCheck>
        ) : (
          <CurrentVaultProbe />
        )}
      </JoinKeysignVaultGuard>
    )

  it('gives the co-sign flow plaintext shares when they are sealed under the passcode', async () => {
    renderGuard({ stored: await seedSealedVault(), passcodeInMemory: passcode })

    expect(await readShares()).toEqual(plainKeyShares)
  })

  it('passes stored plaintext shares through with App Lock off', async () => {
    renderGuard({ stored: seedPlainVault(), passcodeInMemory: null })

    expect(await readShares()).toEqual(plainKeyShares)
  })

  it('never renders the flow when the shares cannot be read', async () => {
    renderGuard({
      stored: await seedSealedVault('999999'),
      passcodeInMemory: passcode,
    })

    expect(
      await screen.findByText('vault_cannot_be_opened', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()

    fireEvent.click(screen.getByText('back'))
    expect(navigate).toHaveBeenCalledWith({ id: 'vault' })
  })

  it('waits for unlock when opened while locked, then reads', async () => {
    renderGuard({ stored: await seedSealedVault(), passcodeInMemory: null })

    await act(async () => {})

    expect(screen.queryByTestId('shares')).toBeNull()
    expect(screen.queryByText('vault_cannot_be_opened')).toBeNull()
    expect(screen.getByText('opening_vault')).toBeTruthy()

    fireEvent.click(screen.getByTestId('unlock'))

    expect(await readShares()).toEqual(plainKeyShares)
  })

  it('stays mounted through a lock on the verify step, with no shares under the lock', async () => {
    renderGuard({
      stored: await seedSealedVault(),
      passcodeInMemory: passcode,
      step: 'verify',
    })

    expect(await readShares()).toEqual(plainKeyShares)
    expect(readOptionalShares()).toEqual(plainOptionalShares)
    expect(mounts).toBe(1)

    fireEvent.click(screen.getByTestId('lock'))

    expect(await readShares()).toEqual(noKeyShares)
    expect(readOptionalShares()).toEqual({})
    expect(mounts).toBe(1)

    fireEvent.click(screen.getByTestId('unlock'))

    expect(await readShares()).toEqual(plainKeyShares)
    expect(readOptionalShares()).toEqual(plainOptionalShares)
    expect(mounts).toBe(1)
  })

  it('gives no shares under the lock when storage holds plaintext behind a stale passcode proof', async () => {
    // An interrupted passcode removal: the shares were written back in
    // plaintext, but the passcode proof was never cleared.
    const { encryptedSample } = await seedSealedVault()
    renderGuard({
      stored: { vault: baseVault, encryptedSample },
      passcodeInMemory: passcode,
    })

    expect(await readShares()).toEqual(plainKeyShares)
    expect(readOptionalShares()).toEqual(plainOptionalShares)

    fireEvent.click(screen.getByTestId('lock'))

    expect(await readShares()).toEqual(noKeyShares)
    expect(readOptionalShares()).toEqual({})
  })

  const sealReplacementShares = () =>
    encryptVaultAllKeyShares({
      keyShares: {
        ecdsa: 'reshared-ecdsa-share',
        eddsa: 'reshared-eddsa-share',
      },
      chainKeyShares: undefined,
      keyShareMldsa: undefined,
      key: passcode,
    })

  it('keeps verifying with the shares it opened with when they are replaced under the same identity', async () => {
    const { rewriteStoredVault } = renderGuard({
      stored: await seedSealedVault(),
      passcodeInMemory: passcode,
      step: 'verify',
    })

    expect(await readShares()).toEqual(plainKeyShares)

    rewriteStoredVault({ ...baseVault, ...(await sealReplacementShares()) })
    await act(async () => {})

    expect(screen.queryByText('vault_changed_during_keysign')).toBeNull()
    expect(await readShares()).toEqual(plainKeyShares)
    expect(screen.getByTestId('party').textContent).toBe(baseVault.localPartyId)
    expect(mounts).toBe(1)
  })

  it('stops before joining when the vault is replaced by a share with another party id', async () => {
    const { rewriteStoredVault } = renderGuard({
      stored: await seedSealedVault(),
      passcodeInMemory: passcode,
      step: 'verify',
    })

    expect(await readShares()).toEqual(plainKeyShares)

    // Another device's share of the same vault, imported mid-flow: same vault
    // id, different party.
    rewriteStoredVault({
      ...baseVault,
      ...(await sealReplacementShares()),
      localPartyId: 'iphone-2',
    })

    expect(
      await screen.findByText('vault_changed_during_keysign', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()

    fireEvent.click(screen.getByText('back'))
    expect(navigate).toHaveBeenCalledWith({ id: 'vault' })
  })

  it('stops before joining when the replaced vault has other signers', async () => {
    const { rewriteStoredVault } = renderGuard({
      stored: await seedSealedVault(),
      passcodeInMemory: passcode,
      step: 'verify',
    })

    expect(await readShares()).toEqual(plainKeyShares)

    rewriteStoredVault({
      ...baseVault,
      ...(await sealReplacementShares()),
      signers: ['extension-1', 'iphone-3'],
    })

    expect(
      await screen.findByText('vault_changed_during_keysign', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()
  })

  it('stops before joining when the vault is deleted', async () => {
    const { rewriteStoredVault } = renderGuard({
      stored: await seedSealedVault(),
      passcodeInMemory: passcode,
      step: 'verify',
    })

    expect(await readShares()).toEqual(plainKeyShares)

    rewriteStoredVault(null)

    expect(
      await screen.findByText('vault_changed_during_keysign', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()
  })

  it('keeps a joined session mounted when the vault is replaced or deleted', async () => {
    const { rewriteStoredVault } = renderGuard({
      stored: await seedSealedVault(),
      passcodeInMemory: passcode,
    })

    expect(await readShares()).toEqual(plainKeyShares)

    // The ceremony and its broadcast run on whatever happens to the tree, so
    // taking it down would only hide a signature still being made.
    rewriteStoredVault({
      ...baseVault,
      ...(await sealReplacementShares()),
      localPartyId: 'iphone-2',
    })
    await act(async () => {})

    expect(screen.queryByText('vault_changed_during_keysign')).toBeNull()
    expect(await readShares()).toEqual(plainKeyShares)
    expect(screen.getByTestId('party').textContent).toBe(baseVault.localPartyId)

    rewriteStoredVault(null)
    await act(async () => {})

    expect(screen.queryByText('vault_is_not_loaded')).toBeNull()
    expect(await readShares()).toEqual(plainKeyShares)
    expect(mounts).toBe(1)
  })

  it('stays on vault not loaded when the vault shows up after the flow opened', async () => {
    const stored = await seedSealedVault()
    // Storage holds only another vault when the flow opens.
    const { rewriteStoredVault } = renderGuard({
      stored: {
        ...stored,
        vault: { ...stored.vault, publicKeys: { ecdsa: 'dd', eddsa: 'ee' } },
      },
      passcodeInMemory: passcode,
    })

    expect(screen.getByText('vault_is_not_loaded')).toBeTruthy()

    rewriteStoredVault(stored.vault)
    await act(async () => {})

    expect(screen.getByText('vault_is_not_loaded')).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()
  })

  it('keeps a joined session mounted when deleting the vault switches App Lock off', async () => {
    // Passcode recovery state: sealed shares with no passcode proof, so App
    // Lock is on only because of them, and deleting the vault turns it off.
    const { vault } = await seedSealedVault()
    const { rewriteStoredVault } = renderGuard({
      stored: { vault, encryptedSample: null },
      passcodeInMemory: passcode,
    })

    expect(await readShares()).toEqual(plainKeyShares)

    rewriteStoredVault(null)
    await act(async () => {})

    expect(screen.queryByText('vault_cannot_be_opened')).toBeNull()
    expect(await readShares()).toEqual(plainKeyShares)
    expect(mounts).toBe(1)
  })

  it('stays mounted when the stored shares are rewritten under the same passcode', async () => {
    const stored = await seedSealedVault()
    const { rewriteStoredVault } = renderGuard({
      stored: stored,
      passcodeInMemory: passcode,
    })

    expect(await readShares()).toEqual(plainKeyShares)

    // What the legacy-KDF upgrade does right after unlock: the same shares,
    // sealed again into different bytes.
    const resealed = { ...baseVault, ...(await sealKeyShares(passcode)) }
    expect(resealed.keyShares).not.toEqual(stored.vault.keyShares)

    rewriteStoredVault(resealed)
    await act(async () => {})

    expect(screen.queryByText('opening_vault')).toBeNull()
    expect(await readShares()).toEqual(plainKeyShares)
    expect(mounts).toBe(1)
  })
})

describe('JoinKeygenVaultProvider', () => {
  beforeEach(() => {
    viewStateHolder.value = {
      keygenOperation: { reshare: 'regular' },
      keygenMsg: {
        sessionId: 'session',
        vaultName: baseVault.name,
        publicKeyEcdsa: baseVault.publicKeys.ecdsa,
        hexChainCode: baseVault.hexChainCode,
        oldResharePrefix: '',
        oldParties: baseVault.signers,
        serviceName: 'service',
        encryptionKeyHex: 'encryption-key',
        useVultisigRelay: true,
      },
    }
  })

  const renderProvider = (
    stored: StoredState,
    passcodeInMemory: string | null
  ) =>
    renderWithStorage(
      stored,
      passcodeInMemory,
      <JoinKeygenVaultProvider>
        <KeygenVaultProbe />
      </JoinKeygenVaultProvider>
    )

  it('gives the ceremony plaintext shares when they are sealed under the passcode', async () => {
    renderProvider(await seedSealedVault(), passcode)

    expect(await readShares()).toEqual(plainKeyShares)
  })

  it('passes stored plaintext shares through with App Lock off', async () => {
    renderProvider(seedPlainVault(), null)

    expect(await readShares()).toEqual(plainKeyShares)
  })

  it('keeps the vault it opened with when saving the result rewrites it', async () => {
    const { rewriteStoredVault } = renderProvider(
      await seedSealedVault(),
      passcode
    )

    expect(await readShares()).toEqual(plainKeyShares)

    const sealedResult = await encryptVaultAllKeyShares({
      keyShares: {
        ecdsa: 'reshared-ecdsa-share',
        eddsa: 'reshared-eddsa-share',
      },
      chainKeyShares: undefined,
      keyShareMldsa: undefined,
      key: passcode,
    })

    rewriteStoredVault({ ...baseVault, ...sealedResult })
    await act(async () => {})

    expect(screen.queryByText('opening_vault')).toBeNull()
    expect(await readShares()).toEqual(plainKeyShares)
    expect(mounts).toBe(1)
  })

  it('stops the ceremony instead of keeping shares when deleting the vault switches App Lock off', async () => {
    // Passcode recovery state, as in the co-sign case. A keygen saves a vault
    // at the end, and with App Lock reading as off it would save it
    // unencrypted, so unlike the co-sign it must not carry on.
    const { vault } = await seedSealedVault()
    const { rewriteStoredVault } = renderProvider(
      { vault, encryptedSample: null },
      passcode
    )

    expect(await readShares()).toEqual(plainKeyShares)

    rewriteStoredVault(null)

    expect(
      await screen.findByText('vault_cannot_be_opened', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()
  })

  it('never renders the ceremony when the shares cannot be read', async () => {
    renderProvider(await seedSealedVault('999999'), passcode)

    expect(
      await screen.findByText('vault_cannot_be_opened', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.queryByTestId('shares')).toBeNull()
  })

  it('holds the auto-lock only once the shares are read', async () => {
    const renderProviders = (stored: StoredState) =>
      renderWithStorage(
        stored,
        passcode,
        <PasscodeAutoLockHoldsProvider>
          <AutoLockHoldsProbe />
          <JoinKeygenProviders>
            <KeygenVaultProbe />
          </JoinKeygenProviders>
        </PasscodeAutoLockHoldsProvider>
      )

    const unreadable = renderProviders(await seedSealedVault('999999'))

    expect(
      await screen.findByText('vault_cannot_be_opened', {}, asyncTimeout)
    ).toBeTruthy()
    expect(screen.getByTestId('holds').textContent).toBe('0')

    unreadable.unmount()

    renderProviders(await seedSealedVault())

    expect(await readShares()).toEqual(plainKeyShares)
    // The hold registers in an effect after the ceremony's subtree mounts.
    await waitFor(() =>
      expect(screen.getByTestId('holds').textContent).toBe('1')
    )
  })

  it('waits for unlock when opened while locked, then reads', async () => {
    renderProvider(await seedSealedVault(), null)

    await act(async () => {})

    expect(screen.queryByTestId('shares')).toBeNull()
    expect(screen.queryByText('vault_cannot_be_opened')).toBeNull()

    fireEvent.click(screen.getByTestId('unlock'))

    expect(await readShares()).toEqual(plainKeyShares)
  })
})
