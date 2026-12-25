import { Checkbox } from '@lib/ui/inputs/checkbox/Checkbox'
import { Collapse } from '@lib/ui/layout/Collapse'
import { VStack } from '@lib/ui/layout/Stack'
import { WarningBlock } from '@lib/ui/status/WarningBlock'
import { Text } from '@lib/ui/text'
import { useTranslation } from 'react-i18next'

import { SignSuiDisplay } from './SignSuiDisplay'
import { useSuiKeysignReview } from './useSuiKeysignReview'

type SuiKeysignReviewSectionProps = ReturnType<typeof useSuiKeysignReview>

export const SuiKeysignReviewSection = ({
  review,
  accepted,
  setAccepted,
}: SuiKeysignReviewSectionProps) => {
  const { t } = useTranslation()

  if (!review) return null
  if ('unreadable' in review) {
    return <WarningBlock>{t('failed_to_process_transaction')}</WarningBlock>
  }

  return (
    <VStack gap={12}>
      {review.requiresAcknowledgement && (
        <WarningBlock>{t('sui_review_warning')}</WarningBlock>
      )}
      <SignSuiDisplay data={review.data} review />
      <Collapse title={t('raw_transaction_data')}>
        <Text family="mono" size={12} style={{ overflowWrap: 'anywhere' }}>
          {review.transactionBytes}
        </Text>
      </Collapse>
      {review.requiresAcknowledgement && (
        <Checkbox
          value={accepted}
          onChange={setAccepted}
          label={<Text size={14}>{t('sui_review_acknowledge')}</Text>}
        />
      )}
    </VStack>
  )
}
