import { Chain } from '@vultisig/core-chain/Chain'
import { getBlockExplorerUrl } from '@vultisig/core-chain/utils/getBlockExplorerUrl'

import { findTonGaslessTraceId } from '../../mpc/keysign/tx/findTonGaslessTraceId'
import { SendTransactionRecord, TransactionRecord } from '../core'

/**
 * Whether a record may still carry a gasless (W5) send's signed body hash: a
 * confirmed TON jetton send, the only kind the relay carries.
 */
export const mayCarryTonGaslessBodyHash = (
  record: TransactionRecord
): record is SendTransactionRecord =>
  record.type === 'send' &&
  record.chain === Chain.Ton &&
  record.status === 'confirmed' &&
  record.data.tokenId !== undefined

/**
 * The record with its hash swapped for the trace id, when it is a confirmed
 * gasless (W5) TON send that still carries the signed body's hash, which
 * explorers don't index. That happens when the indexer hadn't caught up by
 * the time keysign resolved the hash. One lookup, no retries: callers try
 * again later, so confirmation never waits on it. Any other record, including
 * a direct TON send (whose message hash never matches a body), comes back
 * unchanged.
 */
export const withTonGaslessTraceHash = async (
  record: TransactionRecord
): Promise<TransactionRecord> => {
  if (!mayCarryTonGaslessBodyHash(record)) {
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
