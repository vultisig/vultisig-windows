import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  decodeApproveCheckedInstruction,
  decodeApproveInstruction,
  decodeBurnCheckedInstruction,
  decodeBurnInstruction,
  decodeCloseAccountInstruction,
  decodeRevokeInstruction,
  decodeSetAuthorityInstruction,
  decodeTransferCheckedInstruction,
  decodeTransferCheckedWithFeeInstruction,
  decodeTransferInstruction,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
  TokenInstruction,
  TransferFeeInstruction,
} from '@solana/spl-token'
import {
  ComputeBudgetInstruction,
  ComputeBudgetInstructionType,
  ComputeBudgetProgram,
  PublicKey,
  StakeInstruction,
  StakeInstructionType,
  StakeProgram,
  SystemInstruction,
  SystemProgram,
  TransactionInstruction,
} from '@solana/web3.js'

import { readSolanaStakeInitializeAuthority } from './readSolanaStakeInitializeAuthority'
import {
  getSolanaAuthorityPermission,
  SolanaAuthorityPermission,
} from './solanaAuthorityPermissions'

export type SolanaReviewAction = {
  kind:
    | 'solTransfer'
    | 'tokenTransfer'
    | 'tokenApproval'
    | 'tokenRevoke'
    | 'stakeInitialize'
    | 'stakeDelegate'
    | 'stakeDeactivate'
    | 'stakeWithdraw'
    | 'tokenBurn'
    | 'tokenClose'
    | 'authorityChange'
    | 'accountCreation'
    | 'tokenAccountCreation'
    | 'memo'
    | 'fee'
    | 'unknown'
  fields?: Partial<
    Record<
      | 'from'
      | 'destination'
      | 'mint'
      | 'authority'
      | 'delegate'
      | 'newAuthority'
      | 'tokenSource'
      | 'tokenDestination'
      | 'owner'
      | 'stakeAccount'
      | 'validator'
      | 'computeUnits'
      | 'computePrice',
      string
    >
  >
  amount?: {
    value: bigint
    decimals?: number
    mint?: string
    sol?: boolean
    fee?: bigint
  }
  note?: string
  permission?: SolanaAuthorityPermission
  uncertain?: boolean
}

const unknown: SolanaReviewAction = { kind: 'unknown' }
const keyAt = (ix: TransactionInstruction, index: number) => {
  const key = ix.keys[index]?.pubkey
  if (!key) throw new Error('Missing instruction account')
  return key.toBase58()
}

const decodeSystem = (ix: TransactionInstruction): SolanaReviewAction => {
  const kind = SystemInstruction.decodeInstructionType(ix)
  if (
    kind === 'Transfer' ||
    kind === 'TransferWithSeed' ||
    kind === 'WithdrawNonceAccount'
  ) {
    // Read u64 directly: some web3 decoders expose lamports as Number.
    const value = ix.data.readBigUInt64LE(4)
    const destinationIndex = kind === 'TransferWithSeed' ? 2 : 1
    if (kind === 'Transfer' && ix.data.length !== 12) return unknown
    if (kind === 'WithdrawNonceAccount' && ix.data.length !== 12) return unknown
    if (kind === 'TransferWithSeed') {
      const length = ix.data.readBigUInt64LE(12)
      if (length > 32n || ix.data.length !== 52 + Number(length)) return unknown
    }
    return {
      kind: 'solTransfer',
      fields: { from: keyAt(ix, 0), destination: keyAt(ix, destinationIndex) },
      amount: { value, decimals: 9, sol: true },
    }
  }
  if (kind === 'Create' || kind === 'CreateWithSeed') {
    let offset = 4
    if (kind === 'CreateWithSeed') {
      const seedLength = ix.data.readBigUInt64LE(36)
      if (seedLength > 32n) return unknown
      offset = 44 + Number(seedLength)
    }
    if (ix.data.length !== offset + 48) return unknown
    return {
      kind: 'accountCreation',
      fields: {
        from: keyAt(ix, 0),
        destination: keyAt(ix, 1),
        owner: new PublicKey(
          ix.data.subarray(offset + 16, offset + 48)
        ).toBase58(),
      },
      amount: {
        value: ix.data.readBigUInt64LE(offset),
        decimals: 9,
        sol: true,
      },
    }
  }
  return unknown
}

type InstructionReader = (ix: TransactionInstruction) => SolanaReviewAction
const readUnknown = () => unknown

const stakeReaders: Record<StakeInstructionType, InstructionReader> = {
  Initialize: ix => {
    if (ix.keys.length !== 2) return unknown
    const authority = readSolanaStakeInitializeAuthority(ix.data)
    return authority
      ? {
          kind: 'stakeInitialize',
          fields: {
            stakeAccount: keyAt(ix, 0),
            authority: authority.toBase58(),
          },
        }
      : unknown
  },
  Delegate: ix => {
    if (ix.data.length !== 4 || ix.keys.length !== 6) return unknown
    const { stakePubkey, votePubkey, authorizedPubkey } =
      StakeInstruction.decodeDelegate(ix)
    return {
      kind: 'stakeDelegate',
      fields: {
        stakeAccount: stakePubkey.toBase58(),
        validator: votePubkey.toBase58(),
        authority: authorizedPubkey.toBase58(),
      },
    }
  },
  Deactivate: ix => {
    if (ix.data.length !== 4 || ix.keys.length !== 3) return unknown
    return {
      kind: 'stakeDeactivate',
      fields: { stakeAccount: keyAt(ix, 0), authority: keyAt(ix, 2) },
    }
  },
  Withdraw: ix => {
    if (ix.data.length !== 12 || ix.keys.length !== 5) return unknown
    return {
      kind: 'stakeWithdraw',
      fields: {
        stakeAccount: keyAt(ix, 0),
        destination: keyAt(ix, 1),
        authority: keyAt(ix, 4),
      },
      amount: { value: ix.data.readBigUInt64LE(4), decimals: 9, sol: true },
    }
  },
  Authorize: readUnknown,
  AuthorizeWithSeed: readUnknown,
  Merge: readUnknown,
  Split: readUnknown,
}

const decodeToken = (ix: TransactionInstruction): SolanaReviewAction => {
  const program = ix.programId
  switch (ix.data[0]) {
    case TokenInstruction.Transfer: {
      const { keys, data } = decodeTransferInstruction(ix, program)
      return {
        kind: 'tokenTransfer',
        fields: {
          tokenSource: keys.source.pubkey.toBase58(),
          tokenDestination: keys.destination.pubkey.toBase58(),
          authority: keys.owner.pubkey.toBase58(),
        },
        amount: { value: data.amount },
      }
    }
    case TokenInstruction.TransferChecked: {
      const { keys, data } = decodeTransferCheckedInstruction(ix, program)
      const mint = keys.mint.pubkey.toBase58()
      return {
        kind: 'tokenTransfer',
        fields: {
          tokenSource: keys.source.pubkey.toBase58(),
          tokenDestination: keys.destination.pubkey.toBase58(),
          authority: keys.owner.pubkey.toBase58(),
          mint,
        },
        amount: { value: data.amount, decimals: data.decimals, mint },
      }
    }
    case TokenInstruction.TransferFeeExtension: {
      if (
        !program.equals(TOKEN_2022_PROGRAM_ID) ||
        ix.data[1] !== TransferFeeInstruction.TransferCheckedWithFee
      )
        return unknown
      const { keys, data } = decodeTransferCheckedWithFeeInstruction(
        ix,
        program
      )
      const mint = keys.mint.pubkey.toBase58()
      return {
        kind: 'tokenTransfer',
        fields: {
          tokenSource: keys.source.pubkey.toBase58(),
          tokenDestination: keys.destination.pubkey.toBase58(),
          authority: keys.authority.pubkey.toBase58(),
          mint,
        },
        amount: {
          value: data.amount,
          decimals: data.decimals,
          mint,
          fee: data.fee,
        },
      }
    }
    case TokenInstruction.Approve: {
      const { keys, data } = decodeApproveInstruction(ix, program)
      return {
        kind: 'tokenApproval',
        fields: {
          tokenSource: keys.account.pubkey.toBase58(),
          delegate: keys.delegate.pubkey.toBase58(),
          authority: keys.owner.pubkey.toBase58(),
        },
        amount: { value: data.amount },
      }
    }
    case TokenInstruction.ApproveChecked: {
      const { keys, data } = decodeApproveCheckedInstruction(ix, program)
      const mint = keys.mint.pubkey.toBase58()
      return {
        kind: 'tokenApproval',
        fields: {
          tokenSource: keys.account.pubkey.toBase58(),
          delegate: keys.delegate.pubkey.toBase58(),
          authority: keys.owner.pubkey.toBase58(),
          mint,
        },
        amount: { value: data.amount, decimals: data.decimals, mint },
      }
    }
    case TokenInstruction.Revoke: {
      const { keys } = decodeRevokeInstruction(ix, program)
      return {
        kind: 'tokenRevoke',
        fields: {
          tokenSource: keys.account.pubkey.toBase58(),
          authority: keys.owner.pubkey.toBase58(),
        },
      }
    }
    case TokenInstruction.Burn: {
      const { keys, data } = decodeBurnInstruction(ix, program)
      return {
        kind: 'tokenBurn',
        fields: {
          tokenSource: keys.account.pubkey.toBase58(),
          mint: keys.mint.pubkey.toBase58(),
          authority: keys.owner.pubkey.toBase58(),
        },
        amount: { value: data.amount },
      }
    }
    case TokenInstruction.BurnChecked: {
      const { keys, data } = decodeBurnCheckedInstruction(ix, program)
      const mint = keys.mint.pubkey.toBase58()
      return {
        kind: 'tokenBurn',
        fields: {
          tokenSource: keys.account.pubkey.toBase58(),
          mint,
          authority: keys.owner.pubkey.toBase58(),
        },
        amount: { value: data.amount, decimals: data.decimals, mint },
      }
    }
    case TokenInstruction.CloseAccount: {
      const { keys } = decodeCloseAccountInstruction(ix, program)
      return {
        kind: 'tokenClose',
        fields: {
          tokenSource: keys.account.pubkey.toBase58(),
          destination: keys.destination.pubkey.toBase58(),
          authority: keys.authority.pubkey.toBase58(),
        },
      }
    }
    case TokenInstruction.SetAuthority: {
      const { keys, data } = decodeSetAuthorityInstruction(ix, program)
      const permission = getSolanaAuthorityPermission(data.authorityType)
      if (!permission) return unknown
      return {
        kind: 'authorityChange',
        permission,
        fields: {
          from: keys.account.pubkey.toBase58(),
          authority: keys.currentAuthority.pubkey.toBase58(),
          newAuthority: data.newAuthority?.toBase58() ?? '—',
        },
      }
    }
    default:
      return unknown
  }
}

const computeBudgetReaders: Record<
  ComputeBudgetInstructionType,
  InstructionReader
> = {
  SetComputeUnitPrice: ix => ({
    kind: 'fee',
    fields: {
      computePrice:
        ComputeBudgetInstruction.decodeSetComputeUnitPrice(
          ix
        ).microLamports.toString(),
    },
  }),
  SetComputeUnitLimit: ix => ({
    kind: 'fee',
    fields: {
      computeUnits: String(
        ComputeBudgetInstruction.decodeSetComputeUnitLimit(ix).units
      ),
    },
  }),
  RequestUnits: readUnknown,
  RequestHeapFrame: readUnknown,
}

/** Review bytes only. Unknown or malformed actions always remain explicit. */
export const decodeSolanaInstruction = (
  ix: TransactionInstruction
): SolanaReviewAction => {
  try {
    if (ix.programId.equals(SystemProgram.programId)) return decodeSystem(ix)
    if (ix.programId.equals(StakeProgram.programId))
      return stakeReaders[StakeInstruction.decodeInstructionType(ix)](ix)
    if (ix.programId.equals(TOKEN_PROGRAM_ID)) return decodeToken(ix)
    // Token-2022 extensions can invoke transfer hooks. The direct transfer is
    // readable, but does not prove the complete effects of those program calls.
    if (ix.programId.equals(TOKEN_2022_PROGRAM_ID)) {
      const action = decodeToken(ix)
      return action.kind === 'tokenRevoke'
        ? action
        : { ...action, uncertain: true }
    }
    if (
      ix.programId.equals(ASSOCIATED_TOKEN_PROGRAM_ID) &&
      (ix.data.length === 0 ||
        (ix.data.length === 1 && (ix.data[0] === 0 || ix.data[0] === 1)))
    ) {
      return {
        kind: 'tokenAccountCreation',
        uncertain: true,
        fields: {
          from: keyAt(ix, 0),
          tokenDestination: keyAt(ix, 1),
          destination: keyAt(ix, 2),
          mint: keyAt(ix, 3),
        },
      }
    }
    if (ix.programId.equals(ComputeBudgetProgram.programId))
      return computeBudgetReaders[
        ComputeBudgetInstruction.decodeInstructionType(ix)
      ](ix)
    if (
      [
        'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr',
        'Memo1UhkJRfHyvLMcVucJwxXeuD728EqVDDwQDxFMNo',
      ].includes(ix.programId.toBase58())
    ) {
      return {
        kind: 'memo',
        note: new TextDecoder('utf-8', { fatal: true }).decode(ix.data),
      }
    }
    return unknown
  } catch {
    return unknown
  }
}
