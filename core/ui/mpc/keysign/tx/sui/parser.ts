import { bcs } from '@mysten/sui/bcs'
import { fromBase64, toBase64 } from '@mysten/sui/utils'
import { attempt } from '@vultisig/lib-utils/attempt'

import { SuiArgument, SuiCommand, SuiPtbInput, SuiTxData } from './types'

// Pinned @mysten/sui predates SIP-58; mirrors sui-types mainnet-v1.85.2.
const FundsWithdrawal = bcs.struct('FundsWithdrawal', {
  reservation: bcs.enum('Reservation', { MaxAmountU64: bcs.u64() }),
  typeArg: bcs.enum('WithdrawalType', { Balance: bcs.TypeTag }),
  withdrawFrom: bcs.enum('WithdrawFrom', {
    Sender: null,
    Sponsor: null,
    SenderAllowance: bcs.struct('SenderAllowance', {
      funder: bcs.Address,
      allowance: bcs.Address,
    }),
  }),
})

const CallArg = bcs.enum('CallArg', {
  Pure: bcs.struct('Pure', {
    bytes: bcs.byteVector().transform({
      input: (val: string | Uint8Array) =>
        typeof val === 'string' ? fromBase64(val) : val,
      output: val => toBase64(new Uint8Array(val)),
    }),
  }),
  Object: bcs.ObjectArg,
  FundsWithdrawal,
})

const validityWindow = {
  minEpoch: bcs.option(bcs.u64()),
  maxEpoch: bcs.option(bcs.u64()),
  minTimestamp: bcs.option(bcs.u64()),
  maxTimestamp: bcs.option(bcs.u64()),
  chain: bcs.ObjectDigest,
  nonce: bcs.u32(),
}

const TransactionExpiration = bcs.enum('TransactionExpiration', {
  None: null,
  Epoch: bcs.u64(),
  ValidDuring: bcs.struct('ValidDuring', validityWindow),
  Validity: bcs.struct('Validity', {
    ...validityWindow,
    allowedProposers: bcs.option(
      bcs.struct('AllowedProposers', {
        epoch: bcs.u64(),
        proposers: bcs.vector(bcs.u32()),
      })
    ),
  }),
})

const TransactionData = bcs.enum('TransactionData', {
  V1: bcs.struct('TransactionDataV1', {
    kind: bcs.enum('TransactionKind', {
      ProgrammableTransaction: bcs.struct('ProgrammableTransaction', {
        inputs: bcs.vector(CallArg),
        commands: bcs.vector(bcs.Command),
      }),
      ChangeEpoch: null,
      Genesis: null,
      ConsensusCommitPrologue: null,
    }),
    sender: bcs.Address,
    gasData: bcs.GasData,
    expiration: TransactionExpiration,
  }),
})

type ParsedTransactionData = ReturnType<typeof TransactionData.parse>

type ParsedKind = ParsedTransactionData['V1']['kind']
type ParsedPtb = Extract<
  ParsedKind,
  { $kind: 'ProgrammableTransaction' }
>['ProgrammableTransaction']
type ParsedArgument = ParsedPtb['commands'][number] extends {
  MoveCall?: { arguments: infer A }
}
  ? A extends Array<infer Item>
    ? Item
    : never
  : never
type ParsedInput = ParsedPtb['inputs'][number]
type ParsedCommand = ParsedPtb['commands'][number]

const normalizeArgument = (arg: ParsedArgument): SuiArgument => {
  switch (arg.$kind) {
    case 'GasCoin':
      return { kind: 'GasCoin' }
    case 'Input':
      return { kind: 'Input', index: arg.Input }
    case 'Result':
      return { kind: 'Result', index: arg.Result }
    case 'NestedResult':
      return {
        kind: 'NestedResult',
        commandIndex: arg.NestedResult[0],
        resultIndex: arg.NestedResult[1],
      }
  }
}

const normalizeInput = (input: ParsedInput): SuiPtbInput => {
  if (input.$kind === 'Pure') {
    return { kind: 'pure', bytes: input.Pure.bytes }
  }
  if (input.$kind === 'FundsWithdrawal') {
    const { reservation, typeArg, withdrawFrom } = input.FundsWithdrawal
    const source =
      withdrawFrom.$kind === 'SenderAllowance'
        ? {
            kind: 'SenderAllowance' as const,
            funder: withdrawFrom.SenderAllowance.funder,
            allowance: withdrawFrom.SenderAllowance.allowance,
          }
        : { kind: withdrawFrom.$kind }
    return {
      kind: 'fundsWithdrawal',
      maxAmount: reservation.MaxAmountU64,
      coinType: typeArg.Balance,
      withdrawFrom: source,
    }
  }
  const obj = input.Object
  switch (obj.$kind) {
    case 'ImmOrOwnedObject':
      return {
        kind: 'object',
        objectKind: 'ImmOrOwnedObject',
        objectId: obj.ImmOrOwnedObject.objectId,
        version: obj.ImmOrOwnedObject.version,
        digest: obj.ImmOrOwnedObject.digest,
      }
    case 'SharedObject':
      return {
        kind: 'object',
        objectKind: 'SharedObject',
        objectId: obj.SharedObject.objectId,
        initialSharedVersion: obj.SharedObject.initialSharedVersion,
        mutable: obj.SharedObject.mutable,
      }
    case 'Receiving':
      return {
        kind: 'object',
        objectKind: 'Receiving',
        objectId: obj.Receiving.objectId,
        version: obj.Receiving.version,
        digest: obj.Receiving.digest,
      }
  }
}

const normalizeCommand = (command: ParsedCommand): SuiCommand => {
  switch (command.$kind) {
    case 'MoveCall':
      return {
        kind: 'MoveCall',
        package: command.MoveCall.package,
        module: command.MoveCall.module,
        function: command.MoveCall.function,
        typeArguments: command.MoveCall.typeArguments,
        arguments: command.MoveCall.arguments.map(normalizeArgument),
      }
    case 'TransferObjects':
      return {
        kind: 'TransferObjects',
        objects: command.TransferObjects.objects.map(normalizeArgument),
        address: normalizeArgument(command.TransferObjects.address),
      }
    case 'SplitCoins':
      return {
        kind: 'SplitCoins',
        coin: normalizeArgument(command.SplitCoins.coin),
        amounts: command.SplitCoins.amounts.map(normalizeArgument),
      }
    case 'MergeCoins':
      return {
        kind: 'MergeCoins',
        destination: normalizeArgument(command.MergeCoins.destination),
        sources: command.MergeCoins.sources.map(normalizeArgument),
      }
    case 'Publish':
      return {
        kind: 'Publish',
        moduleCount: command.Publish.modules.length,
        dependencyCount: command.Publish.dependencies.length,
      }
    case 'MakeMoveVec':
      return {
        kind: 'MakeMoveVec',
        type: command.MakeMoveVec.type,
        elements: command.MakeMoveVec.elements.map(normalizeArgument),
      }
    case 'Upgrade':
      return {
        kind: 'Upgrade',
        moduleCount: command.Upgrade.modules.length,
        dependencyCount: command.Upgrade.dependencies.length,
        package: command.Upgrade.package,
        ticket: normalizeArgument(command.Upgrade.ticket),
      }
  }
}

const canonicalBase64Pattern = /^[A-Za-z0-9+/]*={0,2}$/

// Browser Buffer shims reject plain Uint8Array in Buffer.prototype.equals.
const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean =>
  a.length === b.length && a.every((byte, index) => byte === b[index])

const hasValidAllowedProposers = (
  expiration: ParsedTransactionData['V1']['expiration']
): boolean => {
  if (expiration.$kind !== 'Validity') {
    return true
  }
  const allowed = expiration.Validity.allowedProposers
  if (!allowed) {
    return true
  }
  const { proposers } = allowed
  if (proposers.length === 0) {
    return false
  }
  for (let i = 1; i < proposers.length; i += 1) {
    if (proposers[i] <= proposers[i - 1]) {
      return false
    }
  }
  return true
}

/**
 * Decode a base64 Sui PTB (`TransactionData` BCS) into a typed `SuiTxData` for
 * popup display. Returns `null` if the bytes don't parse as `TransactionData`
 * V1 with a Programmable transaction kind, or don't re-encode to exactly the
 * same bytes (trailing or non-canonical data) — the popup falls back to
 * rendering the raw base64 in that case.
 */
export const parseSuiTx = (
  transactionBytesBase64: string
): SuiTxData | null => {
  const result = attempt(() => {
    if (
      transactionBytesBase64.length === 0 ||
      transactionBytesBase64.length % 4 !== 0 ||
      !canonicalBase64Pattern.test(transactionBytesBase64)
    ) {
      return null
    }
    const bytes = Buffer.from(transactionBytesBase64, 'base64')
    if (bytes.toString('base64') !== transactionBytesBase64) {
      return null
    }
    const rawBytes = new Uint8Array(bytes)
    const decoded = TransactionData.parse(rawBytes)
    if (!bytesEqual(rawBytes, TransactionData.serialize(decoded).toBytes())) {
      return null
    }
    const v1 = decoded.V1
    if (!hasValidAllowedProposers(v1.expiration)) {
      return null
    }
    const kind = v1.kind
    if (kind.$kind !== 'ProgrammableTransaction') {
      return null
    }
    const ptb = kind.ProgrammableTransaction
    const data: SuiTxData = {
      sender: v1.sender,
      gasData: {
        payment: v1.gasData.payment,
        owner: v1.gasData.owner,
        price: v1.gasData.price,
        budget: v1.gasData.budget,
      },
      inputs: ptb.inputs.map(normalizeInput),
      commands: ptb.commands.map(normalizeCommand),
    }
    return data
  })
  return 'data' in result ? (result.data ?? null) : null
}
