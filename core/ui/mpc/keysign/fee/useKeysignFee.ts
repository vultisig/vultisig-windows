import { useQuery } from '@tanstack/react-query'
import { getChainKind } from '@vultisig/core-chain/ChainKind'
import { getBlockchainSpecificValue } from '@vultisig/core-mpc/keysign/chainSpecific/KeysignChainSpecific'
import { getKeysignChain } from '@vultisig/core-mpc/keysign/utils/getKeysignChain'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'

import { useAssertWalletCore } from '../../../chain/providers/WalletCoreProvider'
import { qbtcFeeDenom } from '../../../qbtc/dapp/qbtcDirectConstants'
import { useCurrentVaultNullablePublicKey } from '../../../vault/state/currentVault'
import { getDappCosmosFeeAmounts } from './getDappCosmosFeeAmounts'
import { getKeysignFeeAmount } from './tronMemoFee'

// QBTC signs the pre-built AuthInfo verbatim. Its chain-specific gas can be
// an estimate, so prefer the native fee carried by the signed bytes.
const getQbtcSignDirectFee = ({ signData }: KeysignPayload) => {
  if (signData.case !== 'signDirect') return undefined

  const amounts = getDappCosmosFeeAmounts(signData)?.filter(
    ({ denom }) => denom.toLowerCase() === qbtcFeeDenom
  )
  if (!amounts?.length || amounts.some(({ amount }) => !/^\d+$/.test(amount))) {
    return undefined
  }

  return amounts.reduce((total, { amount }) => total + BigInt(amount), 0n)
}

export const useKeysignFee = (keysignPayload: KeysignPayload) => {
  const chain = getKeysignChain(keysignPayload)
  const publicKey = useCurrentVaultNullablePublicKey(chain)
  const walletCore = useAssertWalletCore()

  return useQuery({
    queryKey: ['keysignFee', keysignPayload, publicKey, walletCore],
    queryFn: () => {
      if (publicKey !== null) {
        return getKeysignFeeAmount({
          keysignPayload,
          walletCore,
          publicKey,
        })
      }

      if (getChainKind(chain) !== 'qbtc') {
        throw new Error('Missing WalletCore public key for fee estimation')
      }

      const cosmosSpecific = getBlockchainSpecificValue(
        keysignPayload.blockchainSpecific,
        'cosmosSpecific'
      )
      return getQbtcSignDirectFee(keysignPayload) ?? cosmosSpecific.gas
    },
  })
}
