import { create } from '@bufbuild/protobuf'
import {
  AuthorityType,
  createApproveCheckedInstruction,
  createBurnCheckedInstruction,
  createCloseAccountInstruction,
  createSetAuthorityInstruction,
  createTransferCheckedInstruction,
  createTransferCheckedWithFeeInstruction,
  createTransferInstruction,
  TOKEN_2022_PROGRAM_ID,
} from '@solana/spl-token'
import {
  AddressLookupTableAccount,
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
  TransactionMessage,
  VersionedTransaction,
} from '@solana/web3.js'
import { getEncodedSigningInputs } from '@vultisig/core-mpc/keysign/signingInputs'
import { KeysignPayloadSchema } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { describe, expect, it } from 'vitest'

import { formatSolanaReviewAmount } from './formatSolanaReviewAmount'
import { readSolanaReview } from './readSolanaReview'

const sender = new PublicKey(new Uint8Array(32).fill(1))
const a = new PublicKey(new Uint8Array(32).fill(2))
const b = new PublicKey(new Uint8Array(32).fill(3))
const mint = new PublicKey(new Uint8Array(32).fill(4))
const source = new PublicKey(new Uint8Array(32).fill(5))
const blockhash = PublicKey.default.toBase58()
const transfer = (lamports: bigint) =>
  SystemProgram.transfer({ fromPubkey: sender, toPubkey: a, lamports })
const encode = (
  instructions: TransactionInstruction[],
  tables: AddressLookupTableAccount[] = []
) =>
  Buffer.from(
    new VersionedTransaction(
      new TransactionMessage({
        payerKey: sender,
        recentBlockhash: blockhash,
        instructions,
      }).compileToV0Message(tables)
    ).serialize()
  ).toString('base64')
const read = (instructions: TransactionInstruction[]) =>
  readSolanaReview({ rawTransactions: [encode(instructions)] })

describe('Solana review reads every signed instruction', () => {
  it('keeps unrecognized authority permissions on explicit incomplete review', () => {
    const instruction = createSetAuthorityInstruction(
      source,
      sender,
      AuthorityType.MintTokens,
      b
    )
    instruction.data[1] = 255
    const review = read([instruction])
    expect(review.transactions[0].instructions[0].action.kind).toBe('unknown')
    expect(review.incomplete).toBe(true)
  })
  it.each([0, 6, 9, 80, 81, 255])(
    'formats exact u64 amounts with %s token decimals',
    decimals => {
      expect(formatSolanaReviewAmount({ value: 1n, decimals })).toBe(
        decimals === 0 ? '1' : `0.${'0'.repeat(decimals - 1)}1`
      )
    }
  )
  it('accepts equivalent base64 representations without changing signed bytes', () => {
    const raw = encode([
      SystemProgram.transfer({
        fromPubkey: sender,
        toPubkey: new PublicKey(new Uint8Array(32).fill(251)),
        lamports: 1n,
      }),
    ])
    expect(raw).toContain('+')
    expect(raw).toContain('/')
    const urlSafe = raw
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
    expect(urlSafe).toContain('-')
    expect(urlSafe).toContain('_')
    for (const encoded of [raw.replace(/(.{60})/g, '$1\n'), urlSafe]) {
      expect(
        readSolanaReview({ rawTransactions: [encoded] }).transactions[0]
          .instructions[0].action.amount?.value
      ).toBe(1n)
    }
  })
  it.each(['legacy', 'v0'])(
    'rejects trailing bytes after a valid %s transaction',
    format => {
      const original =
        format === 'legacy'
          ? new Transaction({ feePayer: sender, recentBlockhash: blockhash })
              .add(transfer(1n))
              .serialize({ requireAllSignatures: false })
          : Buffer.from(encode([transfer(1n)]), 'base64')
      const raw = Buffer.concat([original, Buffer.from([0])]).toString('base64')
      const review = readSolanaReview({ rawTransactions: [raw] })
      expect(review.invalid).toBe(true)
      expect(review.transactions[0].raw).toBe(raw)
      expect(review.transactions[0].instructions).toEqual([])
    }
  )
  it.each(['legacy', 'v0'])(
    'keeps individual destinations and values in %s transactions',
    format => {
      const instructions = [
        transfer(1_000_000_000n),
        SystemProgram.transfer({
          fromPubkey: sender,
          toPubkey: b,
          lamports: 9_000_000_000n,
        }),
      ]
      const raw =
        format === 'legacy'
          ? new Transaction({ feePayer: sender, recentBlockhash: blockhash })
              .add(...instructions)
              .serialize({ requireAllSignatures: false })
              .toString('base64')
          : encode(instructions)
      const review = readSolanaReview({ rawTransactions: [raw] })
      expect(review.invalid).toBe(false)
      expect(review.incomplete).toBe(false)
      expect(
        review.transactions[0].instructions.map(ix => ix.action)
      ).toMatchObject([
        {
          kind: 'solTransfer',
          fields: { destination: a.toBase58() },
          amount: { value: 1_000_000_000n },
        },
        {
          kind: 'solTransfer',
          fields: { destination: b.toBase58() },
          amount: { value: 9_000_000_000n },
        },
      ])
    }
  )

  it('retains repeated, zero and small transfers in a batch', () => {
    const review = readSolanaReview({
      rawTransactions: [
        encode([transfer(1n), transfer(1n)]),
        encode([transfer(0n)]),
      ],
    })
    expect(
      review.transactions.map(tx =>
        tx.instructions.map(ix => ix.action.amount?.value)
      )
    ).toEqual([[1n, 1n], [0n]])
  })

  it('retains a direct send next to an opaque swap program call', () => {
    const opaque = new TransactionInstruction({
      programId: b,
      keys: [{ pubkey: a, isSigner: false, isWritable: true }],
      data: Buffer.from([9, 8, 7]),
    })
    for (const instructions of [
      [opaque, transfer(9_000_000_000n)],
      [transfer(9_000_000_000n), opaque],
    ]) {
      const review = read(instructions)
      expect(review.incomplete).toBe(true)
      expect(review.transactions[0].instructions).toHaveLength(2)
      expect(
        review.transactions[0].instructions.some(
          ix => ix.action.amount?.value === 9_000_000_000n
        )
      ).toBe(true)
      expect(
        review.transactions[0].instructions.find(
          ix => ix.action.kind === 'unknown'
        )
      ).toMatchObject({
        programId: b.toBase58(),
        accounts: [a.toBase58()],
        data: '090807',
      })
    }
  })

  it('uses exact u64 values above Number precision', () => {
    const value = 18_014_398_509_481_985n
    expect(
      read([transfer(value)]).transactions[0].instructions[0].action.amount
        ?.value
    ).toBe(value)
  })

  it('shows checked and unchecked token transfers without guessing an asset or decimals', () => {
    const review = read([
      createTransferInstruction(source, b, sender, 7_000_000n),
      createTransferCheckedInstruction(source, mint, a, sender, 9_000_000n, 6),
    ])
    expect(
      review.transactions[0].instructions.map(ix => ix.action)
    ).toMatchObject([
      {
        kind: 'tokenTransfer',
        fields: { tokenDestination: b.toBase58() },
        amount: { value: 7_000_000n },
      },
      {
        kind: 'tokenTransfer',
        fields: { tokenDestination: a.toBase58(), mint: mint.toBase58() },
        amount: { value: 9_000_000n, decimals: 6 },
      },
    ])
    expect(
      review.transactions[0].instructions[0].action.amount?.decimals
    ).toBeUndefined()
    expect(review.incomplete).toBe(true)
  })

  it('shows Token-2022 transfer fees and requires acknowledgement of possible extension effects', () => {
    const instruction = createTransferCheckedWithFeeInstruction(
      source,
      mint,
      b,
      sender,
      10_000_000n,
      6,
      100_000n,
      [],
      TOKEN_2022_PROGRAM_ID
    )
    const review = read([instruction])
    expect(review.transactions[0].instructions[0].action).toMatchObject({
      kind: 'tokenTransfer',
      amount: { value: 10_000_000n, decimals: 6, fee: 100_000n },
    })
    expect(review.incomplete).toBe(true)
  })

  it('keeps approvals, burns and account closures distinct from transfers', () => {
    const review = read([
      createApproveCheckedInstruction(source, mint, b, sender, 5n, 6),
      createBurnCheckedInstruction(source, mint, sender, 7n, 6),
      createCloseAccountInstruction(source, a, sender),
    ])
    expect(
      review.transactions[0].instructions.map(ix => ix.action.kind)
    ).toEqual(['tokenApproval', 'tokenBurn', 'tokenClose'])
    expect(review.transactions[0].instructions[0].action.fields?.delegate).toBe(
      b.toBase58()
    )
  })

  it('shows exact fee settings instead of treating them as transfers', () => {
    const review = read([
      ComputeBudgetProgram.setComputeUnitLimit({ units: 200000 }),
      ComputeBudgetProgram.setComputeUnitPrice({ microLamports: 15000n }),
      transfer(1n),
    ])
    expect(review.incomplete).toBe(false)
    expect(
      review.transactions[0].instructions[0].action.fields?.computeUnits
    ).toBe('200000')
    expect(
      review.transactions[0].instructions[1].action.fields?.computePrice
    ).toBe('15000')
  })

  it('does not silently drop malformed transactions or malformed known instructions', () => {
    const review = readSolanaReview({
      rawTransactions: [encode([transfer(1n)]), 'not-base64'],
    })
    expect(review.invalid).toBe(true)
    expect(review.transactions).toHaveLength(2)
    const badTransfer = transfer(1n)
    badTransfer.data = Buffer.from([2, 0, 0, 0])
    expect(read([badTransfer]).incomplete).toBe(true)
    expect(readSolanaReview({ rawTransactions: [] }).invalid).toBe(true)
  })

  it('resolves lookup addresses from the actual table and blocks incomplete table data', () => {
    const table = new AddressLookupTableAccount({
      key: mint,
      state: {
        deactivationSlot: 18446744073709551615n,
        lastExtendedSlot: 0,
        lastExtendedSlotStartIndex: 0,
        addresses: [a, b],
      },
    })
    const raw = encode(
      [
        transfer(1n),
        SystemProgram.transfer({
          fromPubkey: sender,
          toPubkey: b,
          lamports: 9n,
        }),
      ],
      [table]
    )
    const unresolved = readSolanaReview({ rawTransactions: [raw] })
    expect(unresolved.missingTables).toEqual([mint.toBase58()])
    expect(unresolved.transactions[0].instructions).toEqual([])
    const resolved = readSolanaReview({
      rawTransactions: [raw],
      tables: [table],
    })
    expect(
      resolved.transactions[0].instructions.map(
        ix => ix.action.fields?.destination
      )
    ).toEqual([a.toBase58(), b.toBase58()])
    const emptyTable = new AddressLookupTableAccount({
      key: mint,
      state: { ...table.state, addresses: [] },
    })
    expect(
      readSolanaReview({ rawTransactions: [raw], tables: [emptyTable] }).invalid
    ).toBe(true)
  })

  it('does not alter the messages that the released SDK signs', async () => {
    const rawTransactions = [encode([transfer(1n)]), encode([transfer(9n)])]
    const before = [...rawTransactions]
    readSolanaReview({ rawTransactions })
    expect(rawTransactions).toEqual(before)
    const keysignPayload = create(KeysignPayloadSchema, {
      coin: { chain: 'Solana' },
      signData: { case: 'signSolana', value: { rawTransactions } },
    })
    // The raw Solana branch does not call WalletCore; its bytes are the input.
    const inputs = await getEncodedSigningInputs({
      keysignPayload,
      walletCore: undefined!,
    })
    expect(inputs.map(bytes => Buffer.from(bytes).toString('base64'))).toEqual(
      before
    )
  })
})
