import { Address } from '@ton/core'
import { tonV5R1InternalSignedOpcode } from '@vultisig/core-chain/chains/ton/gasless/request'
import { rootApiUrl } from '@vultisig/core-config'
import { attempt } from '@vultisig/lib-utils/attempt'
import { queryUrl } from '@vultisig/lib-utils/query/queryUrl'
import { sleep } from '@vultisig/lib-utils/sleep'

type TonIndexedTransaction = {
  account: string
  trace_id?: string | null
  in_msg?: { opcode?: string | null } | null
}

type TonTransactionsByMessageResponse = {
  transactions?: TonIndexedTransaction[]
}

/**
 * The signed request body's hash and the wallet that signed it. A body hash
 * isn't unique: anyone can send any account a message carrying the same body,
 * so only the relayed request on the signing wallet counts (see
 * `isRelayedRequestOn`). `timeoutMs` bounds each request to the indexer;
 * without it the request default applies.
 */
type TonGaslessTraceLookupInput = {
  hash: string
  walletAddress: string
  timeoutMs?: number
}

/**
 * What the indexer said about a body hash: the trace of the wallet's
 * transaction it matched, that it matched none, that it matched one whose
 * trace it hasn't built yet (it assembles traces after indexing transactions),
 * or, for a body carried by more transactions than one lookup pages through,
 * that the signing wallet's transaction wasn't among those listed. Only
 * `notFound` rules a match out.
 */
type TonGaslessTraceLookup =
  | { status: 'found'; traceId: string }
  | { status: 'notFound' }
  | { status: 'untraced' }
  | { status: 'incomplete' }

// Keysign waits on these lookups with the transaction already broadcast, so
// they are kept short: a few tries, each request cut off well before the
// 20 s request default. The history settle step stores the trace for any send
// this window misses.
const keysignMaxAttempts = 3
const keysignRetryDelayMs = 1000
const keysignRequestTimeoutMs = 3000
// A body hash can be carried by copies on other accounts, so its matches are
// paged through until the signing wallet's transaction or the end turns up.
const pageSize = 100
const maxPages = 5

type FetchTransactionsPageInput = {
  input: TonGaslessTraceLookupInput
  offset: number
}

const fetchTransactionsPage = async ({
  input: { hash, timeoutMs },
  offset,
}: FetchTransactionsPageInput) => {
  const params = new URLSearchParams({
    body_hash: hash,
    direction: 'in',
    limit: String(pageSize),
    offset: String(offset),
  })

  const { transactions = [] } =
    await queryUrl<TonTransactionsByMessageResponse>(
      `${rootApiUrl}/ton/v3/transactionsByMessage?${params}`,
      { timeoutMs }
    )

  return transactions
}

type WalletTransactionMatch =
  | { status: 'matched'; transaction: TonIndexedTransaction }
  | { status: 'notFound' }
  | { status: 'incomplete' }

// How toncenter spells a message's opcode.
const relayedRequestOpcode = `0x${tonV5R1InternalSignedOpcode.toString(16)}`

/**
 * Whether a transaction is the wallet receiving a relayed (W5
 * `internal_signed`) request, the only message a gasless send's body travels
 * in. Requiring the opcode keeps a direct send's history record from being
 * matched: it stores an external message's hash, and a copy of that message
 * sent to the wallet as a body begins with the `ext_in_msg_info$10` tag, so
 * its opcode is never `internal_signed`.
 */
const isRelayedRequestOn =
  (wallet: Address) =>
  ({ account, in_msg }: TonIndexedTransaction) =>
    Address.parse(account).equals(wallet) &&
    in_msg?.opcode?.toLowerCase() === relayedRequestOpcode

const findWalletTransaction = async (
  input: TonGaslessTraceLookupInput
): Promise<WalletTransactionMatch> => {
  const isMatch = isRelayedRequestOn(Address.parse(input.walletAddress))

  for (let page = 0; page < maxPages; page++) {
    const transactions = await fetchTransactionsPage({
      input,
      offset: page * pageSize,
    })

    const transaction = transactions.find(isMatch)

    if (transaction) {
      return { status: 'matched', transaction }
    }

    if (transactions.length < pageSize) {
      return { status: 'notFound' }
    }
  }

  return { status: 'incomplete' }
}

/**
 * Asks the indexer for the trace of a relayed (gasless) TON transaction, as
 * hex, from the hash of its signed request body. The trace id is the hash of
 * the trace's root transaction (the relay wallet's), which explorers resolve
 * and the TON status lookup follows. Only the relayed request received by the
 * signing wallet matches; the body's matches are paged through, a bounded
 * number of requests.
 * Throws when the indexer could not be asked.
 */
export const lookupTonGaslessTraceId = async (
  input: TonGaslessTraceLookupInput
): Promise<TonGaslessTraceLookup> => {
  const match = await findWalletTransaction(input)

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
 * {@link lookupTonGaslessTraceId} for keysign, polled briefly since the
 * indexer can lag the relay, with each request on a short deadline so a slow
 * indexer doesn't hold the success screen of an already-broadcast send.
 * Resolves to undefined when no trace turns up in that window; never throws, a
 * failed lookup counting as nothing found.
 *
 * Stand-in until vultisig/vultisig-sdk#2650 returns the resolved hash from
 * the SDK's status lookup.
 */
export const findTonGaslessTraceId = async (
  input: Omit<TonGaslessTraceLookupInput, 'timeoutMs'>
): Promise<string | undefined> => {
  for (let index = 0; index < keysignMaxAttempts; index++) {
    if (index > 0) {
      await sleep(keysignRetryDelayMs)
    }

    const { data } = await attempt(() =>
      lookupTonGaslessTraceId({ ...input, timeoutMs: keysignRequestTimeoutMs })
    )

    if (data?.status === 'found') {
      return data.traceId
    }
  }

  return undefined
}
