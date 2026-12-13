import { useGetStoredTransactionRecord } from '../../storage/transactionHistory'
import { TransactionRecord } from '../core'
import {
  getTonGaslessTraceRecordUpdate,
  isTonGaslessTraceCandidate,
} from './getTonGaslessTraceRecordUpdate'
import { useApplyTransactionRecordUpdate } from './useApplyTransactionRecordUpdate'

/**
 * Settles a confirmed gasless TON send's hash (see
 * `getTonGaslessTraceRecordUpdate`) and stores the result. The status poller
 * and the history sweep can both work on a just-confirmed record, and storage
 * replaces a record whole, so the stored record is read again once the
 * lookup is back: the write is skipped when another pass already settled it or
 * its hash changed, and otherwise lands on what is stored now, not on the
 * snapshot the lookup started from. Resolves to whether the record is still
 * unsettled, because the trace isn't built yet or the indexer couldn't be
 * reached, so a caller can try again later.
 */
export const useSettleTonGaslessTrace = () => {
  const applyRecordUpdate = useApplyTransactionRecordUpdate()
  const getStoredRecord = useGetStoredTransactionRecord()

  return async (record: TransactionRecord): Promise<boolean> => {
    const update = await getTonGaslessTraceRecordUpdate(record)
    if (!update) return true

    const stored = await getStoredRecord(record.id)
    if (
      !stored ||
      !isTonGaslessTraceCandidate(stored) ||
      stored.txHash !== record.txHash
    ) {
      return false
    }

    applyRecordUpdate({
      previous: stored,
      update: {
        ...stored,
        txHash: update.txHash,
        explorerUrl: update.explorerUrl,
        data: {
          ...stored.data,
          tonTraceCheckedAt: update.data.tonTraceCheckedAt,
        },
      },
    })

    return false
  }
}
