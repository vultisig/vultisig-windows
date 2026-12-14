import { SettingsBaselineText } from '@core/ui/settings/SettingsBaselineText'
import { Match } from '@lib/ui/base/Match'
import { Button } from '@lib/ui/buttons/Button'
import { borderRadius } from '@lib/ui/css/borderRadius'
import { textInputHeight } from '@lib/ui/css/textInput'
import { CenterAbsolutely } from '@lib/ui/layout/CenterAbsolutely'
import { HStack, VStack } from '@lib/ui/layout/Stack'
import { Spinner } from '@lib/ui/loaders/Spinner'
import { Text } from '@lib/ui/text'
import { getColor } from '@lib/ui/theme/getters'
import { extractErrorMsg } from '@vultisig/lib-utils/error/extractErrorMsg'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import styled from 'styled-components'

import { useThorNameAvailabilityMutation } from '../../../../mutations/useThorNameAvailabilityMutation'
import { useCreateReferralForm } from '../../../../providers/CreateReferralFormProvider'
import {
  FormField,
  FormFieldErrorText,
  FormFieldLabel,
  ReferralTextInput,
} from '../../../Referrals.styled'

/** Characters THORChain accepts in a THORName (THORNode `IsValidTHORName`). */
const thorNameCharacters = /^[a-zA-Z0-9+_-]+$/

/** The Create Referral name field, its availability search and the status it returns. */
export const ReferralCodeField = () => {
  const [localInput, setLocalInput] = useState('')

  const { t } = useTranslation()
  const {
    formState: { errors },
    setValue,
    clearErrors,
    trigger,
  } = useCreateReferralForm()

  const {
    mutate: checkAvailability,
    data: isAvailable,
    error,
    status,
    reset,
  } = useThorNameAvailabilityMutation()

  const trimmedInput = localInput.trim()
  const isInputTooLong = trimmedInput.length > 4
  const isInputEmpty = trimmedInput.length === 0
  const hasWhitespace = /\s/.test(trimmedInput)
  const hasInvalidCharacters =
    !isInputEmpty && !thorNameCharacters.test(trimmedInput)
  const isSearchDisabled =
    isInputEmpty ||
    isInputTooLong ||
    hasInvalidCharacters ||
    status === 'pending'

  const inputError = isInputTooLong
    ? t('max_4_characters')
    : hasWhitespace
      ? t('referral_code_no_whitespace')
      : hasInvalidCharacters
        ? t('referral_code_invalid_characters')
        : ''

  // `trigger` disables Create; the error is dropped as the user has not submitted anything.
  const clearReferralName = async () => {
    setValue('referralName', '')
    await trigger('referralName')
    clearErrors('referralName')
  }

  return (
    <VStack gap={14}>
      <FormField>
        <FormFieldLabel htmlFor="referral-name">
          {t('pick_referral_code')}
        </FormFieldLabel>
        <HStack gap={8}>
          <ReferralTextInput
            id="referral-name"
            value={localInput}
            placeholder={t('enter_up_to_4_characters_placeholder')}
            validation={
              status === 'success'
                ? isAvailable
                  ? 'valid'
                  : 'invalid'
                : status === 'error'
                  ? 'invalid'
                  : undefined
            }
            onValueChange={value => {
              setLocalInput(value)
              reset()
              clearReferralName()
            }}
          />
          <SearchButton
            disabled={isSearchDisabled}
            onClick={() => {
              // A recheck must not leave the previously accepted name behind.
              clearReferralName()
              checkAvailability(trimmedInput, {
                onSuccess: async isAvailable => {
                  if (!isAvailable) return

                  setValue('referralName', trimmedInput)
                  clearErrors('referralName')
                  await trigger()
                },
              })
            }}
          >
            {t('search')}
          </SearchButton>
        </HStack>
        {(errors.referralName || inputError) && (
          <FormFieldErrorText>
            {errors?.referralName?.message || inputError}
          </FormFieldErrorText>
        )}
      </FormField>
      <StatusWrapper
        isHidden={status === 'idle'}
        justifyContent="space-between"
        alignItems="center"
      >
        <Match
          value={status}
          pending={() => (
            <CenterAbsolutely>
              <Spinner size="1.5em" />
            </CenterAbsolutely>
          )}
          error={() => (
            <>
              <StatusLabel color="shy" variant="stationBodyS">
                {t('referral_status')}
              </StatusLabel>
              <StatusPill>
                <Text color="danger" variant="footnote">
                  {extractErrorMsg(error)}
                </Text>
              </StatusPill>
            </>
          )}
          success={() => (
            <>
              <StatusLabel color="shy" variant="stationBodyS">
                {t('referral_status')}
              </StatusLabel>
              <StatusPill>
                {isAvailable ? (
                  <AvailableText variant="footnote">
                    {t('available')}
                  </AvailableText>
                ) : (
                  <Text color="danger" variant="footnote">
                    {t('referral_code_already_taken')}
                  </Text>
                )}
              </StatusPill>
            </>
          )}
          idle={() => null}
        />
      </StatusWrapper>
    </VStack>
  )
}

const SearchButton = styled(Button)`
  ${borderRadius.md};
  flex-shrink: 0;
  font-weight: 600;
  height: ${textInputHeight}px;
  padding-inline: 0;
  width: 97px;
`

const StatusWrapper = styled(HStack)<{
  isHidden?: boolean
}>`
  ${({ isHidden }) => (isHidden ? 'display: none' : '')}
  gap: 12px;
  min-height: 52px;
  position: relative;
`

const StatusLabel = styled(SettingsBaselineText)`
  flex-shrink: 0;
`

const AvailableText = styled(Text)`
  color: ${getColor('success')};
`

const StatusPill = styled.div`
  display: flex;
  padding: 6.5px 10.5px;
  align-items: center;
  gap: 4px;
  ${borderRadius.pill};
  border: 1.5px solid ${getColor('foregroundExtra')};
  background: ${getColor('foreground')};
`
