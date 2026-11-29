import { Chain } from '@vultisig/core-chain/Chain'
import { getBlockExplorerUrl } from '@vultisig/core-chain/utils/getBlockExplorerUrl'
import { attempt } from '@vultisig/lib-utils/attempt'

import { lookupTonGaslessTraceId } from '../../mpc/keysign/tx/findTonGaslessTraceId'
import { SendTransactionRecord, TransactionRecord } from '../core'

/**
 * Whether a record may still carry a gasless (W5) send's signed body hash and
 * has not been checked yet: a confirmed TON jetton send, the only kind the
 * relay carries, that the indexer has never answered for.
 */
export const isTonGaslessTraceCandidate = (
  record: TransactionRecord
): record is SendTransactionRecord =>
  record.type === 'send' &&
  record.chain === Chain.Ton &&
  record.status === 'confirmed' &&
  record.data.tokenId !== undefined &&
  record.data.tonTraceCheckedAt === undefined

/**
 * The update that settles a confirmed gasless (W5) TON send's hash, or null
 * when there is nothing to do yet. A send that still carries the signed body's
 * hash, which explorers don't index, gets the trace id instead; keysign stores
 * the body hash when the indexer hadn't caught up in time. Either way the
 * record is marked checked, so it is never asked about again: once a
 * transaction confirmed, the indexer holds it, and finding nothing for its hash
 * as a body means it isn't one (a direct send's message hash, or a trace id
 * already). Only a lookup that couldn't reach the indexer leaves the record
 * unchecked, for a later pass to retry.
 */
export const getTonGaslessTraceRecordUpdate = async (
  record: TransactionRecord
): Promise<SendTransactionRecord | null> => {
  if (!isTonGaslessTraceCandidate(record)) {
    return null
  }

  const result = await attempt(() =>
    lookupTonGaslessTraceId({ by: 'body_hash', hash: record.txHash })
  )

  if ('error' in result) {
    return null
  }

  const checked: SendTransactionRecord = {
    ...record,
    data: { ...record.data, tonTraceCheckedAt: new Date().toISOString() },
  }
  const traceId = result.data

  if (!traceId || traceId === record.txHash) {
    return checked
  }

  return {
    ...checked,
    txHash: traceId,
    explorerUrl: getBlockExplorerUrl({
      chain: Chain.Ton,
      entity: 'tx',
      value: traceId,
    }),
  }
}
