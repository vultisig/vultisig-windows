// @vitest-environment happy-dom
import { create } from '@bufbuild/protobuf'
import type { StdSignDoc } from '@cosmjs/amino'
import { ChildrenProp } from '@lib/ui/props'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { initWasm, TW, WalletCore } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { CosmosSpecificSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/blockchain_specific_pb'
import { CoinSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/coin_pb'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import {
  CosmosCoinSchema,
  CosmosFeeSchema,
  CosmosMsgSchema,
  SignAminoSchema,
} from '@vultisig/core-mpc/types/vultisig/keysign/v1/wasm_execute_contract_payload_pb'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { getRecordUnionValue } from '@vultisig/lib-utils/record/union/getRecordUnionValue'
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

import { unknownTxHash } from '../../../../chain/tx/unknownTxHash'
import {
  createLocalCosmosSigner,
  getDappBroadcastTxHash,
  isAminoSignatureValid,
  osmosisChainId,
  toAminoSignResponse,
} from '../../tx/osmosis/osmosisKeplrSigning.fixture'
import { osmosisMainnetTxs } from '../../tx/osmosis/osmosisMainnetTxs.fixture'

// Runs the real keysign mutation for amino-signed Osmosis dApp requests:
// WalletCore signing inputs, pre-signing hashes, compilation and the hash
// rebuild. Only the MPC round (a local key signs instead), the vault key
// lookup and the broadcast are stand-ins.

type LocalSigner = ReturnType<typeof createLocalCosmosSigner>

const harness = vi.hoisted(() => {
  const state: { walletCore?: WalletCore; signer?: LocalSigner } = {}
  const getState = () => {
    if (!state.walletCore || !state.signer) {
      throw new Error('WalletCore is not initialized')
    }
    return { walletCore: state.walletCore, signer: state.signer }
  }
  return { state, getState, broadcast: vi.fn() }
})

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
vi.mock(import('../../broadcastKeysignTx'), async importOriginal => ({
  ...(await importOriginal()),
  broadcastKeysignTx: harness.broadcast,
}))

import { useKeysignMutation } from './useKeysignMutation'

type AminoMsg = StdSignDoc['msgs'][number]

type OsmosisAminoRequest = {
  msgs: readonly AminoMsg[]
  fee: StdSignDoc['fee']
  memo: string
  timeoutHeight: string
}

const accountNumber = '2913507'
const sequence = '18'

const getSignDoc = ({
  msgs,
  fee,
  memo,
  timeoutHeight,
}: OsmosisAminoRequest): StdSignDoc => ({
  chain_id: osmosisChainId,
  account_number: accountNumber,
  sequence,
  fee,
  msgs,
  memo,
  timeout_height: timeoutHeight,
})

type GetKeysignPayloadInput = {
  request: OsmosisAminoRequest
  skipBroadcast: boolean
}

// Mirrors the popup's `buildSendTxKeysignPayload` for a Keplr `signAmino`.
const getKeysignPayload = ({
  request,
  skipBroadcast,
}: GetKeysignPayloadInput) => {
  const { signer } = harness.getState()

  return create(KeysignPayloadSchema, {
    coin: create(CoinSchema, {
      chain: Chain.Osmosis,
      ticker: 'OSMO',
      address: signer.address,
      hexPublicKey: signer.hexPublicKey,
      decimals: 6,
      isNativeToken: true,
    }),
    memo: request.memo,
    skipBroadcast,
    blockchainSpecific: {
      case: 'cosmosSpecific',
      value: create(CosmosSpecificSchema, {
        accountNumber: BigInt(accountNumber),
        sequence: BigInt(sequence),
      }),
    },
    signData: {
      case: 'signAmino',
      value: create(SignAminoSchema, {
        fee: create(CosmosFeeSchema, {
          gas: request.fee.gas,
          amount: request.fee.amount.map(coin =>
            create(CosmosCoinSchema, coin)
          ),
        }),
        msgs: request.msgs.map(({ type, value }) =>
          create(CosmosMsgSchema, { type, value: JSON.stringify(value) })
        ),
        timeoutHeight: BigInt(request.timeoutHeight),
      }),
    },
  })
}

const runKeysign = async (input: GetKeysignPayloadInput) => {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  })
  const { result } = renderHook(
    () =>
      useKeysignMutation({ payload: { keysign: getKeysignPayload(input) } }),
    {
      wrapper: ({ children }: ChildrenProp) => (
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      ),
    }
  )

  act(() => result.current.mutate())
  await waitFor(() => expect(result.current.isIdle).toBe(false))
  await waitFor(() => expect(result.current.isPending).toBe(false))

  return result.current
}

const signOsmosisAmino = async (request: OsmosisAminoRequest) => {
  const { walletCore } = harness.getState()
  const mutation = await runKeysign({ request, skipBroadcast: true })
  expect(mutation.error).toBeNull()

  const [tx] = getRecordUnionValue(shouldBePresent(mutation.data), 'txs')
  const output = TW.Cosmos.Proto.SigningOutput.fromObject(tx.data.toJSON())
  const response = toAminoSignResponse({
    signDoc: getSignDoc(request),
    walletCoreJson: output.json,
  })

  return {
    trackedHash: tx.hash,
    response,
    isSignatureValid: isAminoSignatureValid({ walletCore, ...response }),
  }
}

const swapTx = shouldBePresent(
  osmosisMainnetTxs.find(
    ({ typeUrl }) =>
      typeUrl === '/osmosis.poolmanager.v1beta1.MsgSwapExactAmountIn'
  )
)

// The only listed message with no mainnet transaction to take a fixture from.
const undelegateRequest: OsmosisAminoRequest = {
  msgs: [
    {
      type: 'osmosis/MsgUndelegateFromValidatorSet',
      value: {
        delegator: 'osmo1sav9eq38eyhj89f3xyxmn3fstrs8gnvqk0nt6e',
        coin: { denom: 'uosmo', amount: '2500000' },
      },
    },
  ],
  fee: { amount: [{ denom: 'uosmo', amount: '7500' }], gas: '300000' },
  memo: '',
  timeoutHeight: '74372520',
}

// A real Osmosis message (lockup) that is not in the hash rebuild's registry.
const lockTokensMsg: AminoMsg = {
  type: 'osmosis/lockup/lock-tokens',
  value: {
    owner: 'osmo1sav9eq38eyhj89f3xyxmn3fstrs8gnvqk0nt6e',
    duration: '1209600000000000',
    coins: [{ denom: 'gamm/pool/1', amount: '1000000000000000000' }],
  },
}

const lockTokensRequest: OsmosisAminoRequest = {
  ...undelegateRequest,
  msgs: [lockTokensMsg],
}

describe('useKeysignMutation for amino-signed Osmosis dApp requests', () => {
  beforeAll(async () => {
    const walletCore = await initWasm()
    harness.state.walletCore = walletCore
    harness.state.signer = createLocalCosmosSigner(walletCore)
  })

  beforeEach(() => {
    harness.broadcast.mockReset()
  })

  it.each([
    ...osmosisMainnetTxs.map(tx => [tx.typeUrl, tx] as const),
    [
      '/osmosis.valsetpref.v1beta1.MsgUndelegateFromValidatorSet',
      undelegateRequest,
    ] as const,
  ])(
    'signs %s and tracks the hash the dApp broadcasts',
    async (_typeUrl, request) => {
      const { trackedHash, response, isSignatureValid } =
        await signOsmosisAmino(request)

      expect(isSignatureValid).toBe(true)
      expect(response.signed.msgs).toEqual(request.msgs)
      expect(trackedHash).toBe(getDappBroadcastTxHash(response))
      expect(harness.broadcast).not.toHaveBeenCalled()
    }
  )

  // Regression for #5251: the rebuild threw on the first Osmosis amino type.
  it('tracks the swap hash instead of failing after the co-sign', async () => {
    const { trackedHash } = await signOsmosisAmino(swapTx)

    expect(trackedHash).toMatch(/^[0-9A-F]{64}$/)
  })

  it('tracks the hash when an Osmosis swap and a bank send share a tx', async () => {
    const { signer } = harness.getState()
    const sendMsg: AminoMsg = {
      type: 'cosmos-sdk/MsgSend',
      value: {
        from_address: signer.address,
        to_address: 'osmo1sav9eq38eyhj89f3xyxmn3fstrs8gnvqk0nt6e',
        amount: [{ denom: 'uosmo', amount: '1000' }],
      },
    }
    const { trackedHash, response, isSignatureValid } = await signOsmosisAmino({
      ...swapTx,
      msgs: [...swapTx.msgs, sendMsg],
    })

    expect(isSignatureValid).toBe(true)
    expect(trackedHash).toBe(getDappBroadcastTxHash(response))
  })

  it.each([
    ['an unregistered Osmosis message', [lockTokensMsg]],
    [
      'a swap alongside an unregistered message',
      [...swapTx.msgs, lockTokensMsg],
    ],
  ])(
    'returns the signature with an unknown hash for %s',
    async (_label, msgs) => {
      const { trackedHash, isSignatureValid } = await signOsmosisAmino({
        ...lockTokensRequest,
        msgs,
      })

      expect(isSignatureValid).toBe(true)
      expect(trackedHash).toBe(unknownTxHash)
      expect(harness.broadcast).not.toHaveBeenCalled()
    }
  )

  it('refuses to broadcast a tx whose hash it cannot rebuild', async () => {
    const mutation = await runKeysign({
      request: lockTokensRequest,
      skipBroadcast: false,
    })

    expect(mutation.error?.message).toContain(
      "Amino type identifier 'osmosis/lockup/lock-tokens' does not exist"
    )
    expect(harness.broadcast).not.toHaveBeenCalled()
  })
})
