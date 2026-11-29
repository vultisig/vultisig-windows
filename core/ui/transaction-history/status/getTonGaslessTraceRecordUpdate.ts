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
 * when there is nothing to store yet. A send that still carries the signed
 * body's hash, which explorers don't index, gets the trace id instead; keysign
 * stores the body hash when the indexer hadn't caught up in time. The record is
 * marked checked once settled, so it is never asked about again: swapped, or
 * matching no transaction as a body. No match is final for a confirmed send:
 * the status lookup only confirms a body hash after the indexer matched it, so
 * the stored hash is a message hash or a trace id, not a body hash. A match
 * whose trace the indexer hasn't built yet, a body carried by more
 * transactions than one lookup pages through, or a lookup that couldn't reach
 * it, leaves the record unchecked for a later pass to retry.
 */
export const getTonGaslessTraceRecordUpdate = async (
  record: TransactionRecord
): Promise<SendTransactionRecord | null> => {
  if (!isTonGaslessTraceCandidate(record)) {
    return null
  }

  const result = await attempt(() =>
    lookupTonGaslessTraceId({
      by: 'body_hash',
      hash: record.txHash,
      walletAddress: record.data.fromAddress,
    })
  )

  if ('error' in result) {
    return null
  }

  const checked: SendTransactionRecord = {
    ...record,
    data: { ...record.data, tonTraceCheckedAt: new Date().toISOString() },
  }

  const lookup = result.data

  if (lookup.status === 'untraced' || lookup.status === 'incomplete') {
    return null
  }

  if (lookup.status === 'notFound' || lookup.traceId === record.txHash) {
    return checked
  }

  return {
    ...checked,
    txHash: lookup.traceId,
    explorerUrl: getBlockExplorerUrl({
      chain: Chain.Ton,
      entity: 'tx',
      value: lookup.traceId,
    }),
  }
}
