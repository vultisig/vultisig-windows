import { fromBase64 } from '@cosmjs/encoding'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { attempt } from '@vultisig/lib-utils/attempt'
import { AuthInfo } from 'cosmjs-types/cosmos/tx/v1beta1/tx'

type DappCosmosFeeAmount = { denom: string; amount: string }

/**
 * Extracts dApp-signed Cosmos fee amounts from Amino or Direct sign data.
 */
export const getDappCosmosFeeAmounts = (
  signData: KeysignPayload['signData']
): readonly DappCosmosFeeAmount[] | undefined => {
  if (signData.case === 'signAmino') {
    return signData.value.fee?.amount
  }
  if (signData.case === 'signDirect') {
    const result = attempt(() =>
      AuthInfo.decode(fromBase64(signData.value.authInfoBytes))
    )
    if ('error' in result) return undefined
    return result.data.fee?.amount
  }
  return undefined
}
