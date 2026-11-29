import { Address } from '@ton/core'
import { rootApiUrl } from '@vultisig/core-config'
import { attempt } from '@vultisig/lib-utils/attempt'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { sleep } from '@vultisig/lib-utils/sleep'

type TonTransactionsByMessageResponse = {
  transactions?: { account: string; trace_id?: string | null }[]
}

/**
 * A relay external message hash is unique to that message. A body hash is
 * not: anyone can send any account a message carrying the same body, so a
 * body lookup only counts the transaction on the wallet that signed it.
 */
type TonGaslessTraceLookupInput =
  | { by: 'msg_hash'; hash: string }
  | { by: 'body_hash'; hash: string; walletAddress: string }

/**
 * What the indexer said about a hash: the trace of the transaction it matched,
 * that it matched none, or that it matched one whose trace it hasn't built
 * yet (it assembles traces after indexing transactions).
 */
type TonGaslessTraceLookup =
  | { status: 'found'; traceId: string }
  | { status: 'notFound' }
  | { status: 'untraced' }

const maxAttempts = 5
const retryDelayMs = 1000
// Room for messages that copy the body to other accounts. Past it, the
// wallet's own transaction may not be listed, which reads as no match.
const bodyHashLookupLimit = 10

/**
 * Asks the indexer once for the trace of a relayed (gasless) TON transaction,
 * as hex, from the hash of its signed request body or of the relay's external
 * message. The trace id is the hash of the trace's root transaction (the relay
 * wallet's), which explorers resolve and the TON status lookup follows. A
 * body hash only matches a transaction on the signing wallet.
 * Throws when the indexer could not be asked.
 */
export const lookupTonGaslessTraceId = async (
  input: TonGaslessTraceLookupInput
): Promise<TonGaslessTraceLookup> => {
  const params = new URLSearchParams({
    [input.by]: input.hash,
    direction: 'in',
    limit: input.by === 'body_hash' ? String(bodyHashLookupLimit) : '1',
  })

  const { transactions = [] } =
    await queryUrl<TonTransactionsByMessageResponse>(
      `${rootApiUrl}/ton/v3/transactionsByMessage?${params}`
    )

  const transaction =
    input.by === 'body_hash'
      ? transactions.find(({ account }) =>
          Address.parse(account).equals(Address.parse(input.walletAddress))
        )
      : transactions[0]

  if (!transaction) {
    return { status: 'notFound' }
  }

  const traceId = transaction.trace_id

  return traceId
    ? {
        status: 'found',
        traceId: Buffer.from(traceId, 'base64').toString('hex'),
      }
    : { status: 'untraced' }
}

/**
 * {@link lookupTonGaslessTraceId}, polled briefly, since the indexer can lag
 * the relay. Resolves to undefined when no trace turns up in that window;
 * never throws, a failed lookup counting as nothing found.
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

    const { data } = await attempt(() => lookupTonGaslessTraceId(input))

    if (data?.status === 'found') {
      return data.traceId
    }
  }

  return undefined
}
