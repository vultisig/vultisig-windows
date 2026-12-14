import { borderRadiusPx } from '@lib/ui/css/borderRadius'
import { VStack } from '@lib/ui/layout/Stack'
import { Text } from '@lib/ui/text'
import { useTranslation } from 'react-i18next'

import { SolanaReviewInstruction } from './readSolanaReview'

export const SolanaInstructionDetails = ({
  value,
  transactionIndex,
}: {
  value: SolanaReviewInstruction
  transactionIndex: number
}) => {
  const { t } = useTranslation()
  return (
    <VStack
      bgColor="background"
      gap={8}
      padding={16}
      radius={borderRadiusPx.md}
      style={{ overflowWrap: 'anywhere' }}
    >
      <Text size={14} weight={500}>
        {t('instruction')} {transactionIndex + 1}.{value.index + 1}
      </Text>
      <Text size={12} color="shy">
        {t('program_id')}
      </Text>
      <Text size={12} family="mono">
        {value.programId}
      </Text>
      <Text size={12} color="shy">
        {t('accounts')} ({value.accounts.length})
      </Text>
      {value.accounts.map((account, index) => (
        <Text key={index} size={12} family="mono">
          #{index} {account}
        </Text>
      ))}
      <Text size={12} color="shy">
        {t('raw_payload')} · {t('data_length')}: {value.data.length / 2}{' '}
        {t('bytes')}
      </Text>
      <Text size={12} family="mono">
        {value.data || '—'}
      </Text>
    </VStack>
  )
}
