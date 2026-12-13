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
 * The hash to show and record for a broadcast tx. Gasless TON (W5) needs a
 * hash explorers resolve, and the signed body's hash isn't one. When this
 * device's request reached the relay, the hash of the external message the
 * relay reported is used as is: explorers and the status lookup resolve it,
 * and it's known without waiting on the indexer. Otherwise (another device's
 * request got there first, or the relay reported nothing) the trace id is
 * looked up from the signed body, with the body hash standing in until the
 * indexer has it. So devices of one session can show different hashes for
 * the same transaction, each one resolving. Everything else keeps its
 * compiled hash.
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
    return relayMessageHash
  }

  return (
    (await findTonGaslessTraceId({
      hash: tx.hash,
      walletAddress: shouldBePresent(walletAddress, 'walletAddress'),
    })) ?? tx.hash
  )
}
