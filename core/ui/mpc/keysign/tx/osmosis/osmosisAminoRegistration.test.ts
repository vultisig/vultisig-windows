import { create } from '@bufbuild/protobuf'
import { unknownTxHash } from '@core/ui/chain/tx/unknownTxHash'
import { createWasmAminoConverters } from '@cosmjs/cosmwasm-stargate'
import { fromBase64, fromHex, toBase64, toHex } from '@cosmjs/encoding'
import { createDefaultAminoConverters } from '@cosmjs/stargate'
import { sha256 } from '@noble/hashes/sha2.js'
import { initWasm, WalletCore } from '@trustwallet/wallet-core'
import { CosmosSpecificSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/blockchain_specific_pb'
import { CoinSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/coin_pb'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import {
  SignAminoSchema,
  SignDirectSchema,
} from '@vultisig/core-mpc/types/vultisig/keysign/v1/wasm_execute_contract_payload_pb'
import { PubKey } from 'cosmjs-types/cosmos/crypto/secp256k1/keys'
import { SignMode } from 'cosmjs-types/cosmos/tx/signing/v1beta1/signing'
import { AuthInfo, TxBody, TxRaw } from 'cosmjs-types/cosmos/tx/v1beta1/tx'
import { Any } from 'cosmjs-types/google/protobuf/any'
import { beforeAll, describe, expect, it } from 'vitest'

import { getCosmosDAppTxHash } from '../getCosmosDAppTxHash'
import { getCosmosKeplrBridgeTxHash } from '../getCosmosKeplrBridgeTxHash'
import {
  osmosisAminoConverters,
  osmosisRegistryTypes,
} from './osmosisAminoMessages'
import {
  isAminoSignatureValid,
  osmosisChainId,
} from './osmosisKeplrSigning.fixture'
import {
  osmosisMainnetDirectSwapTx,
  osmosisMainnetOneClickTradingTx,
  osmosisMainnetTxs,
} from './osmosisMainnetTxs.fixture'

// The messages issue #5251 lists, with the amino names from
// osmosis-labs/osmosis `proto/osmosis/**/tx.proto` (`option (amino.name)`).
const listedOsmosisMessages = [
  [
    'poolmanager',
    '/osmosis.poolmanager.v1beta1.MsgSwapExactAmountIn',
    'osmosis/poolmanager/swap-exact-amount-in',
  ],
  [
    'poolmanager',
    '/osmosis.poolmanager.v1beta1.MsgSwapExactAmountOut',
    'osmosis/poolmanager/swap-exact-amount-out',
  ],
  [
    'poolmanager',
    '/osmosis.poolmanager.v1beta1.MsgSplitRouteSwapExactAmountIn',
    'osmosis/poolmanager/split-amount-in',
  ],
  [
    'poolmanager',
    '/osmosis.poolmanager.v1beta1.MsgSplitRouteSwapExactAmountOut',
    'osmosis/poolmanager/split-amount-out',
  ],
  ['gamm', '/osmosis.gamm.v1beta1.MsgJoinPool', 'osmosis/gamm/join-pool'],
  ['gamm', '/osmosis.gamm.v1beta1.MsgExitPool', 'osmosis/gamm/exit-pool'],
  [
    'gamm',
    '/osmosis.gamm.v1beta1.MsgJoinSwapExternAmountIn',
    'osmosis/gamm/join-swap-extern-amount-in',
  ],
  [
    'concentratedliquidity',
    '/osmosis.concentratedliquidity.v1beta1.MsgCreatePosition',
    'osmosis/cl-create-position',
  ],
  [
    'concentratedliquidity',
    '/osmosis.concentratedliquidity.v1beta1.MsgAddToPosition',
    'osmosis/cl-add-to-position',
  ],
  [
    'concentratedliquidity',
    '/osmosis.concentratedliquidity.v1beta1.MsgWithdrawPosition',
    'osmosis/cl-withdraw-position',
  ],
  [
    'concentratedliquidity',
    '/osmosis.concentratedliquidity.v1beta1.MsgCollectSpreadRewards',
    'osmosis/cl-col-sp-rewards',
  ],
  [
    'concentratedliquidity',
    '/osmosis.concentratedliquidity.v1beta1.MsgCollectIncentives',
    'osmosis/cl-collect-incentives',
  ],
  [
    'valsetpref',
    '/osmosis.valsetpref.v1beta1.MsgSetValidatorSetPreference',
    'osmosis/MsgSetValidatorSetPreference',
  ],
  [
    'valsetpref',
    '/osmosis.valsetpref.v1beta1.MsgDelegateToValidatorSet',
    'osmosis/MsgDelegateToValidatorSet',
  ],
  [
    'valsetpref',
    '/osmosis.valsetpref.v1beta1.MsgUndelegateFromValidatorSet',
    'osmosis/MsgUndelegateFromValidatorSet',
  ],
  [
    'valsetpref',
    '/osmosis.valsetpref.v1beta1.MsgUndelegateFromRebalancedValidatorSet',
    'osmosis/MsgUndelegateFromRebalValset',
  ],
  [
    'valsetpref',
    '/osmosis.valsetpref.v1beta1.MsgWithdrawDelegationRewards',
    'osmosis/MsgWithdrawDelegationRewards',
  ],
  [
    'smartaccount',
    '/osmosis.smartaccount.v1beta1.MsgAddAuthenticator',
    'osmosis/smartaccount/add-authenticator',
  ],
  [
    'smartaccount',
    '/osmosis.smartaccount.v1beta1.MsgRemoveAuthenticator',
    'osmosis/smartaccount/remove-authenticator',
  ],
] as const

// Real Osmosis amino names outside the issue's list, so outside the registry.
const unregisteredOsmosisAminoTypes = [
  'osmosis/lockup/lock-tokens',
  'osmosis/lockup/begin-unlock-period-lock',
  'osmosis/superfluid-delegate',
  'osmosis/lock-and-superfluid-delegate',
  'osmosis/unpool-whitelisted-pool',
  'osmosis/cl-transfer-positions',
  'osmosis/cl-fungify-charged-positions',
  'osmosis/tokenfactory/create-denom',
  'osmosis/smartaccount/set-active-state',
  'osmosis/gamm/swap-exact-amount-in',
  'osmosis/MsgRedelegateValidatorSet',
]

type AminoMsg = { type: string; value: Record<string, unknown> }

type AminoTxFixture = {
  hexPublicKey: string
  sequence: string
  fee: { amount: { denom: string; amount: string }[]; gas: string }
  memo: string
  timeoutHeight: string
  signature: string
  msgs: readonly AminoMsg[]
}

const [swapTx] = osmosisMainnetTxs

type GetAminoHashInputInput = {
  tx?: AminoTxFixture
  msgs?: readonly AminoMsg[]
  skipBroadcast?: boolean
}

const getAminoHashInput = ({
  tx = swapTx,
  msgs = tx.msgs,
  skipBroadcast = true,
}: GetAminoHashInputInput) => ({
  keysignPayload: create(KeysignPayloadSchema, {
    skipBroadcast,
    coin: create(CoinSchema, { hexPublicKey: tx.hexPublicKey }),
    blockchainSpecific: {
      case: 'cosmosSpecific',
      value: create(CosmosSpecificSchema, { sequence: BigInt(tx.sequence) }),
    },
    signData: {
      case: 'signAmino',
      value: create(SignAminoSchema, {
        timeoutHeight: BigInt(tx.timeoutHeight),
      }),
    },
  }),
  signedAminoJson: JSON.stringify({
    tx: {
      msg: msgs,
      fee: tx.fee,
      memo: tx.memo,
      signatures: [
        {
          pub_key: {
            type: 'tendermint/PubKeySecp256k1',
            value: toBase64(fromHex(tx.hexPublicKey)),
          },
          signature: tx.signature,
        },
      ],
    },
  }),
  signatureBytes: undefined,
})

const sha256UpperHex = (bytes: Uint8Array) => toHex(sha256(bytes)).toUpperCase()

describe('Osmosis amino registration', () => {
  const listedTypeUrls = listedOsmosisMessages.map(([, typeUrl]) => typeUrl)

  it('registers an encoder and a converter for exactly the listed messages', () => {
    const encoderTypeUrls = osmosisRegistryTypes.map(([typeUrl]) => typeUrl)

    expect([...encoderTypeUrls].sort()).toEqual([...listedTypeUrls].sort())
    expect(Object.keys(osmosisAminoConverters).sort()).toEqual(
      [...listedTypeUrls].sort()
    )
  })

  it.each(listedOsmosisMessages)(
    'maps the %s message %s to its on-chain amino name',
    (_module, typeUrl, aminoType) => {
      expect(osmosisAminoConverters[typeUrl]?.aminoType).toBe(aminoType)
    }
  )

  it('gives every message its own amino name', () => {
    const aminoTypes = Object.values(osmosisAminoConverters).map(
      ({ aminoType }) => aminoType
    )

    expect(new Set(aminoTypes).size).toBe(aminoTypes.length)
  })

  it('shadows none of the cosmjs default or wasm converters', () => {
    const cosmjsConverters = {
      ...createDefaultAminoConverters(),
      ...createWasmAminoConverters(),
    }
    const cosmjsAminoTypes = new Set(
      Object.values(cosmjsConverters).map(({ aminoType }) => aminoType)
    )

    listedOsmosisMessages.forEach(([, typeUrl, aminoType]) => {
      expect(cosmjsConverters).not.toHaveProperty([typeUrl])
      expect(cosmjsAminoTypes.has(aminoType)).toBe(false)
    })
  })

  it.each(listedOsmosisMessages)(
    'rebuilds a hash for a %s %s through the production registry',
    (_module, _typeUrl, aminoType) => {
      const hash = getCosmosKeplrBridgeTxHash(
        getAminoHashInput({ msgs: [{ type: aminoType, value: {} }] })
      )

      expect(hash).toMatch(/^[0-9A-F]{64}$/)
    }
  )
})

describe('Osmosis amino hash rebuild against independent references', () => {
  let walletCore: WalletCore

  beforeAll(async () => {
    walletCore = await initWasm()
  })

  // No MsgUndelegateFromValidatorSet has ever landed on osmosis-1, so the
  // reference TxRaw is assembled with cosmjs-types around message bytes
  // written by hand from the proto (delegator = 1, coin = 3).
  it('rebuilds the TxRaw cosmjs-types assembles for an undelegate', () => {
    const undelegate = {
      typeUrl: '/osmosis.valsetpref.v1beta1.MsgUndelegateFromValidatorSet',
      bytes: '0a066f736d6f31611a0a0a05756f736d6f120135',
      amino: {
        type: 'osmosis/MsgUndelegateFromValidatorSet',
        value: { delegator: 'osmo1a', coin: { denom: 'uosmo', amount: '5' } },
      },
    }

    const bodyBytes = TxBody.encode(
      TxBody.fromPartial({
        messages: [
          Any.fromPartial({
            typeUrl: undelegate.typeUrl,
            value: fromHex(undelegate.bytes),
          }),
        ],
        memo: swapTx.memo,
        timeoutHeight: BigInt(swapTx.timeoutHeight),
      })
    ).finish()
    const authInfoBytes = AuthInfo.encode(
      AuthInfo.fromPartial({
        signerInfos: [
          {
            publicKey: Any.fromPartial({
              typeUrl: '/cosmos.crypto.secp256k1.PubKey',
              value: PubKey.encode({
                key: fromHex(swapTx.hexPublicKey),
              }).finish(),
            }),
            modeInfo: {
              single: { mode: SignMode.SIGN_MODE_LEGACY_AMINO_JSON },
            },
            sequence: BigInt(swapTx.sequence),
          },
        ],
        fee: {
          amount: swapTx.fee.amount,
          gasLimit: BigInt(swapTx.fee.gas),
        },
      })
    ).finish()
    const expected = sha256UpperHex(
      TxRaw.encode(
        TxRaw.fromPartial({
          bodyBytes,
          authInfoBytes,
          signatures: [fromBase64(swapTx.signature)],
        })
      ).finish()
    )

    expect(
      getCosmosKeplrBridgeTxHash(
        getAminoHashInput({ msgs: [undelegate.amino] })
      )
    ).toBe(expected)
  })

  describe('a mainnet 1-Click Trading tx (swap + authenticator rotation)', () => {
    const tx = osmosisMainnetOneClickTradingTx
    const signDoc = {
      chain_id: osmosisChainId,
      account_number: tx.accountNumber,
      sequence: tx.sequence,
      fee: tx.fee,
      msgs: tx.msgs,
      memo: tx.memo,
      timeout_height: tx.timeoutHeight,
    }
    const signature = {
      pub_key: {
        type: 'tendermint/PubKeySecp256k1',
        value: toBase64(fromHex(tx.hexPublicKey)),
      },
      signature: tx.signature,
    }

    it('carries the amino messages its signature was made over', () => {
      expect(
        isAminoSignatureValid({ walletCore, signed: signDoc, signature })
      ).toBe(true)
      expect(
        isAminoSignatureValid({
          walletCore,
          signed: { ...signDoc, memo: 'OsmosisFE' },
          signature,
        })
      ).toBe(false)
    })

    it('rebuilds the hash the chain recorded', () => {
      expect(getCosmosKeplrBridgeTxHash(getAminoHashInput({ tx }))).toBe(
        tx.txHash
      )
    })
  })

  it('hashes the bytes of a direct-signed mainnet swap as recorded', () => {
    const { bodyBytes, authInfoBytes, signatures } = TxRaw.decode(
      fromBase64(osmosisMainnetDirectSwapTx.txRawBase64)
    )

    const hash = getCosmosDAppTxHash({
      keysignPayload: create(KeysignPayloadSchema, {
        skipBroadcast: true,
        signData: {
          case: 'signDirect',
          value: create(SignDirectSchema, {
            bodyBytes: toBase64(bodyBytes),
            authInfoBytes: toBase64(authInfoBytes),
          }),
        },
      }),
      signedAminoJson: undefined,
      signatureBytes: signatures[0],
    })

    expect(hash).toBe(osmosisMainnetDirectSwapTx.txHash)
  })
})

describe('Osmosis amino messages outside the registry', () => {
  const unregisteredMsg = (type: string): AminoMsg => ({
    type,
    value: { sender: 'osmo1sav9eq38eyhj89f3xyxmn3fstrs8gnvqk0nt6e' },
  })

  it.each(unregisteredOsmosisAminoTypes)(
    'reports %s as missing from the amino register',
    type => {
      expect(() =>
        getCosmosKeplrBridgeTxHash(
          getAminoHashInput({ msgs: [unregisteredMsg(type)] })
        )
      ).toThrow(
        `Amino type identifier '${type}' does not exist in the Amino message type register`
      )
    }
  )

  it.each(unregisteredOsmosisAminoTypes)(
    'tracks no hash, rather than failing the dApp signature, for %s',
    type => {
      expect(
        getCosmosDAppTxHash(
          getAminoHashInput({ msgs: [unregisteredMsg(type)] })
        )
      ).toBe(unknownTxHash)
    }
  )

  it('tracks no hash for a registered swap bundled with an unregistered message', () => {
    expect(
      getCosmosDAppTxHash(
        getAminoHashInput({
          msgs: [...swapTx.msgs, unregisteredMsg('osmosis/lockup/lock-tokens')],
        })
      )
    ).toBe(unknownTxHash)
  })

  it('matches amino names case-sensitively', () => {
    const [swapMsg] = swapTx.msgs

    expect(
      getCosmosDAppTxHash(
        getAminoHashInput({
          msgs: [{ ...swapMsg, type: swapMsg.type.toUpperCase() }],
        })
      )
    ).toBe(unknownTxHash)
  })
})
