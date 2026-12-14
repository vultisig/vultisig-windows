import { Button } from '@lib/ui/buttons/Button'
import { borderRadiusPx } from '@lib/ui/css/borderRadius'
import { Checkbox } from '@lib/ui/inputs/checkbox/Checkbox'
import { Collapse } from '@lib/ui/layout/Collapse'
import { VStack } from '@lib/ui/layout/Stack'
import { WarningBlock } from '@lib/ui/status/WarningBlock'
import { Text } from '@lib/ui/text'
import { useTranslation } from 'react-i18next'

import { SolanaInstructionCard } from '../solana/SolanaInstructionCard'
import { SolanaInstructionDetails } from '../solana/SolanaInstructionDetails'
import { SolanaReviewList } from '../solana/SolanaReviewList'
import { useSolanaReview } from '../solana/useSolanaReview'

/** Always accompanies any simulated or quoted summary, including swaps. */
export const SignSolanaDisplay = ({
  value,
}: {
  value: ReturnType<typeof useSolanaReview>
}) => {
  const { t } = useTranslation()
  const {
    review,
    accepted,
    onAccept,
    needsLookup,
    failedTables,
    retryLookup,
    requiresAcknowledgment,
  } = value
  return (
    <VStack gap={16}>
      <Text size={14} weight={500}>
        {t('solana_review_transactions')} ({review.transactions.length})
      </Text>
      {review.invalid ? (
        <WarningBlock>{t('solana_review_unavailable')}</WarningBlock>
      ) : null}
      {failedTables.length > 0 ? (
        <VStack gap={8}>
          <WarningBlock>
            {t('failed_to_load')}
            {needsLookup ? ` ${t('solana_review_lookup_description')}` : null}
          </WarningBlock>
          <Button kind="secondary" onClick={retryLookup}>
            {t('retry')}
          </Button>
        </VStack>
      ) : needsLookup ? (
        <WarningBlock>{t('solana_review_lookup_description')}</WarningBlock>
      ) : null}
      {requiresAcknowledgment ? (
        <WarningBlock>{t('solana_review_unknown_description')}</WarningBlock>
      ) : null}
      <SolanaReviewList
        data={review.transactions}
        renderItem={transaction => (
          <VStack
            bgColor="foregroundExtra"
            gap={16}
            padding={16}
            radius={borderRadiusPx.lg}
          >
            <Text size={14} weight={500}>
              {t('transaction')} #{transaction.index + 1} ·{' '}
              {transaction.invalid ||
              transaction.lookupTables.some(address =>
                failedTables.includes(address)
              )
                ? t('failed_to_load')
                : transaction.lookupTables.some(address =>
                      review.missingTables.includes(address)
                    )
                  ? t('loading')
                  : t('solana_review_instructions', {
                      count: transaction.instructions.length,
                    })}
            </Text>
            {transaction.invalid ? (
              <WarningBlock>{t('solana_review_unavailable')}</WarningBlock>
            ) : null}
            <SolanaReviewList
              data={transaction.instructions}
              renderItem={instruction => (
                <SolanaInstructionCard
                  value={instruction}
                  transactionIndex={transaction.index}
                />
              )}
            />
            <Collapse title={t('transaction_details')}>
              <SolanaReviewList
                data={transaction.instructions}
                renderItem={instruction => (
                  <SolanaInstructionDetails
                    value={instruction}
                    transactionIndex={transaction.index}
                  />
                )}
              />
              <Text size={14} weight={500}>
                {t('raw_transaction_data')}
              </Text>
              <VStack
                bgColor="background"
                padding={16}
                radius={borderRadiusPx.md}
              >
                <Text
                  as="div"
                  family="mono"
                  color="primary"
                  size={12}
                  style={{ overflowWrap: 'anywhere' }}
                >
                  {transaction.raw || t('unknown')}
                </Text>
              </VStack>
            </Collapse>
          </VStack>
        )}
      />
      {requiresAcknowledgment &&
      !review.invalid &&
      review.missingTables.length === 0 ? (
        <Checkbox
          value={accepted}
          onChange={onAccept}
          label={t('solana_review_acknowledge')}
        />
      ) : null}
    </VStack>
  )
}
