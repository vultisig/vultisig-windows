import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAccount,
  getMint,
  getTransferHook,
  TOKEN_2022_PROGRAM_ID,
  TokenError,
  TokenInstruction,
} from '@solana/spl-token'
import { Connection, PublicKey } from '@solana/web3.js'
import { TW } from '@trustwallet/wallet-core'
import { Chain } from '@vultisig/core-chain/Chain'
import { Coin, CoinKey } from '@vultisig/core-chain/coin/Coin'
import { rootApiUrl } from '@vultisig/core-config'
import { shouldBePresent } from '@vultisig/lib-utils/assert/shouldBePresent'

import { SolanaTxData } from '../../types/types'
import { accountKeyAt } from '../../utils'

const senderAccountIndex = 0
const ataAccountIndex = 1
const ataOwnerAccountIndex = 2

// Only these move tokens out of the sender's account. Approvals, burns and
// authority changes share the program and the amount layout, so reading one
// of them as a transfer would show a movement that never happens. `Transfer`
// lists [source, destination, authority]; `TransferChecked` adds the mint as
// [source, mint, destination, authority], so the destination sits elsewhere.
const destinationAccountIndexByType = new Map<number, number>([
  [TokenInstruction.Transfer, 1],
  [TokenInstruction.TransferChecked, 2],
])

const debugPrefix = '[parseTokenInstruction]'

type FindAtaRecipientInput = {
  tx: TW.Solana.Proto.RawMessage.IMessageLegacy
  keys: PublicKey[]
  destination: PublicKey
}

/**
 * Finds the wallet that owns a destination token account created in the same
 * transaction. Only a creation whose associated account is the destination
 * counts: the associated token program creates an account only at the address
 * derived from its owner and mint, so that creation's owner is the wallet the
 * tokens reach, while any other creation names an unrelated wallet. Account
 * indices are read against the merged static-plus-lookup key list, so a v0
 * transaction that loads accounts from an address lookup table resolves to
 * the right ones.
 */
export const findAtaRecipient = ({
  tx,
  keys,
  destination,
}: FindAtaRecipientInput): PublicKey | undefined => {
  const ataInstruction = (tx.instructions ?? []).find(instruction => {
    if (
      !accountKeyAt(keys, shouldBePresent(instruction.programId)).equals(
        ASSOCIATED_TOKEN_PROGRAM_ID
      )
    ) {
      return false
    }

    const accounts = shouldBePresent(
      instruction.accounts,
      'ataInstruction.accounts'
    )
    return accountKeyAt(
      keys,
      shouldBePresent(accounts[ataAccountIndex])
    ).equals(destination)
  })

  if (!ataInstruction) {
    return undefined
  }

  const accounts = shouldBePresent(
    ataInstruction.accounts,
    'ataInstruction.accounts'
  )

  return accountKeyAt(keys, shouldBePresent(accounts[ataOwnerAccountIndex]))
}

type AssertNoTransferHookInput = {
  connection: Connection
  mint: PublicKey
}

// A transfer hook is a program the mint makes Token-2022 call during every
// transfer, so what it moves never appears among the transaction's own
// instructions. A mint can carry the extension with no program set, which
// calls nothing.
const assertNoTransferHook = async ({
  connection,
  mint,
}: AssertNoTransferHookInput) => {
  const transferHook = getTransferHook(
    await getMint(connection, mint, undefined, TOKEN_2022_PROGRAM_ID)
  )
  if (transferHook && !transferHook.programId.equals(PublicKey.default)) {
    throw new Error(
      `Token-2022 mint ${mint.toBase58()} runs a transfer hook, which an instruction summary cannot show`
    )
  }
}

type Input = {
  tx: TW.Solana.Proto.RawMessage.IMessageLegacy
  instruction: TW.Solana.Proto.RawMessage.IInstruction
  keys: PublicKey[]
  getCoin: (coinKey: CoinKey) => Promise<Coin>
  isOnlyReview: boolean
}

/**
 * Parses a legacy SPL Token or Token-2022 transfer into the approval view's
 * transfer shape. Token accounts are read with the instruction's own program,
 * since each program rejects the other's accounts. The ATA fallback runs only
 * when the destination token account genuinely does not exist yet; any other
 * failure propagates, so a transient RPC error can never be presented to the
 * user as a recipient address. When the summary is the only review, a
 * Token-2022 mint with an active transfer hook, or one that cannot be read,
 * is refused, since the hook could move assets the summary omits.
 */
export const parseTokenInstruction = async ({
  tx,
  instruction,
  keys,
  getCoin,
  isOnlyReview,
}: Input): Promise<SolanaTxData> => {
  const accounts = shouldBePresent(instruction.accounts, 'instruction.accounts')
  const programData = shouldBePresent(
    instruction.programData,
    'instruction.programData'
  )

  const instructionType = programData[0]
  const destinationAccountIndex =
    destinationAccountIndexByType.get(instructionType)
  if (destinationAccountIndex === undefined) {
    throw new Error(
      `Unsupported token instruction: ${TokenInstruction[instructionType] ?? instructionType}`
    )
  }

  const programId = accountKeyAt(
    keys,
    shouldBePresent(instruction.programId, 'instruction.programId')
  )
  const destination = accountKeyAt(
    keys,
    shouldBePresent(accounts[destinationAccountIndex])
  )

  const connection = new Connection(`${rootApiUrl}/solana/`)
  const senderTokenAccountInfo = await getAccount(
    connection,
    accountKeyAt(keys, shouldBePresent(accounts[senderAccountIndex])),
    undefined,
    programId
  )

  if (isOnlyReview && programId.equals(TOKEN_2022_PROGRAM_ID)) {
    await assertNoTransferHook({
      connection,
      mint: senderTokenAccountInfo.mint,
    })
  }

  let recipient: string
  try {
    const receiverTokenAccountInfo = await getAccount(
      connection,
      destination,
      undefined,
      programId
    )
    recipient = receiverTokenAccountInfo.owner.toBase58()
  } catch (error) {
    if (!(error instanceof TokenError)) {
      throw error
    }

    console.warn(
      debugPrefix,
      'receiver token account not found. Checking for ATA...'
    )

    const ataRecipient = findAtaRecipient({ tx, keys, destination })
    if (!ataRecipient) {
      console.warn(
        debugPrefix,
        'no ATA instruction creates the destination token account'
      )
      throw new Error(
        'Unable to determine recipient address. No direct token account or ATA instruction creating it found.'
      )
    }

    recipient = ataRecipient.toBase58()
  }

  const amountBytes = programData.slice(1, 9)

  const amount = new DataView(Uint8Array.from(amountBytes).buffer).getBigUint64(
    0,
    true
  )
  const inputCoin = await getCoin({
    chain: Chain.Solana,
    id: senderTokenAccountInfo.mint.toBase58(),
  })

  return {
    transfer: {
      authority: senderTokenAccountInfo.owner.toBase58(),
      inAmount: amount.toString(),
      receiverAddress: recipient,
      inputCoin,
    },
  }
}
