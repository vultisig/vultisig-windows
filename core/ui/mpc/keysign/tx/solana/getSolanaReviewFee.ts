import { getSolanaMessageFee } from '@vultisig/core-chain/chains/solana/computeBudget'

import { deserializeSolanaReviewTransaction } from './deserializeSolanaReviewTransaction'

/** Native network fees only; account funding and rent are separate instruction amounts. */
export const getSolanaReviewFee = (
  rawTransactions: readonly string[]
): bigint => {
  if (!rawTransactions.length) throw new Error('Missing Solana transactions')
  return rawTransactions.reduce(
    (sum, raw) =>
      sum +
      getSolanaMessageFee(deserializeSolanaReviewTransaction(raw).message),
    0n
  )
}
