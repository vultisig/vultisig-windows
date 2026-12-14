import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { describe, expect, it } from 'vitest'

import { getSolanaReviewFee } from './getSolanaReviewFee'

const payer = new PublicKey(new Uint8Array(32).fill(1))
const recipient = new PublicKey(new Uint8Array(32).fill(2))
type BuildInput = { legacy: boolean; source?: PublicKey }
const build = ({ legacy, source = payer }: BuildInput) => {
  const instructions = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 1_000_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 1_000_000_000n }),
    SystemProgram.transfer({
      fromPubkey: source,
      toPubkey: recipient,
      lamports: 1n,
    }),
  ]
  const transaction = legacy
    ? new Transaction({
        feePayer: payer,
        recentBlockhash: PublicKey.default.toBase58(),
      })
        .add(...instructions)
        .serialize({ requireAllSignatures: false })
    : new VersionedTransaction(
        new TransactionMessage({
          payerKey: payer,
          recentBlockhash: PublicKey.default.toBase58(),
          instructions,
        }).compileToV0Message()
      ).serialize()
  return Buffer.from(transaction).toString('base64')
}

describe('fees for the exact Solana review messages', () => {
  it.each([true, false])(
    'reads the signed compute budget, legacy: %s',
    legacy => {
      expect(getSolanaReviewFee([build({ legacy })])).toBe(1_000_005_000n)
    }
  )
  it('sums each transaction and every required signature in a batch', () => {
    const additionalSigner = new PublicKey(new Uint8Array(32).fill(3))
    expect(
      getSolanaReviewFee([
        build({ legacy: false }),
        build({ legacy: true, source: additionalSigner }),
      ])
    ).toBe(2_000_015_000n)
  })
  it('does not estimate from a valid prefix of malformed bytes', () => {
    const trailing = Buffer.concat([
      Buffer.from(build({ legacy: false }), 'base64'),
      Buffer.from([0]),
    ]).toString('base64')
    expect(() => getSolanaReviewFee([trailing])).toThrow(
      'Invalid Solana transaction encoding'
    )
    expect(() => getSolanaReviewFee([])).toThrow('Missing Solana transactions')
  })
})
