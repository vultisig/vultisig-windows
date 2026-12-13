import { Address, Cell } from '@ton/core'
import { Chain } from '@vultisig/core-chain/Chain'
import { tonPayloadToBase64 } from '@vultisig/core-chain/chains/ton/messageBody/decode'
import { isFeeCoin } from '@vultisig/core-chain/coin/utils/isFeeCoin'
import { tonAmountToBytes } from '@vultisig/core-mpc/keysign/signingInputs/resolvers/ton/native'
import { getKeysignCoin } from '@vultisig/core-mpc/keysign/utils/getKeysignCoin'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { SignTon } from '@vultisig/core-mpc/types/vultisig/keysign/v1/wasm_execute_contract_payload_pb'
import { attempt } from '@vultisig/lib-utils/attempt'

type TonKeysignReview =
  | { unreadable: true }
  | { signTon: SignTon; fromAddress: string }

/** Only review a message list when it is the source the TON signer uses. */
export const getTonKeysignReview = (
  value: KeysignPayload
): TonKeysignReview | undefined => {
  if (value.signData.case !== 'signTon') return undefined

  const signTon = value.signData.value
  const result = attempt(() => {
    const coin = getKeysignCoin(value)
    // Empty lists and non-native coins take the signer's scalar fallback path.
    // Showing their messages would review different data from what gets signed.
    if (
      coin.chain !== Chain.Ton ||
      !isFeeCoin(coin) ||
      value.blockchainSpecific.case !== 'tonSpecific' ||
      value.blockchainSpecific.value.gasless ||
      signTon.tonMessages.length === 0
    ) {
      throw new Error('TON message review is unavailable')
    }

    Address.parse(coin.address)
    for (const message of signTon.tonMessages) {
      Address.parse(message.to)
      tonAmountToBytes(message.amount)
      for (const data of [message.payload, message.stateInit]) {
        const boc = tonPayloadToBase64(data)
        if (boc) Cell.fromBase64(boc)
      }
    }

    return { signTon, fromAddress: coin.address }
  })

  return 'error' in result ? { unreadable: true } : result.data
}
