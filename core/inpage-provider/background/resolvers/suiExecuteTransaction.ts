import { BackgroundResolver } from '@core/inpage-provider/background/resolver'
import { throwIfBroadcastRejected } from '@core/ui/mpc/keysign/throwIfBroadcastRejected'
import { TW } from '@trustwallet/wallet-core'
import { OtherChain } from '@vultisig/core-chain/Chain'
import { BroadcastProviderDetails } from '@vultisig/core-chain/tx/broadcast'
import { broadcastSuiTx } from '@vultisig/core-chain/tx/broadcast/resolvers/sui'
import { getTxHash } from '@vultisig/core-chain/tx/hash'

const getEffectsBcs = (
  details: BroadcastProviderDetails | undefined
): Uint8Array | undefined => {
  const provider = details?.provider
  if (typeof provider !== 'object' || provider === null) return
  if (!('Transaction' in provider)) return

  const { Transaction } = provider
  if (typeof Transaction !== 'object' || Transaction === null) return
  if (!('effects' in Transaction)) return

  const { effects } = Transaction
  if (typeof effects !== 'object' || effects === null) return
  if (!('bcs' in effects) || !(effects.bcs instanceof Uint8Array)) return

  return effects.bcs
}

/**
 * Broadcasts a signed Sui PTB for the `sui:signAndExecuteTransaction*`
 * features and returns its digest plus the base64 effects BCS (`''` when the
 * execute response is unavailable). Runs in the extension service worker so
 * the SDK's Sui client isn't blocked by the dApp page's Content Security
 * Policy.
 *
 * A chain rejection, including an on-chain abort, rejects with the chain's
 * reason. A transport failure still resolves with the digest, since the tx may
 * have landed and the dApp tracks inclusion by it.
 */
export const suiExecuteTransaction: BackgroundResolver<
  'suiExecuteTransaction'
> = async ({ input: { transactionBytes, signature } }) => {
  const chain = OtherChain.Sui
  const tx = TW.Sui.Proto.SigningOutput.create({
    unsignedTx: transactionBytes,
    signature,
  })

  const result = await broadcastSuiTx({ chain, tx })
  throwIfBroadcastRejected(result)

  const txHash = result.status === 'accepted' ? result.txHash : undefined
  const effectsBcs = getEffectsBcs(result.details)

  return {
    digest: txHash ?? (await getTxHash({ chain, tx })),
    effects: effectsBcs ? Buffer.from(effectsBcs).toString('base64') : '',
  }
}
