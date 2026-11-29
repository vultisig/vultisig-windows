import { useEffect, useRef } from 'react'

import { TransactionRecord } from '../core'
import {
  getTonGaslessTraceRecordUpdate,
  isTonGaslessTraceCandidate,
} from './getTonGaslessTraceRecordUpdate'
import { useApplyTransactionRecordUpdate } from './useApplyTransactionRecordUpdate'

/**
 * Asks the indexer, once per history open, about confirmed gasless TON sends
 * whose hash was never checked, and stores the trace id for any that still
 * carry the signed body's hash, so their explorer link resolves. Covers
 * whatever the status poller's check at confirmation could not settle, at any
 * age: a record leaves the candidates once the indexer has answered for it, so
 * each costs one answered lookup in its lifetime.
 */
export const useResolveTonGaslessTraces = (records: TransactionRecord[]) => {
  const applyRecordUpdate = useApplyTransactionRecordUpdate()
  const checkedIdsRef = useRef(new Set<string>())

  useEffect(() => {
    const candidates = records.filter(
      record =>
        isTonGaslessTraceCandidate(record) &&
        !checkedIdsRef.current.has(record.id)
    )

    if (candidates.length === 0) return

    candidates.forEach(record => checkedIdsRef.current.add(record.id))

    candidates.forEach(async record => {
      const update = await getTonGaslessTraceRecordUpdate(record)
      if (update) {
        applyRecordUpdate({ previous: record, update })
      }
    })
  }, [records, applyRecordUpdate])
}
