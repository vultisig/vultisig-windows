import { VersionedTransaction } from '@solana/web3.js'

/** Review exactly the bytes passed to signing, accepting equivalent base64 encodings. */
export const deserializeSolanaReviewTransaction = (raw: string) => {
  const canonical = raw.replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/')
  const bytes = Buffer.from(raw, 'base64')
  if (
    !raw ||
    bytes.toString('base64').replace(/=+$/, '') !== canonical.replace(/=+$/, '')
  )
    throw new Error('Invalid base64')
  const transaction = VersionedTransaction.deserialize(bytes)
  if (!Buffer.from(transaction.serialize()).equals(bytes))
    throw new Error('Invalid Solana transaction encoding')
  return transaction
}
