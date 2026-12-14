import { Connection, PublicKey } from '@solana/web3.js'
import { useQueries } from '@tanstack/react-query'
import { solanaRpcUrl } from '@vultisig/core-chain/chains/solana/client'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { readSolanaReview } from './readSolanaReview'

/** Acknowledgement belongs to these exact bytes, never to a later request. */
type UseSolanaReviewInput = {
  signData: KeysignPayload['signData'] | undefined
  hasVerifiedKaminoSummary?: boolean
}

export const useSolanaReview = ({
  signData,
  hasVerifiedKaminoSummary = false,
}: UseSolanaReviewInput) => {
  const { t } = useTranslation()
  const rawTransactions =
    signData?.case === 'signSolana' ? signData.value.rawTransactions : undefined
  const key = JSON.stringify(rawTransactions)
  const [acceptedKey, setAcceptedKey] = useState<string>()
  const initial = readSolanaReview({ rawTransactions: rawTransactions ?? [] })
  const tablesQueries = useQueries({
    queries: initial.lookupRequirements.map(({ address, maxIndex }) => ({
      // A higher signed index needs a newer snapshot of this table.
      queryKey: ['solana-review-lookup-tables', address, maxIndex],
      staleTime: 60_000,
      queryFn: async () => {
        const connection = new Connection(solanaRpcUrl, {
          fetch: (input, init) =>
            fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }),
        })
        const { value } = await connection.getAddressLookupTable(
          new PublicKey(address)
        )
        // A definitive absence replaces this table's cached snapshot. A
        // transport failure throws and preserves successful cached data.
        return value && maxIndex < value.state.addresses.length ? value : null
      },
    })),
  })
  const review = readSolanaReview({
    rawTransactions: rawTransactions ?? [],
    tables: tablesQueries.flatMap(({ data }) => (data ? [data] : [])),
  })
  const failedTables = initial.lookupRequirements.flatMap(({ address }, i) => {
    const { data, isError, isFetching } = tablesQueries[i]
    return !data && !isFetching && (isError || data === null) ? [address] : []
  })
  // The Kamino decoder validates the complete transaction offline, including
  // the expected instruction sequence. Lookup details are supplementary there.
  const needsLookup =
    review.missingTables.length > 0 && !hasVerifiedKaminoSummary
  const requiresAcknowledgment = review.incomplete && !hasVerifiedKaminoSummary
  const accepted = acceptedKey === key
  const disabledMessage = !rawTransactions
    ? undefined
    : review.invalid
      ? t('solana_review_unavailable')
      : needsLookup
        ? t(
            failedTables.length
              ? 'solana_review_unavailable'
              : 'solana_review_loading'
          )
        : requiresAcknowledgment && !accepted
          ? t('solana_review_acknowledge')
          : undefined
  return {
    review,
    accepted,
    needsLookup,
    requiresAcknowledgment,
    failedTables,
    retryLookup: () => {
      initial.lookupRequirements.forEach(({ address }, i) => {
        if (failedTables.includes(address)) void tablesQueries[i].refetch()
      })
    },
    onAccept: (value: boolean) => setAcceptedKey(value ? key : undefined),
    disabledMessage,
  }
}
