import { Collapse } from '@lib/ui/layout/Collapse'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Panel } from '@lib/ui/panel/Panel'
import { Text } from '@lib/ui/text'
import { getColor } from '@lib/ui/theme/getters'
import { MiddleTruncate } from '@lib/ui/truncate'
import { normalizeStructTag, SUI_TYPE_ARG } from '@mysten/sui/utils'
import {
  getSuiTransferDetails,
  SuiTransferDetails,
} from '@vultisig/core-chain/chains/sui/transactionReview/getTransferDetails'
import { FC } from 'react'
import { useTranslation } from 'react-i18next'
import styled from 'styled-components'

import { collectInputHints, InputHint, renderMoveType } from './abi'
import {
  decodedPureDisplay,
  decodedPureLabel,
  decodePureValue,
} from './decodePure'
import { knownMoveCallEntry, knownObjectLabelKey } from './knownEntities'
import { SuiArgument, SuiCommand, SuiPtbInput, SuiTxData } from './types'
import { SuiObjectInfo, useSuiPtbMetadataQuery } from './useSuiPtbMetadata'

const CommandPanel = styled(Panel)`
  background: ${getColor('background')};
`

const mistPerSui = 1_000_000_000n
const suiCoinType = normalizeStructTag(SUI_TYPE_ARG)

// Move type tags carry a long package address that drowns the readable bit.
// Compress `0xabc…::module::Name` to just `Name`; generics keep the same
// treatment recursively so `Coin<0xabc…::navx::NAVX>` becomes `Coin<NAVX>`.
const shortenMoveType = (typeTag: string): string =>
  typeTag.replace(/0x[0-9a-fA-F]+::([^,<>\s]+)::([^,<>\s]+)/g, '$2')

const formatSuiAmount = (mist: string): string => {
  const value = BigInt(mist)
  const whole = value / mistPerSui
  const fractional = value % mistPerSui
  if (fractional === 0n) return `${whole.toString()} SUI`
  const fractionalStr = fractional
    .toString()
    .padStart(9, '0')
    .replace(/0+$/, '')
  return `${whole.toString()}.${fractionalStr} SUI`
}

const renderArgument = (arg: SuiArgument): string => {
  switch (arg.kind) {
    case 'GasCoin':
      return 'GasCoin'
    case 'Input':
      return `Input ${arg.index}`
    case 'Result':
      return `↳ Result of cmd ${arg.index}`
    case 'NestedResult':
      return `↳ Result of cmd ${arg.commandIndex}[${arg.resultIndex}]`
  }
}

type CommandRowProps = {
  command: SuiCommand
  index: number
  /** Parameter labels (`["coin", "amount"]`) from the static known-call map
   * for this MoveCall, if any — overrides the generic "Arguments:" line. */
  knownLabel?: string
  paramNames?: string[]
  transfer?: SuiTransferDetails
}

const CommandRow: FC<CommandRowProps> = ({
  command,
  index,
  knownLabel,
  paramNames,
  transfer,
}) => {
  const { t } = useTranslation()
  switch (command.kind) {
    case 'MoveCall':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {knownLabel ?? t('sui_move_call')}
          </Text>
          <Text size={12} color="shy" family="mono">
            <MiddleTruncate
              text={`${command.package}::${command.module}::${command.function}`}
              size={12}
            />
          </Text>
          {command.typeArguments.length > 0 && (
            <Text size={12} color="shy">
              {t('sui_type_arguments')}:{' '}
              {command.typeArguments.map(shortenMoveType).join(', ')}
            </Text>
          )}
          {command.arguments.length > 0 && (
            <Text size={12} color="shy">
              {t('sui_arguments')}:{' '}
              {command.arguments
                .map((arg, argIdx) => {
                  const rendered = renderArgument(arg)
                  const name = paramNames?.[argIdx]
                  return name ? `${name}=${rendered}` : rendered
                })
                .join(', ')}
            </Text>
          )}
        </VStack>
      )
    case 'TransferObjects':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {t('sui_transfer_objects')}
          </Text>
          {transfer ? (
            <>
              <Text size={12} color="shy">
                {t('destination_address')}
              </Text>
              <Text
                size={13}
                color="contrast"
                style={{ overflowWrap: 'anywhere' }}
              >
                {transfer.recipient ?? t('unknown')}
              </Text>
              <Text size={12} color="shy">
                {t('sui_encoded_split_amount')}
              </Text>
              <Text size={14} color="contrast">
                {transfer.splitAmount === undefined
                  ? t('unknown')
                  : transfer.nativeCoin
                    ? formatSuiAmount(transfer.splitAmount)
                    : t('sui_base_units', { amount: transfer.splitAmount })}
              </Text>
            </>
          ) : (
            <Text size={12} color="shy">
              {t('sui_objects_to', {
                count: command.objects.length,
                address: renderArgument(command.address),
              })}
            </Text>
          )}
          <Text size={12} color="shy">
            {command.objects.map(renderArgument).join(', ')}
          </Text>
        </VStack>
      )
    case 'SplitCoins':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {t('sui_split_coins')}
          </Text>
          <Text size={12} color="shy">
            {t('sui_split_from', { coin: renderArgument(command.coin) })}
          </Text>
          <Text size={12} color="shy">
            {t('sui_split_amounts', { count: command.amounts.length })}:{' '}
            {command.amounts.map(renderArgument).join(', ')}
          </Text>
        </VStack>
      )
    case 'MergeCoins':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {t('sui_merge_coins')}
          </Text>
          <Text size={12} color="shy">
            {t('sui_merge_into', {
              count: command.sources.length,
              destination: renderArgument(command.destination),
            })}
          </Text>
          <Text size={12} color="shy">
            {command.sources.map(renderArgument).join(', ')}
          </Text>
        </VStack>
      )
    case 'Publish':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {t('sui_publish')}
          </Text>
          <Text size={12} color="shy">
            {t('sui_modules')}: {command.moduleCount}, {t('sui_dependencies')}:{' '}
            {command.dependencyCount}
          </Text>
        </VStack>
      )
    case 'MakeMoveVec':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {t('sui_make_move_vec')}
          </Text>
          {command.type && (
            <Text size={12} color="shy" family="mono">
              <MiddleTruncate text={command.type} size={12} />
            </Text>
          )}
          <Text size={12} color="shy">
            {t('sui_elements')}: {command.elements.length}
          </Text>
        </VStack>
      )
    case 'Upgrade':
      return (
        <VStack gap={4}>
          <Text size={13} weight={500} color="contrast">
            {index}. {t('sui_upgrade')}
          </Text>
          <Text size={12} color="shy" family="mono">
            <MiddleTruncate text={command.package} size={12} />
          </Text>
          <Text size={12} color="shy">
            {t('sui_modules')}: {command.moduleCount}, {t('sui_dependencies')}:{' '}
            {command.dependencyCount}
          </Text>
        </VStack>
      )
  }
}

const withdrawalSourceKey = {
  Sender: 'sui_funds_withdrawal_from_sender',
  Sponsor: 'sui_funds_withdrawal_from_sponsor',
  SenderAllowance: 'sui_funds_withdrawal_from_allowance',
} as const

type InputRowProps = {
  input: SuiPtbInput
  index: number
  hint?: InputHint
  objectInfo?: SuiObjectInfo
}

const InputRow: FC<InputRowProps> = ({ input, index, hint, objectInfo }) => {
  const { t } = useTranslation()
  if (input.kind === 'pure') {
    const decoded = decodePureValue(input.bytes, hint?.primitive)
    const display = decodedPureDisplay(decoded)
    const typeLabel = hint
      ? renderMoveType(hint.type)
      : decodedPureLabel(decoded)
    return (
      <VStack gap={2}>
        <Text size={13} weight={500} color="contrast">
          [{index}] {t('sui_input_pure')} · {typeLabel}
        </Text>
        <Text size={12} color="shy" family="mono">
          {display ? (
            decoded.kind === 'address' ? (
              <MiddleTruncate text={display} size={12} />
            ) : (
              display
            )
          ) : (
            <MiddleTruncate text={input.bytes} size={12} />
          )}
        </Text>
      </VStack>
    )
  }
  if (input.kind === 'fundsWithdrawal') {
    const isNativeSui = input.coinType === suiCoinType
    const amount = isNativeSui
      ? formatSuiAmount(input.maxAmount)
      : t('sui_base_units', { amount: input.maxAmount })
    const sourceText = t(withdrawalSourceKey[input.withdrawFrom.kind], {
      amount,
    })
    return (
      <VStack gap={2}>
        <Text size={13} weight={500} color="contrast">
          [{index}] {t('sui_input_funds_withdrawal')} ·{' '}
          {shortenMoveType(input.coinType)}
        </Text>
        {!isNativeSui && (
          <Text
            size={12}
            color="shy"
            family="mono"
            style={{ wordBreak: 'break-all' }}
          >
            {input.coinType}
          </Text>
        )}
        <Text size={12} color="shy">
          {sourceText}
        </Text>
        {input.withdrawFrom.kind === 'SenderAllowance' && (
          <Text
            size={12}
            color="shy"
            family="mono"
            style={{ wordBreak: 'break-all' }}
          >
            {input.withdrawFrom.funder}
          </Text>
        )}
      </VStack>
    )
  }
  const isMutable =
    input.objectKind === 'SharedObject' ? input.mutable : undefined
  const knownObjectKey = knownObjectLabelKey(input.objectId)
  const friendlyName = knownObjectKey
    ? t(knownObjectKey)
    : objectInfo?.type
      ? shortenMoveType(objectInfo.type)
      : undefined
  return (
    <VStack gap={2}>
      <Text size={13} weight={500} color="contrast">
        [{index}] {friendlyName ?? input.objectKind}
        {isMutable !== undefined ? ` (${isMutable ? 'mut' : 'read-only'})` : ''}
      </Text>
      <Text size={12} color="shy" family="mono">
        <MiddleTruncate text={input.objectId} size={12} />
      </Text>
    </VStack>
  )
}

type SignSuiDisplayProps = { data: SuiTxData; review?: boolean }

/**
 * Decoded view of a Sui Programmable Transaction Block. Shows sender and gas
 * data, with commands always visible during approval and collapsible inputs.
 *
 * Fires a `useSuiPtbMetadataQuery` for every distinct MoveCall and object
 * input — function ABIs feed an `InputHint` map so Pure inputs are decoded
 * against the Move type the consuming call actually expects (disambiguates
 * `bool` / `u8`, decodes addresses correctly even when they share the
 * 32-byte width of `u256`), and object type tags resolve hashes to readable
 * names (`coin::Coin<sui::SUI>`, `pool::Pool<...>`, etc.). The query is
 * cached for 5 minutes; per-call failures are tolerated and the affected
 * row falls back to the by-length / raw-hex rendering.
 */
export const SignSuiDisplay: FC<SignSuiDisplayProps> = ({
  data,
  review = false,
}) => {
  const { t } = useTranslation()
  const metadataQuery = useSuiPtbMetadataQuery(data)
  const abis = metadataQuery.data?.abis ?? new Map()
  const objects = metadataQuery.data?.objects ?? new Map()
  const inputHints = collectInputHints(data.commands, abis)

  const commands = data.commands.map((command, index) => {
    const known =
      command.kind === 'MoveCall'
        ? knownMoveCallEntry({
            package: command.package,
            module: command.module,
            function: command.function,
          })
        : undefined
    const row = (
      <CommandRow
        command={command}
        index={index}
        knownLabel={known ? t(known.labelKey) : undefined}
        paramNames={known?.paramKeys?.map(k => t(k))}
        transfer={
          review
            ? getSuiTransferDetails({ data, commandIndex: index })
            : undefined
        }
      />
    )
    return review ? (
      <CommandPanel key={index}>{row}</CommandPanel>
    ) : (
      <VStack key={index}>{row}</VStack>
    )
  })

  return (
    <VStack gap={16}>
      <Panel>
        <VStack gap={12}>
          <Text size={14} weight={500} color="contrast">
            {t('sui_transaction_summary')}
          </Text>
          <HStack alignItems="center" justifyContent="space-between" gap={8}>
            <Text size={13} color="shy">
              {t('from')}
            </Text>
            <MiddleTruncate
              text={data.sender}
              size={13}
              justifyContent="end"
              flexGrow
            />
          </HStack>
          {review && data.gasData.owner !== data.sender && (
            <VStack gap={4}>
              <Text size={13} color="shy">
                {t('sui_gas_owner')}
              </Text>
              <Text
                size={13}
                color="contrast"
                style={{ overflowWrap: 'anywhere' }}
              >
                {data.gasData.owner}
              </Text>
            </VStack>
          )}
          <HStack alignItems="center" justifyContent="space-between" gap={8}>
            <Text size={13} color="shy">
              {t('sui_gas_budget')}
            </Text>
            <Text size={13} color="contrast">
              {formatSuiAmount(data.gasData.budget)}
            </Text>
          </HStack>
          <HStack alignItems="center" justifyContent="space-between" gap={8}>
            <Text size={13} color="shy">
              {t('sui_gas_price')}
            </Text>
            <Text size={13} color="contrast">
              {data.gasData.price} MIST
            </Text>
          </HStack>
        </VStack>
      </Panel>
      {data.commands.length > 0 &&
        (review ? (
          <Panel>
            <VStack gap={12}>
              <Text size={14} weight={500}>
                {t('sui_commands', { count: data.commands.length })}
              </Text>
              {commands}
            </VStack>
          </Panel>
        ) : (
          <Collapse title={t('sui_commands', { count: data.commands.length })}>
            <VStack gap={12}>{commands}</VStack>
          </Collapse>
        ))}
      {data.inputs.length > 0 && (
        <Collapse title={t('sui_inputs', { count: data.inputs.length })}>
          <VStack gap={8}>
            {data.inputs.map((input, index) => (
              <InputRow
                key={index}
                input={input}
                index={index}
                hint={inputHints.get(index)}
                objectInfo={
                  input.kind === 'object'
                    ? objects.get(input.objectId)
                    : undefined
                }
              />
            ))}
          </VStack>
        </Collapse>
      )}
    </VStack>
  )
}
