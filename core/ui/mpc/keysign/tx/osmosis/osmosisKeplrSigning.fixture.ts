import { AminoSignResponse, serializeSignDoc, StdSignDoc } from '@cosmjs/amino'
import { fromBase64, toBase64, toHex } from '@cosmjs/encoding'
import { Int53 } from '@cosmjs/math'
import {
  encodePubkey,
  makeAuthInfoBytes,
  Registry,
} from '@cosmjs/proto-signing'
import {
  AminoTypes,
  createDefaultAminoConverters,
  defaultRegistryTypes,
} from '@cosmjs/stargate'
import { sha256 } from '@noble/hashes/sha2.js'
import { WalletCore } from '@trustwallet/wallet-core'
import { KeysignSignature } from '@vultisig/core-mpc/keysign/KeysignSignature'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'
import { SignMode } from 'cosmjs-types/cosmos/tx/signing/v1beta1/signing'
import { TxRaw } from 'cosmjs-types/cosmos/tx/v1beta1/tx'

import {
  osmosisAminoConverters,
  osmosisRegistryTypes,
} from './osmosisAminoMessages'

// Test-only helpers for the Keplr-bridge amino flow on Osmosis. They play the
// two parties around the wallet: the vault's signers (a plain key instead of
// an MPC ceremony) and the dApp (cosmjs with an Osmosis registry), so the
// wallet code between them runs unmodified.

/** Chain id the Osmosis amino sign docs in these tests commit to. */
export const osmosisChainId = 'osmosis-1'

/**
 * A fixed secp256k1 key standing in for the vault's MPC key. `sign` returns
 * signatures in the shape the MPC keysign action resolves with.
 */
export const createLocalCosmosSigner = (walletCore: WalletCore) => {
  const privateKey = shouldBePresent(
    walletCore.PrivateKey.createWithData(new Uint8Array(32).fill(7)),
    'local signer private key'
  )
  const publicKey = privateKey.getPublicKeySecp256k1(true)
  const address = walletCore.AnyAddress.createWithPublicKey(
    publicKey,
    walletCore.CoinType.osmosis
  ).description()

  const sign = (msgs: string[]): KeysignSignature[] =>
    msgs.map(hex => {
      const digest = walletCore.HexCoding.decode(hex)
      const signature = shouldBePresent(
        privateKey.sign(digest, walletCore.Curve.secp256k1),
        'local signer signature'
      )
      const derSignature = shouldBePresent(
        privateKey.signAsDER(digest),
        'local signer DER signature'
      )

      return {
        msg: toBase64(digest),
        r: toHex(signature.slice(0, 32)),
        s: toHex(signature.slice(32, 64)),
        recovery_id: toHex(signature.slice(64)),
        der_signature: toHex(derSignature),
      }
    })

  return {
    publicKey,
    hexPublicKey: toHex(publicKey.data()),
    address,
    sign,
  }
}

const dappRegistry = new Registry([
  ...defaultRegistryTypes,
  ...osmosisRegistryTypes,
])
const dappAminoTypes = new AminoTypes({
  ...createDefaultAminoConverters(),
  ...osmosisAminoConverters,
})

/**
 * Hash of the TxRaw a cosmjs dApp broadcasts from a `signAmino` response,
 * assembled the way `SigningStargateClient.signAmino` does: every field comes
 * from the response, none from the wallet's keysign payload.
 */
export const getDappBroadcastTxHash = ({
  signed,
  signature,
}: AminoSignResponse): string => {
  const bodyBytes = dappRegistry.encode({
    typeUrl: '/cosmos.tx.v1beta1.TxBody',
    value: {
      messages: signed.msgs.map(msg => dappAminoTypes.fromAmino(msg)),
      memo: signed.memo,
      timeoutHeight:
        signed.timeout_height === undefined
          ? undefined
          : BigInt(signed.timeout_height),
    },
  })

  const authInfoBytes = makeAuthInfoBytes(
    [
      {
        pubkey: encodePubkey(signature.pub_key),
        sequence: Int53.fromString(signed.sequence).toNumber(),
      },
    ],
    signed.fee.amount,
    Int53.fromString(signed.fee.gas).toNumber(),
    signed.fee.granter,
    signed.fee.payer,
    SignMode.SIGN_MODE_LEGACY_AMINO_JSON
  )

  const txRaw = TxRaw.encode(
    TxRaw.fromPartial({
      bodyBytes,
      authInfoBytes,
      signatures: [fromBase64(signature.signature)],
    })
  ).finish()

  return toHex(sha256(txRaw)).toUpperCase()
}

type IsAminoSignatureValidInput = AminoSignResponse & {
  walletCore: WalletCore
}

/**
 * Whether the signature is valid over the canonical amino JSON of `signed`,
 * which is what an Osmosis node verifies for SIGN_MODE_LEGACY_AMINO_JSON.
 */
export const isAminoSignatureValid = ({
  walletCore,
  signed,
  signature,
}: IsAminoSignatureValidInput): boolean => {
  const publicKey = shouldBePresent(
    walletCore.PublicKey.createWithData(
      fromBase64(signature.pub_key.value),
      walletCore.PublicKeyType.secp256k1
    ),
    'amino signature public key'
  )

  return publicKey.verify(
    fromBase64(signature.signature),
    sha256(serializeSignDoc(signed))
  )
}

type WalletCoreAminoJson = {
  tx: {
    msg: StdSignDoc['msgs']
    fee: StdSignDoc['fee']
    memo: string
    signatures: AminoSignResponse['signature'][]
  }
}

type ToAminoSignResponseInput = {
  signDoc: StdSignDoc
  walletCoreJson: string
}

/**
 * The `signAmino` response the extension's Keplr provider builds from
 * WalletCore's amino JSON output: the signed messages, fee and memo are
 * WalletCore's, the rest of the sign doc is the dApp's.
 */
export const toAminoSignResponse = ({
  signDoc,
  walletCoreJson,
}: ToAminoSignResponseInput): AminoSignResponse => {
  const { tx }: WalletCoreAminoJson = JSON.parse(walletCoreJson)
  const [signature] = tx.signatures

  return {
    signed: { ...signDoc, msgs: tx.msg, fee: tx.fee, memo: tx.memo },
    signature,
  }
}
