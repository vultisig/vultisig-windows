import { KeysignMessagePayload } from '@vultisig/core-mpc/keysign/keysignPayload/KeysignMessagePayload'
import { getSuiKeysignReview } from '@vultisig/core-mpc/keysign/suiReview'
import { attempt } from '@vultisig/lib-utils/attempt'
import { extractErrorMsg } from '@vultisig/lib-utils/error/extractErrorMsg'

import {
  RefetchableKeysignPayloadQuery,
  refreshKeysignPayload,
} from './refreshKeysignPayload'

type GetKeysignPayloadToSignInput<T> = {
  query: RefetchableKeysignPayloadQuery<T>
  /** Wraps what the query builds into the payload the ceremony consumes. */
  toKeysignPayload: (data: T) => KeysignMessagePayload
  /** Reports why signing was refused, for display on the review screen. */
  onError: (message: string) => void
  reviewedPayload?: KeysignMessagePayload
  transactionChangedMessage?: string
}

/**
 * The payload to hand to the keysign ceremony, rebuilt at the moment signing
 * starts, or `null` when it could not be rebuilt.
 *
 * Returning `null` rather than the payload the review screen already holds is
 * the whole point: that payload was built at mount, and a builder gate now
 * rejecting it (advanced-swap queue disabled, chain halted, router expiry
 * lapsed) is precisely the case where signing it anyway would be wrong.
 *
 * No failure escapes as a rejection, conversion included. The callers `await`
 * this inside a click handler, where a rejection is unhandled: the button would
 * do nothing at all, with no ceremony and nothing on screen to explain it.
 */
export const getKeysignPayloadToSign = async <T>({
  query,
  toKeysignPayload,
  onError,
  reviewedPayload,
  transactionChangedMessage,
}: GetKeysignPayloadToSignInput<T>): Promise<KeysignMessagePayload | null> => {
  const result = await attempt(() => refreshKeysignPayload(query))

  if ('error' in result) {
    onError(extractErrorMsg(result.error))
    return null
  }

  const payload = attempt(() => toKeysignPayload(result.data))

  if ('error' in payload) {
    onError(extractErrorMsg(payload.error))
    return null
  }

  if (
    reviewedPayload &&
    'keysign' in reviewedPayload &&
    'keysign' in payload.data
  ) {
    const reviewed = getSuiKeysignReview(reviewedPayload.keysign)
    const rebuilt = getSuiKeysignReview(payload.data.keysign)
    if (
      (reviewed || rebuilt) &&
      (!reviewed ||
        !rebuilt ||
        'unreadable' in reviewed ||
        'unreadable' in rebuilt ||
        reviewed.transactionBytes !== rebuilt.transactionBytes ||
        reviewedPayload.keysign.coin?.address !==
          payload.data.keysign.coin?.address)
    ) {
      onError(transactionChangedMessage ?? 'The reviewed transaction changed')
      return null
    }
  }

  return payload.data
}
