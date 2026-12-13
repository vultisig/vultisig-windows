import { FlowErrorPageContent } from '@core/ui/flow/FlowErrorPageContent'
import { FlowPageHeader } from '@core/ui/flow/FlowPageHeader'
import { useCoreViewState } from '@core/ui/navigation/hooks/useCoreViewState'
import { useCore } from '@core/ui/state/core'
import { Button } from '@lib/ui/buttons/Button'
import { FlowPendingPageContent } from '@lib/ui/flow/FlowPendingPageContent'
import { HStack } from '@lib/ui/layout/Stack'
import { Modal } from '@lib/ui/modal'
import { ValueProp } from '@lib/ui/props'
import { MatchQuery } from '@lib/ui/query/components/MatchQuery'
import { Text } from '@lib/ui/text'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { NewVaultData } from '../core'
import { useProcessNewVaultMutation } from '../mutations/useProcessNewVaultMutation'

export const ProcessNewVault = ({ value }: ValueProp<NewVaultData>) => {
  const { t } = useTranslation()
  const { goHome } = useCore()
  const [{ requiresJoinConfirmation }] = useCoreViewState<'deeplink'>()
  const { mutate, ...mutationState } = useProcessNewVaultMutation()

  useEffect(() => {
    if (!requiresJoinConfirmation) {
      mutate(value)
    }
  }, [requiresJoinConfirmation, value, mutate])

  return (
    <>
      <FlowPageHeader title={t('joining_keygen')} />
      {requiresJoinConfirmation && mutationState.isIdle ? (
        <Modal
          title={t('join_keygen_link_title')}
          onClose={goHome}
          footer={
            <HStack gap={12} fullWidth>
              <Button kind="secondary" onClick={goHome}>
                {t('cancel')}
              </Button>
              <Button onClick={() => mutate(value)}>
                {t('join_keygen_link_confirm')}
              </Button>
            </HStack>
          }
        >
          <Text size={14} weight={500} color="shy" centerHorizontally>
            {t('join_keygen_link_message')}
          </Text>
        </Modal>
      ) : (
        <MatchQuery
          value={mutationState}
          pending={() => <FlowPendingPageContent title={t('processing_url')} />}
          error={error => (
            <FlowErrorPageContent
              title={t('failed_to_join_keygen')}
              error={error}
            />
          )}
        />
      )}
    </>
  )
}
