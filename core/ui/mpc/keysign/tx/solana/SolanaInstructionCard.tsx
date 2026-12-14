import { borderRadiusPx } from '@lib/ui/css/borderRadius'
import { VStack } from '@lib/ui/layout/Stack'
import { Text } from '@lib/ui/text'
import { knownTokens } from '@vultisig/core-chain/coin/knownTokens'
import { useTranslation } from 'react-i18next'

import { formatSolanaReviewAmount } from './formatSolanaReviewAmount'
import { SolanaReviewInstruction } from './readSolanaReview'
import { SolanaAuthorityPermission } from './solanaAuthorityPermissions'

export const SolanaInstructionCard = ({
  value,
  transactionIndex,
}: {
  value: SolanaReviewInstruction
  transactionIndex: number
}) => {
  const { t } = useTranslation()
  const { action } = value
  const permissions: Record<SolanaAuthorityPermission, string> = {
    mintTokens: t('solana_review_permission_mint_tokens'),
    freezeAccount: t('solana_review_permission_freeze_account'),
    accountOwner: t('solana_review_permission_account_owner'),
    closeAccount: t('solana_review_permission_close_account'),
    transferFeeConfig: t('solana_review_permission_transfer_fee_config'),
    withheldWithdraw: t('solana_review_permission_withheld_withdraw'),
    closeMint: t('solana_review_permission_close_mint'),
    interestRate: t('solana_review_permission_interest_rate'),
    permanentDelegate: t('solana_review_permission_permanent_delegate'),
    confidentialTransferMint: t(
      'solana_review_permission_confidential_transfer_mint'
    ),
    transferHookProgramId: t('solana_review_permission_transfer_hook_program'),
    confidentialTransferFeeConfig: t(
      'solana_review_permission_confidential_transfer_fee'
    ),
    metadataPointer: t('solana_review_permission_metadata_pointer'),
    groupPointer: t('solana_review_permission_group_pointer'),
    groupMemberPointer: t('solana_review_permission_group_member_pointer'),
    scaledUiAmountConfig: t('solana_review_permission_scaled_ui_amount'),
    pausableConfig: t('solana_review_permission_pausable'),
    permissionedBurn: t('solana_review_permission_permissioned_burn'),
  }
  const titles = {
    solTransfer: t('solana_review_sol_transfer'),
    tokenTransfer: t('solana_review_token_transfer'),
    tokenApproval: t('solana_review_token_approval'),
    tokenRevoke: t('revoke_approval'),
    stakeInitialize: t('solana_staking_stake_account'),
    stakeDelegate: t('delegate'),
    stakeDeactivate: t('solana_unstake'),
    stakeWithdraw: t('solana_withdraw'),
    tokenBurn: t('solana_review_token_burn'),
    tokenClose: t('solana_review_token_close'),
    authorityChange: t('solana_review_authority_change'),
    accountCreation: t('solana_review_account_creation'),
    tokenAccountCreation: t('solana_review_token_account_creation'),
    memo: t('memo'),
    fee: t('solana_review_fee_settings'),
    unknown: t('solana_review_unknown_action'),
  }
  const fields: Record<string, string> = {
    from: t('from'),
    destination: t('destination_address'),
    mint: t('solana_review_mint'),
    authority: t('solana_review_authority'),
    delegate: t('solana_review_delegate'),
    newAuthority: t('solana_review_new_authority'),
    tokenSource: t('solana_review_token_source'),
    tokenDestination: t('solana_review_token_destination'),
    owner: t('solana_review_owner'),
    stakeAccount: t('solana_staking_stake_account'),
    validator: t('validator_address'),
    computeUnits: t('solana_review_compute_units'),
    computePrice: t('solana_review_compute_price'),
  }
  const metadata = knownTokens.Solana.find(
    token =>
      token.id === action.amount?.mint &&
      token.decimals === action.amount?.decimals
  )
  const amount = action.amount
  const ticker = amount?.sol
    ? 'SOL'
    : (metadata?.ticker ?? t('solana_review_tokens'))
  const formatAmount = (value: bigint) =>
    amount?.decimals === undefined
      ? `${value} ${t('solana_review_base_units')}`
      : `${formatSolanaReviewAmount({ value, decimals: amount.decimals })} ${ticker}`
  const rows = Object.entries(action.fields ?? {}).map(([field, content]) => ({
    label: fields[field] ?? t('type'),
    content,
  }))
  if (action.permission)
    rows.unshift({
      label: t('solana_review_authority_permission'),
      content: permissions[action.permission],
    })
  if (amount?.fee !== undefined)
    rows.push({
      label: t('solana_review_token_fee'),
      content: formatAmount(amount.fee),
    })
  if (action.note !== undefined)
    rows.push({
      label: action.kind === 'memo' ? t('memo') : t('type'),
      content: action.note,
    })
  if (action.kind === 'tokenClose' || action.kind === 'tokenAccountCreation')
    rows.push({
      label: t('amount'),
      content: t(
        action.kind === 'tokenClose'
          ? 'solana_review_close_amount'
          : 'solana_review_rent_amount'
      ),
    })
  if (action.kind === 'unknown')
    rows.push({ label: t('program_id'), content: value.programId })

  return (
    <VStack
      bgColor="background"
      gap={12}
      padding={16}
      radius={borderRadiusPx.md}
    >
      <VStack gap={4}>
        <Text size={12} color="shy">
          {t('instruction')} {transactionIndex + 1}.{value.index + 1}
        </Text>
        <Text size={15} weight={500}>
          {titles[action.kind]}
        </Text>
        {amount ? (
          <Text size={18} weight={500} style={{ overflowWrap: 'anywhere' }}>
            {formatAmount(amount.value)}
          </Text>
        ) : null}
      </VStack>
      {rows.map(({ label, content }, index) => (
        <VStack gap={4} key={index}>
          <Text size={12} color="shy">
            {label}
          </Text>
          <Text
            size={13}
            style={{ overflowWrap: 'anywhere', whiteSpace: 'pre-wrap' }}
          >
            {content}
          </Text>
        </VStack>
      ))}
      <Text size={12} color="shy">
        {t('accounts')}: {value.accounts.length} · {t('data_length')}:{' '}
        {value.data.length / 2} {t('bytes')}
      </Text>
    </VStack>
  )
}
