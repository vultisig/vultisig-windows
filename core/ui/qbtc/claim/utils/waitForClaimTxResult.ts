import { qbtcRestUrl } from '@vultisig/core-chain/chains/cosmos/qbtc/tendermintRpcUrl'
import { attempt, withFallback } from '@vultisig/lib-utils/attempt'
import { sleep } from '@vultisig/lib-utils/sleep'

type ClaimTxResult = {
  totalAmountClaimed: bigint
  utxosClaimed: number
  utxosSkipped: number
  txHash: string
}

type WaitForClaimTxResultInput = {
  txHash: string
  timeoutMs?: number
  intervalMs?: number
}

type TxEventAttribute = {
  key?: string
  value?: string
}

type TxEvent = {
  type?: string
  attributes?: TxEventAttribute[]
}

type TxResponse = {
  code?: number
  raw_log?: string
  log?: string
  events?: TxEvent[]
}

type TxQueryResponse = {
  tx_response?: TxResponse
}

const claimWithProofEventType = 'claim_with_proof'

const findEventAttr = ({
  events,
  type,
  key,
}: {
  events?: TxEvent[]
  type: string
  key: string
}): string | undefined =>
  events
    ?.find(event => event.type === type)
    ?.attributes?.find(attribute => attribute.key === key)?.value

const readClaimEventAttr = ({
  events,
  txHash,
  key,
}: {
  events?: TxEvent[]
  txHash: string
  key: string
}): string => {
  const value = findEventAttr({ events, type: claimWithProofEventType, key })

  if (value === undefined || value.length === 0) {
    throw new Error(`QBTC claim tx ${txHash}: missing ${key}`)
  }

  return value
}

const readClaimEventCount = ({
  events,
  txHash,
  key,
}: {
  events?: TxEvent[]
  txHash: string
  key: string
}): number => {
  const value = readClaimEventAttr({ events, txHash, key })
  const result = Number(value)

  if (!Number.isSafeInteger(result) || result < 0) {
    throw new Error(`QBTC claim tx ${txHash}: invalid ${key} ${value}`)
  }

  return result
}

const readClaimEventAmount = ({
  events,
  txHash,
  key,
}: {
  events?: TxEvent[]
  txHash: string
  key: string
}): bigint => {
  const value = readClaimEventAttr({ events, txHash, key })

  try {
    const result = BigInt(value)

    if (result < 0n) {
      throw new Error()
    }

    return result
  } catch {
    throw new Error(`QBTC claim tx ${txHash}: invalid ${key} ${value}`)
  }
}

const parseClaimResultFromEvents = ({
  events,
  txHash,
}: {
  events?: TxEvent[]
  txHash: string
}): ClaimTxResult => ({
  totalAmountClaimed: readClaimEventAmount({
    events,
    txHash,
    key: 'total_amount',
  }),
  utxosClaimed: readClaimEventCount({
    events,
    txHash,
    key: 'utxos_claimed',
  }),
  utxosSkipped: readClaimEventCount({
    events,
    txHash,
    key: 'utxos_skipped',
  }),
  txHash,
})

const parseClaimTxResponse = ({
  body,
  txHash,
}: {
  body: string
  txHash: string
}): ClaimTxResult => {
  const { tx_response: txResponse }: TxQueryResponse = JSON.parse(body)

  if (!txResponse) {
    throw new Error(`QBTC claim tx ${txHash}: missing tx_response`)
  }

  if (txResponse.code !== 0) {
    throw new Error(
      `QBTC claim tx error: ${txResponse.raw_log || txResponse.log}`
    )
  }

  return parseClaimResultFromEvents({ events: txResponse.events, txHash })
}

const maxRequestTimeoutMs = 10_000

const isUnexpectedStatus = ({ ok, status }: Response) =>
  !ok && status !== 404 && status !== 429 && status < 500

/**
 * Polls the QBTC REST API until a claim transaction broadcast by the proof
 * service is included, then returns its claim totals.
 *
 * The transaction is already broadcast, so a query that times out, loses its
 * connection or gets a 404, 429 or 5xx says nothing about the claim and is
 * retried until the deadline. A failed transaction or an unexpected response
 * throws immediately.
 */
export const waitForClaimTxResult = async ({
  txHash,
  timeoutMs = 30_000,
  intervalMs = 1_000,
}: WaitForClaimTxResultInput): Promise<ClaimTxResult> => {
  const url = `${qbtcRestUrl}/cosmos/tx/v1beta1/txs/${txHash}`
  const deadline = Date.now() + timeoutMs
  const getRemainingMs = () => Math.max(0, deadline - Date.now())

  while (getRemainingMs() > 0) {
    const controller = new AbortController()
    const timer = setTimeout(
      () => controller.abort(),
      Math.min(maxRequestTimeoutMs, getRemainingMs())
    )

    // Reading the body is part of the request: it can stall or drop too.
    const request = await attempt(async () => {
      const response = await fetch(url, { signal: controller.signal })
      // An unexpected status is final, so losing its body must not retry it.
      const body = isUnexpectedStatus(response)
        ? await withFallback(attempt(response.text()), '')
        : await response.text()
      return { response, body }
    })
    clearTimeout(timer)

    if (!('error' in request)) {
      const { response, body } = request.data

      if (response.ok) {
        return parseClaimTxResponse({ body, txHash })
      }

      if (isUnexpectedStatus(response)) {
        throw new Error(
          `QBTC claim inclusion query failed (${response.status}): ${body}`
        )
      }
    }

    const remainingMs = getRemainingMs()
    if (remainingMs > 0) {
      await sleep(Math.min(intervalMs, remainingMs))
    }
  }

  throw new Error(`QBTC claim tx ${txHash} not included within ${timeoutMs}ms`)
}
