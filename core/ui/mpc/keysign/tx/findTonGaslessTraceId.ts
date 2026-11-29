import { rootApiUrl } from '@vultisig/core-config'
import { attempt } from '@vultisig/lib-utils/attempt'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { sleep } from '@vultisig/lib-utils/sleep'

type TonTransactionsByMessageResponse = {
  transactions?: { trace_id?: string | null }[]
}

type FindTonGaslessTraceIdInput = {
  by: 'body_hash' | 'msg_hash'
  hash: string
  /** Lookups before giving up, a second apart; 5 unless set. */
  attempts?: number
}

const defaultAttempts = 5
const retryDelayMs = 1000

/**
 * Finds the trace of a relayed (gasless) TON transaction, as hex, from the
 * hash of its signed request body or of the relay's external message. The
 * trace id is the hash of the trace's root transaction (the relay wallet's),
 * which explorers resolve and the TON status lookup follows. Polls briefly, since the indexer can lag the relay;
 * resolves to undefined when nothing is indexed in that window. Never throws:
 * a failed lookup counts as nothing indexed.
 *
 * Stand-in until vultisig/vultisig-sdk#2650 returns the resolved hash from
 * the SDK's status lookup.
 */
export const findTonGaslessTraceId = async ({
  by,
  hash,
  attempts = defaultAttempts,
}: FindTonGaslessTraceIdInput): Promise<string | undefined> => {
  const params = new URLSearchParams({
    [by]: hash,
    direction: 'in',
    limit: '1',
  })
  const url = `${rootApiUrl}/ton/v3/transactionsByMessage?${params}`

  for (let index = 0; index < attempts; index++) {
    if (index > 0) {
      await sleep(retryDelayMs)
    }

    const result = await attempt(() =>
      queryUrl<TonTransactionsByMessageResponse>(url)
    )

    const traceId =
      'data' in result ? result.data?.transactions?.[0]?.trace_id : undefined

    if (traceId) {
      return Buffer.from(traceId, 'base64').toString('hex')
    }
  }

  return undefined
}
