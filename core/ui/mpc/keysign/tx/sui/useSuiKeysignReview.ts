import { getSuiKeysignReview } from '@vultisig/core-mpc/keysign/suiReview'
import { KeysignPayload } from '@vultisig/core-mpc/types/vultisig/keysign/v1/keysign_message_pb'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

export const useSuiKeysignReview = (payload?: KeysignPayload) => {
  const { t } = useTranslation()
  const [acceptedKey, setAcceptedKey] = useState<string>()
  const review = payload ? getSuiKeysignReview(payload) : undefined
  const key =
    review && 'data' in review
      ? [review.transactionBytes, payload?.coin?.address].join(':')
      : undefined
  const accepted = key !== undefined && acceptedKey === key
  const disabledMessage =
    review && 'unreadable' in review
      ? t('failed_to_process_transaction')
      : review?.requiresAcknowledgement && !accepted
        ? t('terms_required')
        : undefined

  return {
    review,
    accepted,
    setAccepted: (value: boolean) => setAcceptedKey(value ? key : undefined),
    disabledMessage,
  }
}
