// @vitest-environment happy-dom

/**
 * Keplr bridge `signAmino` for Osmosis messages, as app.osmosis.zone drives it.
 *
 * The provider, the popup's keysign payload builder, WalletCore signing and
 * the keysign mutation (with its tx hash rebuild) all run for real. Stand-ins
 * cover only what needs a device or the network: the MPC round (a local key),
 * the account / chain-state reads, and the popup transport. The dApp side is
 * cosmjs with an Osmosis registry, building the TxRaw it would broadcast from
 * the response, so each test checks the popup tracks that exact hash.
 */
import { create } from '@bufbuild/protobuf'
import { XDEFIKeplrProvider } from '@clients/extension/src/inpage/providers/xdefiKeplr'
import { ITransactionPayload } from '@core/inpage-provider/popup/view/resolvers/sendTx/interfaces'
import { buildSendTxKeysignPayload } from '@core/inpage-provider/popup/view/resolvers/sendTx/keysignPayload/build'
import { unknownTxHash } from '@core/ui/chain/tx/unknownTxHash'
import { useKeysignMutation } from '@core/ui/mpc/keysign/action/mutations/useKeysignMutation'
import {
  createLocalCosmosSigner,
  getDappBroadcastTxHash,
  isAminoSignatureValid,
  osmosisChainId,
} from '@core/ui/mpc/keysign/tx/osmosis/osmosisKeplrSigning.fixture'
import {
  osmosisMainnetOneClickTradingTx,
  osmosisMainnetTxs,
} from '@core/ui/mpc/keysign/tx/osmosis/osmosisMainnetTxs.fixture'
import { StdSignDoc } from '@cosmjs/amino'
import { ChildrenProp } from '@lib/ui/props'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { initWasm, WalletCore } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { chainFeeCoin } from '@vultisig/core-chain/coin/chainFeeCoin'
import { CosmosSpecificSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/blockchain_specific_pb'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { getRecordUnionValue } from '@vultisig/lib-utils/record/union/getRecordUnionValue'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

type LocalSigner = ReturnType<typeof createLocalCosmosSigner>

const harness = vi.hoisted(() => {
  const state: { walletCore?: WalletCore; signer?: LocalSigner } = {}
  const getState = () => {
    if (!state.walletCore || !state.signer) {
      throw new Error('WalletCore is not initialized')
    }
    return { walletCore: state.walletCore, signer: state.signer }
  }
  return {
    state,
    getState,
    callPopup: vi.fn(),
    getChainSpecific: vi.fn(),
    broadcast: vi.fn(),
  }
})

// Inpage → background / popup transport.
vi.mock('@clients/extension/src/inpage/providers/core/requestAccount', () => ({
  requestAccount: async () => {
    const { signer } = harness.getState()
    return { address: signer.address, publicKey: signer.hexPublicKey }
  },
}))
vi.mock('@core/inpage-provider/background', () => ({
  callBackground: async (call: Record<string, unknown>) =>
    'getAppChainId' in call ? 'osmosis-1' : undefined,
}))
vi.mock('@core/inpage-provider/background/events/inpage', () => ({
  addBackgroundEventListener: vi.fn(),
}))
vi.mock('@core/inpage-provider/popup', () => ({
  callPopup: harness.callPopup,
}))

// Chain-state read (account number, sequence) the payload builder makes.
vi.mock('@vultisig/core-mpc/keysign/chainSpecific', () => ({
  getChainSpecific: harness.getChainSpecific,
}))

// The vault and its signers.
vi.mock('@core/ui/chain/providers/WalletCoreProvider', () => ({
  useAssertWalletCore: () => harness.getState().walletCore,
}))
vi.mock('@core/ui/vault/state/currentVault', () => ({
  useCurrentVault: () => ({}),
}))
vi.mock('@core/ui/mpc/keysign/action/state/keysignAction', () => ({
  useKeysignAction:
    () =>
    async ({ msgs }: { msgs: string[] }) =>
      harness.getState().signer.sign(msgs),
}))
vi.mock('@core/ui/mpc/keysign/action/state/keysignMutationListener', () => ({
  useKeysignMutationListener: () => ({}),
}))
vi.mock('@vultisig/core-chain/publicKey/getPublicKey', () => ({
  getPublicKey: () => harness.getState().signer.publicKey,
}))
vi.mock(
  import('@core/ui/mpc/keysign/broadcastKeysignTx'),
  async importOriginal => ({
    ...(await importOriginal()),
    broadcastKeysignTx: harness.broadcast,
  })
)

const accountNumber = '2913507'
const sequence = '18'

const runKeysignMutation = async (keysignPayload: KeysignPayload) => {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const { result } = renderHook(
    () => useKeysignMutation({ payload: { keysign: keysignPayload } }),
    {
      wrapper: ({ children }: ChildrenProp) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    }
  )

  act(() => result.current.mutate())
  await waitFor(() => expect(result.current.isSuccess).toBe(true))

  return shouldBePresent(result.current.data)
}

// What the `sendTx` popup does for a Keplr keysign request: parse it into a
// keysign payload, sign, and resolve with the serialized txs.
const runSendTxPopup = async ({ sendTx }: { sendTx: ITransactionPayload }) => {
  const { walletCore, signer } = harness.getState()
  const { transactionDetails } = getRecordUnionValue(sendTx, 'keysign')

  const keysignPayload = await buildSendTxKeysignPayload({
    parsedTx: {
      coin: { ...chainFeeCoin[Chain.Osmosis], address: signer.address },
      customTxData: {
        regular: {
          ...getRecordUnionValue(sendTx, 'keysign'),
          coin: chainFeeCoin[Chain.Osmosis],
        },
      },
      skipBroadcast: transactionDetails.skipBroadcast,
    },
    publicKey: signer.publicKey,
    walletCore,
    vaultId: 'vault-id',
    localPartyId: 'local-party',
  })

  const result = await runKeysignMutation(keysignPayload)

  return getRecordUnionValue(result, 'txs').map(({ hash, data }) => ({
    hash,
    data: data.toJSON(),
  }))
}

const createProvider = (): XDEFIKeplrProvider =>
  Reflect.construct(XDEFIKeplrProvider, [
    '0.0.1',
    'extension',
    { sendMessage: vi.fn() },
    {},
  ])

type AminoMsg = StdSignDoc['msgs'][number]

const withSender = (msgs: readonly AminoMsg[]): AminoMsg[] =>
  msgs.map(({ type, value }) => ({
    type,
    value: { ...value, sender: harness.getState().signer.address },
  }))

type GetSignDocInput = {
  msgs: readonly AminoMsg[]
  fee: StdSignDoc['fee']
  memo: string
  timeoutHeight: string
}

const getSignDoc = ({
  msgs,
  fee,
  memo,
  timeoutHeight,
}: GetSignDocInput): StdSignDoc => ({
  chain_id: osmosisChainId,
  account_number: accountNumber,
  sequence,
  fee,
  msgs: withSender(msgs),
  memo,
  timeout_height: timeoutHeight,
})

const signAmino = async (signDoc: StdSignDoc) => {
  const { walletCore, signer } = harness.getState()
  const response = await createProvider().signAmino(
    osmosisChainId,
    signer.address,
    signDoc
  )
  const [popupResult] = await harness.callPopup.mock.results[0].value

  return {
    response,
    trackedHash: popupResult.hash,
    isSignatureValid: isAminoSignatureValid({ walletCore, ...response }),
  }
}

const swapTx = osmosisMainnetTxs[0]

describe('Keplr bridge signAmino with Osmosis messages', () => {
  beforeAll(async () => {
    const walletCore = await initWasm()
    harness.state.walletCore = walletCore
    harness.state.signer = createLocalCosmosSigner(walletCore)
  })

  beforeEach(() => {
    harness.broadcast.mockReset()
    harness.callPopup.mockReset()
    harness.callPopup.mockImplementation(runSendTxPopup)
    harness.getChainSpecific.mockReset()
    harness.getChainSpecific.mockResolvedValue({
      case: 'cosmosSpecific',
      value: create(CosmosSpecificSchema, {
        accountNumber: BigInt(accountNumber),
        sequence: BigInt(sequence),
        gas: 7500n,
      }),
    })
  })

  it('signs an app.osmosis.zone swap the chain would accept and tracks its hash', async () => {
    const signDoc = getSignDoc(swapTx)

    const { response, trackedHash, isSignatureValid } = await signAmino(signDoc)

    const [popupCall] = harness.callPopup.mock.calls
    expect(popupCall[0].sendTx.keysign.transactionDetails).toMatchObject({
      skipBroadcast: true,
      aminoPayload: { timeoutHeight: swapTx.timeoutHeight },
    })
    expect(response.signed).toEqual(signDoc)
    expect(isSignatureValid).toBe(true)
    expect(trackedHash).toBe(getDappBroadcastTxHash(response))
    expect(harness.broadcast).not.toHaveBeenCalled()
  })

  it('signs a 1-Click Trading swap with its authenticator rotation and tracks its hash', async () => {
    const signDoc = getSignDoc(osmosisMainnetOneClickTradingTx)

    const { response, trackedHash, isSignatureValid } = await signAmino(signDoc)

    expect(response.signed.msgs.map(({ type }) => type)).toEqual([
      'osmosis/poolmanager/swap-exact-amount-in',
      'osmosis/smartaccount/remove-authenticator',
      'osmosis/smartaccount/add-authenticator',
    ])
    expect(isSignatureValid).toBe(true)
    expect(trackedHash).toBe(getDappBroadcastTxHash(response))
  })

  it('still hands the dApp its signature when the hash cannot be rebuilt', async () => {
    const signDoc = getSignDoc({
      ...swapTx,
      msgs: [
        {
          type: 'osmosis/lockup/lock-tokens',
          value: {
            duration: '1209600000000000',
            coins: [{ denom: 'gamm/pool/1', amount: '1000000000000000000' }],
          },
        },
      ],
    })

    const { response, trackedHash, isSignatureValid } = await signAmino(signDoc)

    expect(response.signed).toEqual(signDoc)
    expect(isSignatureValid).toBe(true)
    expect(trackedHash).toBe(unknownTxHash)
    expect(harness.broadcast).not.toHaveBeenCalled()
  })
})
