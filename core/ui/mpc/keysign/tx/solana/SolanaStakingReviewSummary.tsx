import { List } from '@lib/ui/list'
import { ListItem } from '@lib/ui/list/item'
import { ValueProp } from '@lib/ui/props'
import { Text } from '@lib/ui/text'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { useTranslation } from 'react-i18next'

import { decodeSignedTransaction } from '../../transaction-decoding/decodeSignedTransaction'
import { formatSolanaReviewAmount } from './formatSolanaReviewAmount'

export const SolanaStakingReviewSummary = ({
  value,
}: ValueProp<KeysignPayload>) => {
  const { t } = useTranslation()
  const { operation, amount, counterparty, evidence } =
    decodeSignedTransaction(value)

  if (
    evidence !== 'signedData' ||
    !counterparty ||
    (operation !== 'delegate' &&
      operation !== 'unstake' &&
      operation !== 'withdrawStake')
  ) {
    return null
  }

  const title = {
    delegate: 'you_are_staking',
    unstake: 'you_are_unstaking',
    withdrawStake: 'solana_withdraw',
  } as const

  return (
    <List>
      <ListItem title={<Text weight="500">{t(title[operation])}</Text>} />
      {(amount.kind === 'units' || amount.kind === 'accountFunding') && (
        <ListItem
          title={t(
            amount.kind === 'accountFunding'
              ? 'solana_review_account_creation'
              : 'amount'
          )}
          description={`${formatSolanaReviewAmount({ value: amount.raw, decimals: 9 })} SOL`}
        />
      )}
      <ListItem
        title={t(
          operation === 'delegate'
            ? 'validator_address'
            : 'solana_staking_stake_account'
        )}
        description={
          <Text style={{ overflowWrap: 'anywhere' }}>{counterparty}</Text>
        }
      />
    </List>
  )
}
