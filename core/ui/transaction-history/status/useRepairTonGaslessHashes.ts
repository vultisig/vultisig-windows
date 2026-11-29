import { useEffect, useRef } from 'react'

import { TransactionRecord } from '../core'
import { useApplyTransactionRecordUpdate } from './useApplyTransactionRecordUpdate'
import {
  mayCarryTonGaslessBodyHash,
  withTonGaslessTraceHash,
} from './withTonGaslessTraceHash'

const repairWindowMs = 7 * 24 * 60 * 60 * 1000

const isRepairCandidate = (record: TransactionRecord): boolean =>
  mayCarryTonGaslessBodyHash(record) &&
  Date.now() - new Date(record.timestamp).getTime() < repairWindowMs

/**
 * Asks the indexer once, per history open, for the trace of recent gasless TON
 * sends that confirmed while still carrying the signed body's hash, and
 * stores the trace id so their explorer link resolves. Covers what the status
 * poller's lookup at confirmation missed; the window bounds how many records
 * each open re-checks.
 */
export const useRepairTonGaslessHashes = (records: TransactionRecord[]) => {
  const applyRecordUpdate = useApplyTransactionRecordUpdate()
  const checkedIdsRef = useRef(new Set<string>())

  useEffect(() => {
    const candidates = records.filter(
      record =>
        isRepairCandidate(record) && !checkedIdsRef.current.has(record.id)
    )

    if (candidates.length === 0) return

    candidates.forEach(record => checkedIdsRef.current.add(record.id))

    candidates.forEach(async record => {
      const update = await withTonGaslessTraceHash(record)
      if (update !== record) {
        applyRecordUpdate({ previous: record, update })
      }
    })
  }, [records, applyRecordUpdate])
}
