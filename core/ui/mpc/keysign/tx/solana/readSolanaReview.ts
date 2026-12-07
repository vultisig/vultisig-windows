import {
  AddressLookupTableAccount,
  TransactionInstruction,
  VersionedTransaction,
} from '@solana/web3.js'

import {
  decodeSolanaInstruction,
  SolanaReviewAction,
} from './decodeSolanaInstruction'

export type SolanaReviewInstruction = {
  index: number
  programId: string
  accounts: string[]
  data: string
  action: SolanaReviewAction
}
type SolanaReviewTransaction = {
  index: number
  raw: string
  instructions: SolanaReviewInstruction[]
  lookupTables: string[]
  invalid: boolean
}
type SolanaReview = {
  transactions: SolanaReviewTransaction[]
  missingTables: string[]
  invalid: boolean
  incomplete: boolean
}
type ReadSolanaReviewInput = {
  rawTransactions: readonly string[]
  tables?: AddressLookupTableAccount[]
}

export const readSolanaReview = ({
  rawTransactions,
  tables = [],
}: ReadSolanaReviewInput): SolanaReview => {
  const missingTables = new Set<string>()
  const transactions = rawTransactions.map(
    (raw, index): SolanaReviewTransaction => {
      try {
        const canonical = raw
          .replace(/\s/g, '')
          .replace(/-/g, '+')
          .replace(/_/g, '/')
        const bytes = Buffer.from(raw, 'base64')
        if (
          !raw ||
          bytes.toString('base64').replace(/=+$/, '') !==
            canonical.replace(/=+$/, '')
        )
          throw new Error('Invalid base64')
        const tx = VersionedTransaction.deserialize(bytes)
        const message = tx.message
        const lookupTables = message.addressTableLookups.map(lookup =>
          lookup.accountKey.toBase58()
        )
        const missing = lookupTables.filter(
          key => !tables.some(table => table.key.toBase58() === key)
        )
        missing.forEach(key => missingTables.add(key))
        if (missing.length)
          return { index, raw, lookupTables, instructions: [], invalid: false }
        const keys = message.getAccountKeys({
          addressLookupTableAccounts: tables,
        })
        const instructions = message.compiledInstructions.map(
          (instruction, instructionIndex) => {
            const programId = keys.get(instruction.programIdIndex)
            if (!programId) throw new Error('Missing program account')
            const accounts = instruction.accountKeyIndexes.map(accountIndex => {
              const pubkey = keys.get(accountIndex)
              if (!pubkey) throw new Error('Missing instruction account')
              return {
                pubkey,
                isSigner: message.isAccountSigner(accountIndex),
                isWritable: message.isAccountWritable(accountIndex),
              }
            })
            const decoded = new TransactionInstruction({
              programId,
              keys: accounts,
              data: Buffer.from(instruction.data),
            })
            return {
              index: instructionIndex,
              programId: programId.toBase58(),
              accounts: accounts.map(account => account.pubkey.toBase58()),
              data: Buffer.from(instruction.data).toString('hex'),
              action: decodeSolanaInstruction(decoded),
            }
          }
        )
        return { index, raw, lookupTables, instructions, invalid: false }
      } catch {
        return { index, raw, instructions: [], lookupTables: [], invalid: true }
      }
    }
  )
  return {
    transactions,
    missingTables: [...missingTables],
    invalid:
      rawTransactions.length === 0 || transactions.some(tx => tx.invalid),
    incomplete: transactions.some(tx =>
      tx.instructions.some(
        ix =>
          ix.action.kind === 'unknown' ||
          ix.action.uncertain ||
          (ix.action.amount !== undefined &&
            ix.action.amount.decimals === undefined)
      )
    ),
  }
}
