type FormatSolanaReviewAmountInput = { value: bigint; decimals: number }

/** SPL decimals are u8 (0..255), wider than ethers' FixedNumber formatter. */
export const formatSolanaReviewAmount = ({
  value,
  decimals,
}: FormatSolanaReviewAmountInput): string => {
  const negative = value < 0n
  const digits = (negative ? -value : value)
    .toString()
    .padStart(decimals + 1, '0')
  const sign = negative ? '-' : ''
  if (decimals === 0) return sign + digits
  const whole = digits.slice(0, -decimals)
  const fraction = digits.slice(-decimals).replace(/0+$/, '') || '0'
  return `${sign}${whole}.${fraction}`
}
