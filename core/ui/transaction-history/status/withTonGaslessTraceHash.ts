import { Chain } from '@vultisig/core-chain/Chain'
import { getBlockExplorerUrl } from '@vultisig/core-chain/utils/getBlockExplorerUrl'

import { findTonGaslessTraceId } from '../../mpc/keysign/tx/findTonGaslessTraceId'
import { TransactionRecord } from '../core'

/**
 * The record with its hash swapped for the trace id, when it is a confirmed
 * gasless (W5) TON send that still carries the signed body's hash, which
 * explorers don't index. That happens when the indexer hadn't caught up by
 * the time keysign resolved the hash. By confirmation the transaction is
 * indexed, so one lookup settles it. Any other record, including a direct TON
 * send (whose message hash never matches a body), comes back unchanged.
 */
export const withTonGaslessTraceHash = async (
  record: TransactionRecord
): Promise<TransactionRecord> => {
  if (
    record.type !== 'send' ||
    record.chain !== Chain.Ton ||
    record.status !== 'confirmed'
  ) {
    return record
  }

  const traceId = await findTonGaslessTraceId({
    by: 'body_hash',
    hash: record.txHash,
    attempts: 1,
  })

  if (!traceId || traceId === record.txHash) {
    return record
  }

  return {
    ...record,
    txHash: traceId,
    explorerUrl: getBlockExplorerUrl({
      chain: Chain.Ton,
      entity: 'tx',
      value: traceId,
    }),
  }
}
