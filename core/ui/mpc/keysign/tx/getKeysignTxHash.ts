import { Chain } from '@vultisig/core-chain/Chain'
import { isTonGaslessRequest } from '@vultisig/core-chain/chains/ton/gasless/request'
import { Tx } from '@vultisig/core-chain/tx'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'

import { findTonGaslessTraceId } from './findTonGaslessTraceId'
import { getTonRelayMessageHash } from './getTonRelayMessageHash'

type GetKeysignTxHashInput = {
  chain: Chain
  tx: Tx
  broadcastTxHash?: string
  /** The signing wallet; a gasless TON body lookup only matches its transaction. */
  walletAddress?: string
}

const isTonGaslessTx = ({
  chain,
  tx: { data },
}: Pick<GetKeysignTxHashInput, 'chain' | 'tx'>) =>
  chain === Chain.Ton &&
  'encoded' in data &&
  typeof data.encoded === 'string' &&
  isTonGaslessRequest(data.encoded)

/**
 * The hash to show and record for a broadcast tx. Gasless TON (W5) gets the
 * trace id of the relayed transaction, the same on every device of the
 * session: found from the relay's external message when this device's request
 * reached the relay, or from the signed body otherwise (another device's
 * request got there first, or the relay reported nothing). Until the indexer
 * has it, that message hash or the body hash stands in. Everything else keeps
 * its compiled hash.
 */
export const getKeysignTxHash = async ({
  chain,
  tx,
  broadcastTxHash,
  walletAddress,
}: GetKeysignTxHashInput): Promise<string> => {
  if (!isTonGaslessTx({ chain, tx })) {
    return tx.hash
  }

  const relayMessageHash =
    broadcastTxHash && broadcastTxHash !== tx.hash
      ? getTonRelayMessageHash(broadcastTxHash)
      : undefined

  if (relayMessageHash) {
    return (
      (await findTonGaslessTraceId({
        by: 'msg_hash',
        hash: relayMessageHash,
      })) ?? relayMessageHash
    )
  }

  return (
    (await findTonGaslessTraceId({
      by: 'body_hash',
      hash: tx.hash,
      walletAddress: shouldBePresent(walletAddress, 'walletAddress'),
    })) ?? tx.hash
  )
}
