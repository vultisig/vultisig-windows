import { Connection, PublicKey } from '@solana/web3.js'
import { useQuery } from '@tanstack/react-query'
import { solanaRpcUrl } from '@vultisig/core-chain/chains/solana/client'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { readSolanaReview } from './readSolanaReview'

/** Acknowledgement belongs to these exact bytes, never to a later request. */
export const useSolanaReview = (
  signData: KeysignPayload['signData'] | undefined
) => {
  const { t } = useTranslation()
  const rawTransactions =
    signData?.case === 'signSolana' ? signData.value.rawTransactions : undefined
  const key = JSON.stringify(rawTransactions)
  const [acceptedKey, setAcceptedKey] = useState<string>()
  const initial = readSolanaReview({ rawTransactions: rawTransactions ?? [] })
  const tablesQuery = useQuery({
    // Lookup tables are append-only: a higher signed index needs a fresh snapshot.
    queryKey: ['solana-review-lookup-tables', initial.lookupRequirements],
    enabled: initial.missingTables.length > 0,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const connection = new Connection(solanaRpcUrl, {
        fetch: (input, init) =>
          fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }),
      })
      return Promise.all(
        initial.lookupRequirements.map(async ({ address, maxIndex }) => {
          const { value } = await connection.getAddressLookupTable(
            new PublicKey(address)
          )
          if (!value || maxIndex >= value.state.addresses.length)
            throw new Error('Address lookup table is unavailable')
          return value
        })
      )
    },
  })
  const review = readSolanaReview({
    rawTransactions: rawTransactions ?? [],
    tables: tablesQuery.data,
  })
  const accepted = acceptedKey === key
  const disabledMessage = !rawTransactions
    ? undefined
    : review.invalid
      ? t('solana_review_unavailable')
      : review.missingTables.length
        ? t(
            tablesQuery.isError
              ? 'solana_review_unavailable'
              : 'solana_review_loading'
          )
        : review.incomplete && !accepted
          ? t('solana_review_acknowledge')
          : undefined
  return {
    review,
    accepted,
    onAccept: (value: boolean) => setAcceptedKey(value ? key : undefined),
    disabledMessage,
  }
}
