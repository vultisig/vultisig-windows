import { rootApiUrl } from '@vultisig/core-config'
import { attempt } from '@vultisig/lib-utils/attempt'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { sleep } from '@vultisig/lib-utils/sleep'

type TonTransactionsByMessageResponse = {
  transactions?: { trace_id?: string | null }[]
}

type TonGaslessTraceLookupInput = {
  by: 'body_hash' | 'msg_hash'
  hash: string
}

const maxAttempts = 5
const retryDelayMs = 1000

/**
 * Asks the indexer once for the trace of a relayed (gasless) TON transaction,
 * as hex, from the hash of its signed request body or of the relay's external
 * message. The trace id is the hash of the trace's root transaction (the relay
 * wallet's), which explorers resolve and the TON status lookup follows.
 * Resolves to null when the indexer answered and holds no such transaction;
 * throws when it could not be asked.
 */
export const lookupTonGaslessTraceId = async ({
  by,
  hash,
}: TonGaslessTraceLookupInput): Promise<string | null> => {
  const params = new URLSearchParams({
    [by]: hash,
    direction: 'in',
    limit: '1',
  })

  const response = await queryUrl<TonTransactionsByMessageResponse>(
    `${rootApiUrl}/ton/v3/transactionsByMessage?${params}`
  )
  const traceId = response.transactions?.[0]?.trace_id

  return traceId ? Buffer.from(traceId, 'base64').toString('hex') : null
}

/**
 * {@link lookupTonGaslessTraceId}, polled briefly, since the indexer can lag
 * the relay. Resolves to undefined when nothing is indexed in that window;
 * never throws, a failed lookup counting as nothing indexed.
 *
 * Stand-in until vultisig/vultisig-sdk#2650 returns the resolved hash from
 * the SDK's status lookup.
 */
export const findTonGaslessTraceId = async (
  input: TonGaslessTraceLookupInput
): Promise<string | undefined> => {
  for (let index = 0; index < maxAttempts; index++) {
    if (index > 0) {
      await sleep(retryDelayMs)
    }

    const result = await attempt(() => lookupTonGaslessTraceId(input))

    if ('data' in result && result.data) {
      return result.data
    }
  }

  return undefined
}
