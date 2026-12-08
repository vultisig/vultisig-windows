import { attempt, withFallback } from '@vultisig/lib-utils/attempt'
import { chainPromises } from '@vultisig/lib-utils/promise/chainPromises'
import { sleep } from '@vultisig/lib-utils/sleep'
import { useEffect, useRef } from 'react'

import { TransactionRecord } from '../core'
import { isTonGaslessTraceCandidate } from './getTonGaslessTraceRecordUpdate'
import { useSettleTonGaslessTrace } from './useSettleTonGaslessTrace'

const maxRounds = 4
const retryDelayMs = 15_000

/**
 * Asks the indexer, once per history open, about confirmed gasless TON sends
 * whose hash was never settled, and stores the trace id for any that still
 * carry the signed body's hash, so their explorer link resolves. Covers
 * whatever the status poller's check at confirmation could not settle, at any
 * age: a record leaves the candidates once settled, so each costs one settling
 * lookup in its lifetime. A record left unsettled, because its trace isn't
 * built yet or the indexer couldn't be reached, is asked about again in a few
 * later rounds while the page stays open, and on any later open after that.
 *
 * Lookups run one at a time. Every TON jetton send saved before this check
 * existed is a candidate once, so a vault with a long TON history should not
 * open its way into a burst of parallel calls, nor retry them all at once.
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

    candidates.forEach(record => checkedIdsRef.current.add(record.id))

    const settleInRounds = async () => {
      let unsettled = candidates

      for (let round = 0; round < maxRounds && unsettled.length > 0; round++) {
        if (round > 0) {
          await sleep(retryDelayMs)
        }

        // A record that fails to settle stays for the next round rather than
        // stopping the queue for the ones after it.
        const isUnsettled = await chainPromises(
          unsettled.map(
            record => async () =>
              isMountedRef.current &&
              withFallback(
                attempt(() => settleTonGaslessTrace(record)),
                true
              )
          )
        )

        unsettled = unsettled.filter((_, index) => isUnsettled[index])
      }
    }

    void settleInRounds()
  }, [records, settleTonGaslessTrace])
}
