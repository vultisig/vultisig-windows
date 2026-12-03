import { Address } from '@ton/core'
import { rootApiUrl } from '@vultisig/core-config'
import { attempt } from '@vultisig/lib-utils/attempt'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { sleep } from '@vultisig/lib-utils/sleep'

type TonIndexedTransaction = { account: string; trace_id?: string | null }

type TonTransactionsByMessageResponse = {
  transactions?: TonIndexedTransaction[]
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
 * that it matched none, that it matched one whose trace it hasn't built yet
 * (it assembles traces after indexing transactions), or, for a body hash
 * carried by more transactions than one lookup pages through, that the
 * signing wallet's transaction wasn't among those listed. Only `notFound`
 * rules a match out.
 */
type TonGaslessTraceLookup =
  | { status: 'found'; traceId: string }
  | { status: 'notFound' }
  | { status: 'untraced' }
  | { status: 'incomplete' }

const maxAttempts = 5
const retryDelayMs = 1000
// A body hash can be carried by copies on other accounts, so its matches are
// paged through until the signing wallet's transaction or the end turns up.
const bodyHashPageSize = 100
const maxBodyHashPages = 5

type FetchTransactionsPageInput = {
  input: TonGaslessTraceLookupInput
  limit: number
  offset: number
}

const fetchTransactionsPage = async ({
  input,
  limit,
  offset,
}: FetchTransactionsPageInput) => {
  const params = new URLSearchParams({
    [input.by]: input.hash,
    direction: 'in',
    limit: String(limit),
    offset: String(offset),
  })

  const { transactions = [] } =
    await queryUrl<TonTransactionsByMessageResponse>(
      `${rootApiUrl}/ton/v3/transactionsByMessage?${params}`
    )

  return transactions
}

type BodyHashMatch =
  | { status: 'matched'; transaction: TonIndexedTransaction }
  | { status: 'notFound' }
  | { status: 'incomplete' }

const findWalletTransaction = async (
  input: Extract<TonGaslessTraceLookupInput, { by: 'body_hash' }>
): Promise<BodyHashMatch> => {
  const wallet = Address.parse(input.walletAddress)

  for (let page = 0; page < maxBodyHashPages; page++) {
    const transactions = await fetchTransactionsPage({
      input,
      limit: bodyHashPageSize,
      offset: page * bodyHashPageSize,
    })

    const transaction = transactions.find(({ account }) =>
      Address.parse(account).equals(wallet)
    )

    if (transaction) {
      return { status: 'matched', transaction }
    }

    if (transactions.length < bodyHashPageSize) {
      return { status: 'notFound' }
    }
  }

  return { status: 'incomplete' }
}

const findTransaction = async (
  input: TonGaslessTraceLookupInput
): Promise<BodyHashMatch> => {
  if (input.by === 'body_hash') {
    return findWalletTransaction(input)
  }

  const [transaction] = await fetchTransactionsPage({
    input,
    limit: 1,
    offset: 0,
  })

  return transaction
    ? { status: 'matched', transaction }
    : { status: 'notFound' }
}

/**
 * Asks the indexer for the trace of a relayed (gasless) TON transaction, as
 * hex, from the hash of its signed request body or of the relay's external
 * message. The trace id is the hash of the trace's root transaction (the relay
 * wallet's), which explorers resolve and the TON status lookup follows. A
 * body hash only matches a transaction on the signing wallet; its matches are
 * paged through, a bounded number of requests.
 * Throws when the indexer could not be asked.
 */
export const lookupTonGaslessTraceId = async (
  input: TonGaslessTraceLookupInput
): Promise<TonGaslessTraceLookup> => {
  const match = await findTransaction(input)

  if (match.status !== 'matched') {
    return match
  }

  const traceId = match.transaction.trace_id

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
