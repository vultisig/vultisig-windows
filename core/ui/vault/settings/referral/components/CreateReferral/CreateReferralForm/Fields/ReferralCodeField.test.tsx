// @vitest-environment happy-dom
import { darkTheme } from '@lib/ui/theme/darkTheme'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react'
import { useEffect } from 'react'
import { useFormState } from 'react-hook-form'
import { ThemeProvider } from 'styled-components'
import { afterEach, describe, expect, it, vi } from 'vitest'

import {
  CreateReferralFormProvider,
  useCreateReferralForm,
} from '../../../../providers/CreateReferralFormProvider'
import { checkAvailability } from '../../../../services/getThorname'
import { ReferralCodeField } from './ReferralCodeField'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

vi.mock('../../../../services/getThorname', () => ({
  checkAvailability: vi.fn(),
}))

const FormProbe = () => {
  const { control, setValue } = useCreateReferralForm()
  const { isValid } = useFormState({ control })

  useEffect(() => {
    setValue('referralFeeAmount', 1)
  }, [setValue])

  return <output>{isValid ? 'form valid' : 'form invalid'}</output>
}

const renderField = () => {
  render(
    <ThemeProvider theme={darkTheme}>
      <QueryClientProvider client={new QueryClient()}>
        <CreateReferralFormProvider>
          <ReferralCodeField />
          <FormProbe />
        </CreateReferralFormProvider>
      </QueryClientProvider>
    </ThemeProvider>
  )

  return {
    type: (value: string) =>
      fireEvent.change(screen.getByRole('textbox'), { target: { value } }),
    search: () => fireEvent.click(screen.getByRole('button')),
  }
}

describe('ReferralCodeField', () => {
  afterEach(cleanup)

  it('drops the accepted name when a recheck reports it taken', async () => {
    vi.mocked(checkAvailability).mockResolvedValueOnce(true)
    vi.mocked(checkAvailability).mockResolvedValueOnce(false)
    const { type, search } = renderField()

    type('zq9x')
    search()
    await waitFor(() => screen.getByText('form valid'))

    search()
    await waitFor(() => screen.getByText('referral_code_already_taken'))
    await waitFor(() => screen.getByText('form invalid'))
  })

  it('disables the form when the input is edited after a successful search', async () => {
    vi.mocked(checkAvailability).mockResolvedValueOnce(true)
    const { type, search } = renderField()

    type('zq9x')
    search()
    await waitFor(() => screen.getByText('form valid'))

    type('zq9')

    await waitFor(() => screen.getByText('form invalid'))
    expect(screen.queryByText('referral_code_required')).toBeNull()
  })

  it('blocks searching a name THORChain would reject', () => {
    const { type } = renderField()

    type('a/b')

    expect(screen.getByRole<HTMLButtonElement>('button').disabled).toBe(true)
    expect(screen.getByText('referral_code_invalid_characters')).toBeTruthy()
  })
})
