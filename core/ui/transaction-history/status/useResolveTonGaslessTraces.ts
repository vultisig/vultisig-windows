import { sleep } from '@vultisig/lib-utils/sleep'
import { useEffect, useRef } from 'react'

import { TransactionRecord } from '../core'
import { isTonGaslessTraceCandidate } from './getTonGaslessTraceRecordUpdate'
import { useSettleTonGaslessTrace } from './useSettleTonGaslessTrace'

const maxAttempts = 4
const retryDelayMs = 15_000

/**
 * Asks the indexer, once per history open, about confirmed gasless TON sends
 * whose hash was never settled, and stores the trace id for any that still
 * carry the signed body's hash, so their explorer link resolves. Covers
 * whatever the status poller's check at confirmation could not settle, at any
 * age: a record leaves the candidates once settled, so each costs one settling
 * lookup in its lifetime. A record left unsettled, because its trace isn't
 * built yet or the indexer couldn't be reached, is asked about again a few
 * times while the page stays open, and on any later open after that.
 */
export const useResolveTonGaslessTraces = (records: TransactionRecord[]) => {
  const settleTonGaslessTrace = useSettleTonGaslessTrace()
  const checkedIdsRef = useRef(new Set<string>())
  const isMountedRef = useRef(true)

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
    }
  }, [])

  useEffect(() => {
    const candidates = records.filter(
      record =>
        isTonGaslessTraceCandidate(record) &&
        !checkedIdsRef.current.has(record.id)
    )

    if (candidates.length === 0) return

    const settleWithRetries = async (record: TransactionRecord) => {
      for (let attempt = 0; attempt < maxAttempts; attempt++) {
        if (attempt > 0) {
          await sleep(retryDelayMs)
        }

        if (!isMountedRef.current) return

        const isUnsettled = await settleTonGaslessTrace(record)
        if (!isUnsettled) return
      }
    }

    candidates.forEach(record => checkedIdsRef.current.add(record.id))
    candidates.forEach(record => void settleWithRetries(record))
  }, [records, settleTonGaslessTrace])
}
