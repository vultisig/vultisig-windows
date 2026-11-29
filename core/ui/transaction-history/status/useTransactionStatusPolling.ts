import { useCurrentVaultAddresses } from '@core/ui/vault/state/currentVaultCoins'
import { useQuery } from '@tanstack/react-query'
import { getTxStatus } from '@vultisig/core-chain/tx/status'
import { useRef } from 'react'

import { TransactionRecord } from '../core'
import {
  getCowSwapOrderApiBase,
  getCowSwapOrderRecordUpdate,
} from './getCowSwapOrderRecordUpdate'
import { getRecordLastValidBlockHeight } from './getRecordLastValidBlockHeight'
import { getRecordSenderAddress } from './getRecordSenderAddress'
import { getRecordTxChain } from './getRecordTxChain'
import {
  getArrivalTrackedSwap,
  getSwapArrivalRecordUpdate,
} from './getSwapArrivalRecordUpdate'
import { getTonGaslessTraceRecordUpdate } from './getTonGaslessTraceRecordUpdate'
import { getTxStatusRecordUpdate } from './getTxStatusRecordUpdate'
import { isChainPollable } from './pendingRecord'
import { getStatusPollingInterval } from './staleTransaction'
import {
  isUnaskedEvmSwapFailure,
  readSwapFailureReason,
  withSwapFailureReason,
} from './swapFailureReasonUpdate'
import { useApplyTransactionRecordUpdate } from './useApplyTransactionRecordUpdate'

/**
 * Polls chain status for a single pending transaction and updates its record
 * when finalized.
 *
 * A swap the chain has just failed is asked why here rather than later, because
 * the answer has a shelf life: reading a revert means replaying the transaction
 * against the block it was mined in, and several of the chains we talk to keep
 * only the last 128 blocks — minutes, not days. This runs seconds after the
 * failure, and folds the reason into the same write the verdict already makes.
 */
export const useTransactionStatusPolling = (record: TransactionRecord) => {
  const applyRecordUpdate = useApplyTransactionRecordUpdate()
  const vaultAddresses = useCurrentVaultAddresses()
  const isPending = isChainPollable(record)
  const recordRef = useRef(record)
  recordRef.current = record

  useQuery({
    queryKey: ['transactionStatusPolling', record.id, record.txHash],
    queryFn: async () => {
      const current = recordRef.current
      const senderAccountId = getRecordSenderAddress({
        record: current,
        vaultAddresses,
      })

      // CowSwap orders settle off-chain. Poll the orderbook by UID instead of
      // a chain hash: an order can rest up to its 15-min validity window, and
      // only the orderbook's authoritative `expired`/`cancelled` status fails
      // it.
      const cowSwapOrder = getCowSwapOrderApiBase(current)
      if (cowSwapOrder) {
        const { status, record: updatedRecord } =
          await getCowSwapOrderRecordUpdate({
            record: cowSwapOrder.record,
            apiBase: cowSwapOrder.apiBase,
          })
        if (updatedRecord) {
          applyRecordUpdate({ previous: current, update: updatedRecord })
        }
        return { status }
      }

      // A native swap's source transaction is a deposit, not the swap: the
      // provider is asked whether it paid out or refunded once that deposit
      // confirms, and the record settles on the provider's word.
      const arrivalTrackedSwap = getArrivalTrackedSwap(current)
      if (arrivalTrackedSwap) {
        const { status, record: updatedRecord } =
          await getSwapArrivalRecordUpdate({
            ...arrivalTrackedSwap,
            senderAccountId,
          })
        if (updatedRecord) {
          applyRecordUpdate({ previous: current, update: updatedRecord })
        }
        return { status }
      }

      const result = await getTxStatus({
        chain: getRecordTxChain(current),
        hash: current.txHash,
        lastValidBlockHeight: getRecordLastValidBlockHeight(current),
        senderAccountId,
      })

      const update = getTxStatusRecordUpdate({ record: current, result })
      if (update) {
        applyRecordUpdate({
          previous: current,
          update: isUnaskedEvmSwapFailure(update)
            ? withSwapFailureReason({
                record: update,
                reason: await readSwapFailureReason(update),
              })
            : update,
        })

        // Confirmation is stored first, so a slow indexer never holds it up.
        const traceUpdate = await getTonGaslessTraceRecordUpdate(update)
        if (traceUpdate) {
          applyRecordUpdate({ previous: update, update: traceUpdate })
        }
      }

      return result
    },
    enabled: isPending,
    refetchInterval: query => {
      const status = query.state.data?.status
      if (status === 'success' || status === 'error' || status === 'expired')
        return false
      return getStatusPollingInterval(recordRef.current)
    },
  })
}
