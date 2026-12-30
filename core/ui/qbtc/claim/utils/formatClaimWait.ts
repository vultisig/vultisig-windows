import { convertDuration } from '@vultisig/lib-utils/time/convertDuration'

type FormatClaimWaitInput = {
  seconds: number
  locale: string
}

/**
 * Formats an estimated wait in the user's language: days and hours from one
 * day up, hours and minutes below that. Rounds up so it never understates.
 */
export const formatClaimWait = ({ seconds, locale }: FormatClaimWaitInput) => {
  const formatUnits = (units: { unit: string; value: number }[]) =>
    units
      .filter(({ value }) => value > 0)
      .map(({ unit, value }) =>
        new Intl.NumberFormat(locale, {
          style: 'unit',
          unit,
          unitDisplay: 'short',
        }).format(value)
      )
      .join(' ')

  const minutes = Math.ceil(convertDuration(seconds, 's', 'min'))
  const minutesInHour = convertDuration(1, 'h', 'min')

  if (minutes < convertDuration(1, 'd', 'min')) {
    return formatUnits([
      { unit: 'hour', value: Math.floor(minutes / minutesInHour) },
      { unit: 'minute', value: minutes % minutesInHour },
    ])
  }

  const hours = Math.ceil(minutes / minutesInHour)
  const hoursInDay = convertDuration(1, 'd', 'h')

  return formatUnits([
    { unit: 'day', value: Math.floor(hours / hoursInDay) },
    { unit: 'hour', value: hours % hoursInDay },
  ])
}
