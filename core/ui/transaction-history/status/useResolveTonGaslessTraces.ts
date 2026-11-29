import { useEffect, useRef } from 'react'

import { TransactionRecord } from '../core'
import { isTonGaslessTraceCandidate } from './getTonGaslessTraceRecordUpdate'
import { useSettleTonGaslessTrace } from './useSettleTonGaslessTrace'

/**
 * Asks the indexer, once per history open, about confirmed gasless TON sends
 * whose hash was never settled, and stores the trace id for any that still
 * carry the signed body's hash, so their explorer link resolves. Covers
 * whatever the status poller's check at confirmation could not settle, at any
 * age: a record leaves the candidates once settled, so each costs one settling
 * lookup in its lifetime.
 */
export const useResolveTonGaslessTraces = (records: TransactionRecord[]) => {
  const settleTonGaslessTrace = useSettleTonGaslessTrace()
  const checkedIdsRef = useRef(new Set<string>())

  useEffect(() => {
    const candidates = records.filter(
      record =>
        isTonGaslessTraceCandidate(record) &&
        !checkedIdsRef.current.has(record.id)
    )

    if (candidates.length === 0) return

    candidates.forEach(record => checkedIdsRef.current.add(record.id))
    candidates.forEach(record => void settleTonGaslessTrace(record))
  }, [records, settleTonGaslessTrace])
}
