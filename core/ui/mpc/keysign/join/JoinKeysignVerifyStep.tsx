import { PageHeaderBackButton } from '@core/ui/flow/PageHeaderBackButton'
import { isSignableCustomMessage } from '@core/ui/mpc/keysign/customMessage/isSignableCustomMessage'
import { JoinKeysignCustomMessageVerify } from '@core/ui/mpc/keysign/join/JoinKeysignCustomMessageVerify'
import { JoinKeysignQbtcClaimVerify } from '@core/ui/mpc/keysign/join/JoinKeysignQbtcClaimVerify'
import { JoinKeysignVaultIdentityCheck } from '@core/ui/mpc/keysign/join/JoinKeysignVaultIdentityCheck'
import { JoinKeysignButton } from '@core/ui/mpc/keysign/join/tx/JoinKeysignButton'
import { JoinKeysignTransactionVerify } from '@core/ui/mpc/keysign/join/tx/JoinKeysignTransactionVerify'
import { useCoreViewState } from '@core/ui/navigation/hooks/useCoreViewState'
import { MatchRecordUnion } from '@lib/ui/base/MatchRecordUnion'
import { VStack } from '@lib/ui/layout/Stack'
import { PageContent } from '@lib/ui/page/PageContent'
import { PageFooter } from '@lib/ui/page/PageFooter'
import { PageHeader } from '@lib/ui/page/PageHeader'
import { OnFinishProp } from '@lib/ui/props'
import { ErrorBlock } from '@lib/ui/status/ErrorBlock'
import { getKeysignMessagePayload } from '@vultisig/core-mpc/keysign/keysignPayload/KeysignMessagePayload'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

/**
 * The joining device's review of what it is asked to sign. A custom message
 * the device refuses to sign shows why, and the user cannot join; so does a
 * vault that changed on this device since the flow opened.
 */
export const JoinKeysignVerifyStep = ({ onFinish }: OnFinishProp) => {
  const { t } = useTranslation()
  const [{ keysignMsg }] = useCoreViewState<'joinKeysign'>()

  const keysignPayload = useMemo(
    () => getKeysignMessagePayload(keysignMsg),
    [keysignMsg]
  )

  return (
    <JoinKeysignVaultIdentityCheck>
      <PageHeader
        primaryControls={<PageHeaderBackButton />}
        title={t('verify')}
        hasBorder
      />
      <MatchRecordUnion
        value={keysignPayload}
        handlers={{
          keysign: payload =>
            payload.isQbtcClaim ? (
              <>
                <PageContent scrollable>
                  <VStack flexGrow>
                    <JoinKeysignQbtcClaimVerify value={payload} />
                  </VStack>
                </PageContent>
                <PageFooter>
                  <JoinKeysignButton onClick={onFinish} />
                </PageFooter>
              </>
            ) : (
              <JoinKeysignTransactionVerify
                value={payload}
                onFinish={onFinish}
              />
            ),
          custom: value => {
            const unsignableMessage = isSignableCustomMessage(value)
              ? undefined
              : t('custom_message_unsupported_format')

            return (
              <>
                <PageContent scrollable>
                  <VStack flexGrow gap={16}>
                    {unsignableMessage && (
                      <ErrorBlock>{unsignableMessage}</ErrorBlock>
                    )}
                    <JoinKeysignCustomMessageVerify value={value} />
                  </VStack>
                </PageContent>
                <PageFooter>
                  <JoinKeysignButton
                    onClick={onFinish}
                    disabled={unsignableMessage}
                  />
                </PageFooter>
              </>
            )
          },
        }}
      />
    </JoinKeysignVaultIdentityCheck>
  )
}
